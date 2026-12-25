import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { speakingSeconds, wordAt } from '../../ai/narrator';
import { isLinear, type El } from '../../shapes/types';
import { build, drawLesson, type Built, type Line } from '../board';
import { useFonts, useNarrow } from '../common';
import './explain.css';

const LESSON = 'u(You)\napp[Your app]\ncache{In cache?}\nans[Send answer]\ndb[Database]\nu>app asks\napp>cache\ncache>ans yes\ncache>db no';
const LINES: Line[] = [
  { text: 'Here is how your app answers without doing the same work twice.', on: [] },
  { text: 'First, you ask your app for something.', on: ['u', 'app'] },
  { text: 'The app looks in the cache, a small shelf of recent answers.', on: ['app', 'cache'] },
  { text: 'If the answer is there, you get it straight back.', on: ['cache', 'ans'] },
  { text: 'If it is not, the app asks the database, which keeps everything.', on: ['cache', 'db'] },
  { text: 'So the slow trip happens only when it has to.', on: [] },
];

const RATES = [1, 1.2, 0.8];
const BREATH = 0.5, REST = 2.5;
/** `drawLesson` never draws larger than this, so a canvas at this scale stays sharp however the camera moves. */
const K = 1.35, MARGIN = 80;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The canvas the whole diagram is drawn on, and where each element lands on it. */
function lay(built: Built) {
  const x0 = Math.min(...built.els.map((e) => e.x)), y0 = Math.min(...built.els.map((e) => e.y));
  const x1 = Math.max(...built.els.map((e) => e.x + e.w)), y1 = Math.max(...built.els.map((e) => e.y + e.h));
  const w = Math.ceil((x1 - x0) * K) + MARGIN * 2, h = Math.ceil((y1 - y0) * K) + MARGIN * 2;
  const rect = (els: El[], pad: number) => {
    const l = Math.min(...els.map((e) => e.x)), t = Math.min(...els.map((e) => e.y));
    const r = Math.max(...els.map((e) => e.x + e.w)), b = Math.max(...els.map((e) => e.y + e.h));
    return {
      x: w / 2 + (l - (x0 + x1) / 2) * K - pad, y: h / 2 + (t - (y0 + y1) / 2) * K - pad,
      w: (r - l) * K + pad * 2, h: (b - t) * K + pad * 2,
    };
  };
  const boxes = [...built.ids].filter(([, e]) => !isLinear(e)).map(([id, el]) => ({ id, name: el.text!, ...rect([el], 14) }));
  return { w, h, rect, boxes };
}

/** The finished board talks you through itself, played the way the app's player does it. */
function Lesson() {
  const narrow = useNarrow(), ready = useFonts();
  const built = useMemo(() => (ready ? build(LESSON, narrow) : null), [ready, narrow]);
  const world = useMemo(() => (built ? lay(built) : null), [built]);
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null);

  const [step, setStep] = useState(() => ({ i: still() ? 2 : 0, from: still() ? 2 : 0 }));
  const [at, setAt] = useState(() => (still() ? Infinity : 0));
  const [playing, setPlaying] = useState(() => !still());
  const [rate, setRate] = useState(1);
  const [seen, setSeen] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [peek, setPeek] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Seconds spent on the current line. */
  const time = useRef(still() ? 99 : 0);
  const { i, from } = step, { text, on } = LINES[i];

  useEffect(() => {
    const look = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.3 });
    const measure = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    look.observe(root.current!);
    if (view.current) measure.observe(view.current);
    return () => { look.disconnect(); measure.disconnect(); };
  }, []);

  /** The lit shapes pass from the last line's to this one's. */
  const paint = () => {
    if (!built || failed) return;
    try {
      drawLesson(canvas.current!, [LINES[from], LINES[i]], built, speakingSeconds(LINES[from].text) + BREATH + 0.001 + Math.min(time.current, speakingSeconds(text)));
    } catch (error) {
      console.error('[Unfold] homepage: drawing the lesson', error);
      setFailed(true);
    }
  };
  useLayoutEffect(paint, [built, i, from]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing || !seen || !built) return;
    let frame = 0, before = performance.now();
    const dur = speakingSeconds(text);
    const tick = (now: number) => {
      const passed = Math.min(0.1, Math.max(0, (now - before) / 1000)) * rate;
      before = now;
      const fading = time.current < 0.4;
      time.current += passed;
      if (fading) paint();
      setAt(time.current >= dur ? Infinity : wordAt(text, time.current / dur));
      if (time.current > dur + (i === LINES.length - 1 ? REST : BREATH)) {
        time.current = 0;
        setAt(0);
        setStep({ i: (i + 1) % LINES.length, from: i });
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, seen, built, i, from, rate]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (next: number) => {
    const quiet = still();
    time.current = quiet ? 99 : 0;
    setAt(quiet ? Infinity : 0);
    setStep({ i: next, from: quiet ? next : i });
    if (!quiet) setPlaying(true);
  };

  // The camera: the lit shapes in the middle, never so close that their neighbours are lost.
  const lit = built ? on.map((id) => built.ids.get(id)!).filter(Boolean) : [];
  let camera: CSSProperties | undefined, spot: CSSProperties | undefined;
  if (world && size.w) {
    const whole = { x: MARGIN - 14, y: MARGIN - 14, w: world.w - MARGIN * 2 + 28, h: world.h - MARGIN * 2 + 28 };
    const fit = (r: typeof whole, pad: number) => Math.min(1, (size.w - pad) / r.w, (size.h - pad) / r.h);
    const wide = fit(whole, 24);
    const aim = lit.length && !peek ? world.rect(lit, 18) : whole;
    const s = aim === whole ? wide : Math.max(wide, Math.min(fit(aim, 40), wide * 1.7));
    camera = { width: world.w, height: world.h, translate: `${size.w / 2 - (aim.x + aim.w / 2) * s}px ${size.h / 2 - (aim.y + aim.h / 2) * s}px`, scale: String(s) };
    const around = lit.length ? world.rect(lit, 22) : whole;
    spot = { translate: `${around.x}px ${around.y}px`, width: around.w, height: around.h };
  }

  const progress = (i + Math.min(1, at / text.length)) / LINES.length;
  const topic = lit.map((e) => e.text).join(' → ') || 'The big picture';

  return (
    <div className="h-board h-lesson xp" ref={root}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        if (by && LINES[i + by]) { e.preventDefault(); go(i + by); }
      }}>
      <div className="xp-view" ref={view}>
        {failed ? <p className="xp-still">You → Your app → In cache? → Database</p> : (
          <div className="xp-world" style={camera ?? (world ? { width: world.w, height: world.h, visibility: 'hidden' } : undefined)}>
            <canvas ref={canvas} role="img" aria-label="A flow diagram: you ask your app, it checks the cache, then answers or asks the database" />
            <span className="xp-spot" data-on={lit.length > 0 || undefined} style={spot} aria-hidden="true" />
            {world?.boxes.map((b) => (
              <button key={b.id} className="xp-box" aria-label={`Explain ${b.name}`} aria-current={on.includes(b.id) || undefined}
                style={{ translate: `${b.x}px ${b.y}px`, width: b.w, height: b.h }}
                onClick={() => { setPeek(false); go(LINES.findIndex((l) => l.on.includes(b.id))); }}
                onFocus={(e) => setPeek(e.currentTarget.matches(':focus-visible'))} onBlur={() => setPeek(false)} />
            ))}
          </div>
        )}
      </div>

      <p className="xp-caption" key={i} aria-live={playing ? 'off' : 'polite'}>
        <span>
          {[...text.matchAll(/(\S+)(\s*)/g)].map((w) => (
            <span key={w.index}><span data-word={w.index + w[0].length <= at ? 'said' : w.index <= at ? 'now' : 'next'}>{w[1]}</span>{w[2]}</span>
          ))}
        </span>
      </p>

      <div className="xp-dock">
        <div className="xp-now">
          <span className="xp-ring" aria-hidden="true">
            <svg viewBox="0 0 36 36">
              <circle cx="18" cy="18" r="16" />
              <circle className="xp-arc" cx="18" cy="18" r="16" pathLength="100" strokeDasharray={`${progress * 100} 100`} />
            </svg>
            <img src={`${import.meta.env.BASE_URL}mark.svg`} width="17" height="16" alt="" />
          </span>
          <span className="xp-about">
            <b>{topic}</b>
            <small>Step {i + 1} of {LINES.length}{!playing && ' · Paused'}</small>
          </span>
        </div>
        <div className="xp-transport">
          <button aria-label="Previous sentence" disabled={!i} onClick={() => go(i - 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.500 6l-8 6 8 6zM6.500 6v12" /></svg>
          </button>
          <button className="xp-play" aria-label={playing ? 'Pause the lesson' : 'Play the lesson'} onClick={() => {
            // A line that is already finished (the still frame) starts over.
            if (!playing && time.current >= speakingSeconds(text)) { time.current = 0; setAt(0); }
            setPlaying(!playing);
          }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={playing ? 'M8.500 5.500v13M15.500 5.500v13' : 'M8 5.500l10.500 6.500L8 18.500z'} /></svg>
          </button>
          <button aria-label="Next sentence" disabled={i === LINES.length - 1} onClick={() => go(i + 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.500 6l8 6-8 6zM17.500 6v12" /></svg>
          </button>
        </div>
        <button className="xp-rate" aria-label={`Speed ${rate}×`} onClick={() => setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length])}>{rate}×</button>
      </div>
    </div>
  );
}

export function Explain() {
  return (
    <section id="explain" className="h-screen">
      <div className="h-head">
        <h2>It explains your diagram</h2>
        <p>Every box, talked through in plain English. Press one to jump there.</p>
      </div>
      <Lesson />
    </section>
  );
}
