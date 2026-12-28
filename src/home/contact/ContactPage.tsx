import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { gsap } from 'gsap';
import { report } from '../../ai/trace';
import { CANVAS } from '../common';
import { Close } from '../sections/Close';
import { Marks } from './Marks';
import { KindWords, Planet } from './KindWords';
import { send, type Kind, type Note } from './send';
import '../home.css';
import './contact.css';

const DOCS = `${import.meta.env.BASE_URL}docs`;

const KINDS: { id: Kind; label: string; ask: string; hint: string }[] = [
  { id: 'feature', label: 'New feature', ask: 'What should Unfold do?', hint: 'I wish the board could…' },
  { id: 'testimonial', label: 'Testimonial', ask: 'How has it been for you?', hint: 'A line or two, in your own words…' },
  { id: 'help', label: 'Get help', ask: 'Where did you get stuck?', hint: 'What you did, and what happened…' },
];

/** `?for=help` opens the page on that kind of note. */
const asked = () => KINDS.find((k) => k.id === new URLSearchParams(location.search).get('for'))?.id ?? 'feature';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const written = (n: Note) =>
  [`${KINDS.find((k) => k.id === n.kind)!.label} for Unfold`, '', n.text, n.name && `Name: ${n.name}`].filter((line) => line !== undefined).join('\n');

export function ContactPage() {
  const [kind, setKind] = useState<Kind>(asked);
  /** Each kind of note keeps its own words. */
  const [drafts, setDrafts] = useState<Record<Kind, string>>({ feature: '', testimonial: '', help: '' });
  const text = drafts[kind];
  const setText = (words: string) => setDrafts((all) => ({ ...all, [kind]: words }));
  const [name, setName] = useState('');
  const [empty, setEmpty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ note: Note; why?: string } | null>(null);
  /** Counts notes sent, so the list of testimonials is read again after one. */
  const [sends, setSends] = useState(0);
  const [told, setTold] = useState('');
  const root = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null), title = useRef<HTMLHeadingElement>(null);
  const motion = useRef<gsap.Context | null>(null), folded = useRef(false);

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const level = words >= 12 ? 3 : words >= 5 ? 2 : words ? 1 : 0;
  const now = KINDS.find((k) => k.id === kind)!;

  // The page arrives once, from the top down.
  useLayoutEffect(() => {
    motion.current = gsap.context(() => {
      if (!still()) gsap.from('.ct-in', { opacity: 0, y: 16, duration: 0.6, ease: 'power3.out', stagger: 0.08, clearProps: 'opacity,transform' });
    }, root);
    return () => motion.current?.revert();
  }, []);

  // Each mark is faint until there are words enough for it.
  const shown = useRef<Kind | null>(null);
  useLayoutEffect(() => {
    const changed = shown.current !== null && shown.current !== kind;
    const first = shown.current === null;
    shown.current = kind;
    motion.current?.add(() => {
      gsap.utils.toArray<HTMLElement>('.ct-mark').forEach((mark, i) => {
        const on = i < level;
        const to = { opacity: on ? 1 : 0.16, scale: on ? 1 : 0.9, rotate: on ? 0 : i % 2 ? 5 : -5 };
        if (first || still()) gsap.set(mark, to);
        else if (changed) gsap.fromTo(mark, { opacity: 0, scale: 0.8 }, { ...to, duration: 0.45, delay: i * 0.06, ease: 'power3.out', overwrite: true });
        else gsap.to(mark, { ...to, duration: 0.5, ease: 'back.out(1.6)', overwrite: true });
      });
    });
  }, [kind, level]);

  // The sheet folds away into the three panels of the logo, and comes back for the next note.
  useLayoutEffect(() => {
    if (!done) {
      if (!folded.current) return;
      folded.current = false;
      motion.current?.add(() => {
        gsap.set('.ct-form', { clearProps: 'opacity,transform' });
        if (!still()) gsap.from('.ct-form', { opacity: 0, scale: 0.96, duration: 0.4, ease: 'power3.out', clearProps: 'opacity,transform' });
      });
      field.current?.focus({ preventScroll: true });
      return;
    }
    folded.current = true;
    motion.current?.add(() => {
      if (still()) return;
      gsap.timeline({ defaults: { ease: 'power3.out' } })
        .from('.ct-fold-left', { scaleX: -1, opacity: 0, svgOrigin: '200 260', duration: 0.6 }, 0)
        .from('.ct-fold-mid', { opacity: 0, y: 24, duration: 0.4 }, 0)
        .from('.ct-fold-right', { scaleX: -1, opacity: 0, svgOrigin: '328 260', duration: 0.6 }, 0.14)
        .from('.ct-done > :not(svg)', { opacity: 0, y: 10, duration: 0.45, stagger: 0.07, clearProps: 'opacity,transform' }, 0.3);
    });
    title.current?.focus();
  }, [done]);

  async function keep(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!text.trim()) {
      setEmpty(true);
      field.current?.focus();
      return;
    }
    setBusy(true);
    const note: Note = { kind, text: text.trim(), ...(kind === 'testimonial' && { name: name.trim() || undefined }) };
    const result = await send(note);
    const show = () => {
      setTold('');
      setDone({ note, why: result.sent ? undefined : result.why });
      setBusy(false);
      if (result.sent) setSends((n) => n + 1);
    };
    if (still()) return show();
    motion.current?.add(() => {
      gsap.to('.ct-form', { opacity: 0, scaleX: 0.3, scaleY: 0.85, duration: 0.4, ease: 'power2.in', onComplete: show });
    });
  }

  async function copy(note: Note) {
    try {
      await navigator.clipboard.writeText(written(note));
      setTold('Copied.');
    } catch (error) {
      report('App', 'copying your contact note', error);
      setTold('Could not copy. Select the words above and copy them.');
    }
  }

  function again() {
    setDone(null);
    setText('');
    setEmpty(false);
  }

  return (
    <div className="h ct" ref={root}>
      <button type="button" className="h-skip" onClick={() => field.current?.focus()}>Skip to your note</button>
      <div className="ct-first">
        <header className="ct-top">
          <a href={import.meta.env.BASE_URL} className="h-logo"><img src={`${import.meta.env.BASE_URL}mark.svg`} width="22" height="21" alt="" />Unfold</a>
          <nav aria-label="Pages">
            <a className="ct-link" href={DOCS}>Docs</a>
            <a className="h-button h-small" href={CANVAS}>Start drawing</a>
          </nav>
        </header>

        <main id="main" className="ct-main">
          <div className="ct-head ct-in">
            <h1>Leave a note on the board.</h1>
            <p>An idea, a kind word or a snag. Write it, and the board draws around it.</p>
          </div>

          <fieldset className="ct-kinds ct-in" disabled={!!done}>
            <legend>What is your note?</legend>
            <span className="ct-slide" aria-hidden="true" style={{ transform: `translateX(${KINDS.indexOf(now) * 100}%)` }} />
            {KINDS.map((k) => (
              <label key={k.id}>
                <input type="radio" name="ct-kind" value={k.id} checked={kind === k.id} onChange={() => { setKind(k.id); setEmpty(false); }} />
                <span>{k.label}</span>
              </label>
            ))}
          </fieldset>

          <div className="ct-board ct-in" data-kind={kind}>
            <div className="ct-stack">
              <form className="ct-form" onSubmit={(e) => void keep(e)} data-away={done ? true : undefined} noValidate>
                <div className="ct-stage">
                  <Marks kind={kind} level={level} />
                  <div className="ct-sheet">
                    <svg className="ct-outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                      <path className="ct-o-feature" d="M2 3Q50 0.500 98 2.500Q99.800 50 98 97Q50 99.500 2.500 97.500Q0.400 50 2 3Z" />
                      <path className="ct-o-testimonial" d="M5 2Q50 0 95 2.500Q99.500 4 99 14Q100 50 98.500 88Q98 97 90 98Q50 100 9 98Q1.500 97 1.500 88Q0 50 1.500 12Q2 3 9 2" />
                      <path className="ct-o-help" d="M3 4Q52 -0.500 97 4Q101 52 96.500 96Q48 101 3 95.500Q-0.500 48 3.500 3M9 1.800Q50 2.800 93 2" />
                    </svg>
                    <svg className="ct-tail" viewBox="0 0 40 24" aria-hidden="true"><path d="M2 1Q8 14 4 22Q20 16 30 1" /></svg>
                    <label htmlFor="ct-text">{now.ask}</label>
                    <textarea id="ct-text" ref={field} value={text} maxLength={2000} placeholder={now.hint} aria-describedby="ct-status"
                      aria-invalid={empty || undefined} onChange={(e) => { setText(e.target.value); setEmpty(false); }} />
                  </div>
                </div>

                {/* All three share one space, so choosing another kind never moves the page. */}
                <div className="ct-extras">
                  <p data-on={kind === 'feature' || undefined}>One idea to a note keeps it clear.</p>
                  <div data-on={kind === 'testimonial' || undefined}>
                    <Planet name={name} size={48} />
                    <input type="text" aria-label="Your name" placeholder="Your name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
                    <small>Shown on this page with your note.</small>
                  </div>
                  <p data-on={kind === 'help' || undefined}>
                    In the app, History, then Problems, copies what went wrong. <a href={DOCS}>Read the docs</a>
                  </p>
                </div>

                <button type="submit" className="h-button ct-keep" aria-disabled={busy}>{busy ? 'Sending…' : 'Send note'}</button>
                <p id="ct-status" className="ct-honest" role="status" data-warn={empty || undefined}>
                  {empty ? 'Write a few words first.' : text.length >= 2000 ? 'The note is full.' : 'Your note goes to the people who make Unfold.'}
                </p>
              </form>

              {done && (
                <div className="ct-done">
                  <svg viewBox="72 96 368 352" width="66" height="63" aria-hidden="true">
                    <path className="ct-fold-right" fill="#2f56c6" d="M328 96l112 48v280l-112-48z" />
                    <path className="ct-fold-mid" fill="#1b3a96" d="M200 168l128-72v280l-128 72z" />
                    <path className="ct-fold-left" fill="#8faaf0" d="M72 120l128 48v280L72 400z" />
                  </svg>
                  <h2 ref={title} tabIndex={-1}>{done.why ? 'Your note did not go.' : 'Thank you. It has arrived.'}</h2>
                  <p>{done.why
                    ? `${done.why} Copy it before you leave.`
                    : done.note.kind === 'testimonial' ? 'It now shows below.' : 'We read every one.'}</p>
                  <blockquote tabIndex={0} aria-label="Your note">{done.note.text}{done.note.name && `\n- ${done.note.name}`}</blockquote>
                  <div className="ct-actions">
                    <button type="button" className="h-button h-small" onClick={() => void copy(done.note)}>Copy note</button>
                    <button type="button" className="ct-link" onClick={again}>Write another</button>
                  </div>
                  <p className="ct-told" role="status">{told}</p>
                </div>
              )}
            </div>
          </div>
        </main>

      </div>

      <KindWords again={sends} />
      <Close />
    </div>
  );
}
