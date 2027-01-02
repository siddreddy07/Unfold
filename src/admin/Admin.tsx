import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import '@fontsource-variable/sora';
import './admin.css';
import { Flag, Globe } from './Globe';
import places from './countries.json';
import { report } from '../ai/trace';

interface Note { kind: 'feature' | 'testimonial' | 'help'; text: string; name: string; at: number }
/** How many notes of each kind there are. */
type Totals = Record<Note['kind'], number>;
const all = (totals: Totals | null) => Object.values(totals ?? {}).reduce((a, b) => a + b, 0);
interface Page { list: Note[]; total: number }
interface Data {
  at: number; online: number; creases: number; visitors: number; totals: Record<string, number>; countries: Record<string, number>;
  days: { date: string; visitors: number; counts: Record<string, number> }[]; notes: Totals | null;
}

// The planets are large pictures, so they come only when a note is looked at.
const Planet = lazy(() => import('@winkfold/avatars/planets').then((m) => ({ default: m.PlanetsAvatar })));

const base = import.meta.env.BASE_URL;
const address = (name: string) => history.replaceState(null, '', base.replace(/\/?$/, '/') + name);
const show = (n: number) => n.toLocaleString('en-GB');

/** The shortest time between two tries, in milliseconds. */
const GAP = 120_000;

/** Seconds left until `until`. It redraws each second while there are any; nothing is asked of the server. */
function useWait(until: number) {
  const [, tick] = useState(0);
  const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  useEffect(() => {
    if (!left) return;
    const timer = setTimeout(() => tick((n) => n + 1), 1000);
    return () => clearTimeout(timer);
  });
  return left;
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

async function ask(init?: { body: object }) {
  const res = await fetch('/api/admin', init && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body) });
  const sent = await res.json().catch(() => ({})) as { error?: string };
  return { status: res.status, sent };
}

export function Admin() {
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<'loading' | 'out' | 'in'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** When Reload may be pressed again. */
  const [until, setUntil] = useState(0);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const { status, sent } = await ask();
      if (status === 401) { setState('out'); address('admin-login'); return; }
      if (status !== 200) throw new Error(sent.error ?? `The server answered ${status}.`);
      setUntil(Date.now() + ((sent as { wait?: number }).wait ?? GAP / 1000) * 1000);
      setData(sent as unknown as Data); setState('in'); setError(''); address('admin');
    } catch (e) {
      report('App', 'loading the dashboard', e);
      setUntil(Date.now() + GAP);
      setError(e instanceof Error ? e.message : 'Could not load.');
      setState((s) => (s === 'loading' ? 'out' : s));
    } finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function enter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try {
      const { status, sent } = await ask({ body: { email: form.get('email'), password: form.get('password') } });
      if (status !== 200) { setError(sent.error ?? 'Could not sign in.'); setBusy(false); return; }
      // This browser is the maker's from now on: nothing it does is counted.
      localStorage.setItem('unfold.owner', '1');
      await load();
    } catch (err) {
      report('App', 'signing in', err);
      setError('Could not reach the server.'); setBusy(false);
    }
  }

  async function leave() {
    try { await ask({ body: { out: true } }); setData(null); setState('out'); address('admin-login'); }
    catch (e) { report('App', 'signing out', e); setError('Could not sign out.'); }
  }

  if (state === 'loading') return <main className="adm adm-gate"><img className="adm-wait" src={`${base}mark.svg`} width="44" height="42" alt="Loading" /></main>;
  if (state === 'out' || !data) return <SignIn busy={busy} error={error} onSubmit={enter} />;
  return <Dashboard data={data} busy={busy} until={until} error={error} reload={load} leave={leave} />;
}

function SignIn({ busy, error, onSubmit }: { busy: boolean; error: string; onSubmit: (e: FormEvent<HTMLFormElement>) => void }) {
  const [seen, setSeen] = useState(false);
  return (
    <main className="adm adm-gate">
      <form className="adm-card" onSubmit={onSubmit}>
        <img src={`${base}mark.svg`} width="48" height="46" alt="" />
        <h1>Unfold</h1>
        <label>Email<input name="email" type="email" autoComplete="username" required maxLength={254} autoFocus /></label>
        <label>Password
          <span className="adm-secret">
            <input name="password" type={seen ? 'text' : 'password'} autoComplete="current-password" required maxLength={200} />
            <button type="button" aria-pressed={seen} onClick={() => setSeen(!seen)}>{seen ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        <button type="submit" className="adm-go" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p role="alert">{error}</p>
      </form>
    </main>
  );
}

const TABS = ['Story', 'World', 'Notes'] as const;
/** Shown in place of the words on phones and tablets. */
const ICONS = {
  Story: 'M2.5 4h11M2.5 8h11M2.5 12h6',
  World: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2M2 8h12M8 2c-4 3.5-4 8.500 0 12M8 2c4 3.5 4 8.500 0 12',
  Notes: 'M2.5 3.5h11v7.500H7L3.5 13.500V11h-1z',
};

function Dashboard({ data, busy, until, error, reload, leave }: { data: Data; busy: boolean; until: number; error: string; reload: () => void; leave: () => void }) {
  const [tab, setTab] = useState(0);
  const wait = useWait(until);
  // Notes already read, kept until Reload.
  const kept = useMemo(() => new Map<string, Page>(), [data.at]);
  const [kind, setKind] = useState<Kind>('all');
  return (
    <div className="adm adm-app">
      <header className="adm-notch">
        <a href={base} className="adm-brand"><img src={`${base}mark.svg`} width="24" height="23" alt="" />Unfold</a>
        <nav className="adm-tabs" aria-label="Views" style={{ '--at': tab } as React.CSSProperties}>
          <i aria-hidden="true" />
          {TABS.map((name, i) => (
            <button type="button" key={name} aria-label={name} title={name} aria-current={i === tab ? 'page' : undefined} onClick={() => setTab(i)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d={ICONS[name]} /></svg><span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="adm-acts">
          <button type="button" onClick={reload} disabled={busy || wait > 0} aria-label="Reload" title={`Read at ${new Date(data.at).toLocaleTimeString()}${wait ? `. Reload again in ${clock(wait)}` : ''}`}>
            {wait && !busy ? <span className="adm-cool">{clock(wait)}</span> : <svg viewBox="0 0 16 16" aria-hidden="true" data-spin={busy || undefined}><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5V5h-2.5" /></svg>}
          </button>
          <button type="button" onClick={leave} aria-label="Sign out" title="Sign out">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 2.5h-3v11h3M10 5l3 3-3 3M13 8H6.5" /></svg>
          </button>
        </div>
      </header>
      {error && <p className="adm-error" role="alert">{error}</p>}
      <main className="adm-view" key={tab}>
        {tab === 0 ? <Story data={data} notes={(k) => { setKind(k); setTab(2); }} />
          : tab === 1 ? <World countries={data.countries} /> : <Notes key={data.at} kept={kept} signedOut={reload} totals={data.notes} kind={kind} setKind={setKind} />}
      </main>
    </div>
  );
}

/** A part of the page that scrolls inside itself, fading whichever edge has more beyond it. */
function Scroll({ children, className = '' }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const look = useCallback(() => {
    const el = box.current;
    if (!el) return;
    el.toggleAttribute('data-above', el.scrollTop > 2);
    el.toggleAttribute('data-below', el.scrollHeight - el.clientHeight - el.scrollTop > 2);
  }, []);
  useLayoutEffect(() => {
    look();
    const watch = new ResizeObserver(look);
    watch.observe(box.current!);
    for (const child of box.current!.children) watch.observe(child);
    return () => watch.disconnect();
  });
  return <div ref={box} className={`adm-scroll ${className}`} onScroll={look} tabIndex={0}>{children}</div>;
}

type Day = Data['days'][number];
/** The sum of every count whose name starts with `start`. */
const sum = (c: Record<string, number>, start: string) => Object.entries(c).reduce((n, [k, v]) => (k.startsWith(start) ? n + v : n), 0);
/** The most used name under `start`. */
const top = (c: Record<string, number>, start: string) => Object.entries(c).filter(([k, v]) => v && k.startsWith(start)).sort((a, b) => b[1] - a[1])[0]?.[0].slice(start.length);
const one = (n: number, word: string, more = `${word}s`) => (n === 1 ? word : more);

/** What each number draws when tapped. */
const LINES = {
  visitors: ['visitors', (d: Day) => d.visitors],
  drawing: ['spoken diagrams', (d: Day) => d.counts.drawing ?? 0],
  boxes: ['boxes drawn', (d: Day) => d.counts.boxes ?? 0],
  explain: ['lessons', (d: Day) => d.counts.explain ?? 0],
  board: ['new boards', (d: Day) => d.counts.board ?? 0],
  camera: ['camera starts', (d: Day) => d.counts.camera ?? 0],
  exports: ['exports', (d: Day) => sum(d.counts, 'export:')],
  crease: ['Creases', (d: Day) => d.counts.crease ?? 0],
  canvas: ['whiteboard opens', (d: Day) => d.counts['open:canvas'] ?? 0],
  failed: ['failures', (d: Day) => sum(d.counts, 'failed:')],
} as const;
type Line = keyof typeof LINES;

const NAMES: Record<string, string> = { groq: 'Groq', gemini: 'Gemini', openrouter: 'OpenRouter', openai: 'OpenAI', claude: 'Claude', anthropic: 'Claude', opencode: 'OpenCode', edge: 'Edge', elevenlabs: 'ElevenLabs', deepgram: 'Deepgram' };
const Mark = ({ id }: { id: string }) => <span className="adm-mark"><img src={`${base}providers/${id === 'anthropic' ? 'claude' : id}.svg`} alt="" />{NAMES[id] ?? id}</span>;

const PAGES = { home: 'Homepage', canvas: 'Whiteboard', docs: 'Docs', contact: 'Contact', soon: 'Coming soon' };

/** The reasons counted for one kind of failure, commonest first. Older failures have none. */
const whys = (totals: Record<string, number>, failed: string) => {
  const start = `why:${failed.slice(7)}:`;
  return Object.entries(totals).filter(([k]) => k.startsWith(start)).sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k.slice(start.length).replace(/-/g, ' ')} ×${show(v)}`).join(', ');
};

/** What happened, told in sentences. A number is a button: its thirty days draw themselves below. */
function Story({ data, notes }: { data: Data; notes: (kind: Kind) => void }) {
  const [line, setLine] = useState<Line>('visitors');
  const [broken, setBroken] = useState(false);
  const t = data.totals;
  const n = (key: Line, value: number, words: string) => (
    <button type="button" className="adm-n" aria-pressed={line === key} onClick={() => setLine(key)}><b>{show(value)}</b> {words}</button>
  );
  const drawings = t.drawing ?? 0, lessons = t.explain ?? 0, boards = t.board ?? 0, camera = t.camera ?? 0, creases = data.creases, exports = sum(t, 'export:'), failures = sum(t, 'failed:');
  const provider = top(t, 'provider:'), voice = top(t, 'voice:');
  const inbox = ([['feature', 'idea', 'ideas'], ['testimonial', 'kind word', 'kind words'], ['help', 'call for help', 'calls for help']] as const)
    .map(([k, single, many]) => ({ k, n: data.notes?.[k] ?? 0, word: one(data.notes?.[k] ?? 0, single, many) }));
  const extras = [
    boards > 0 && n('board', boards, one(boards, 'new board')),
    camera > 0 && n('camera', camera, one(camera, 'camera start')),
    exports > 0 && n('exports', exports, one(exports, 'export')),
    creases > 0 && n('crease', creases, one(creases, 'Crease')),
  ].filter(Boolean) as ReactNode[];
  const where = Object.entries(t).filter(([k]) => k.startsWith('failed:')).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const words = useRef<HTMLElement>(null);
  // The words are made as large as lets the whole story and its graph sit on one screen.
  useLayoutEffect(() => {
    const text = words.current!, box = text.parentElement!;
    const fit = () => {
      text.style.fontSize = '';
      for (let size = parseFloat(getComputedStyle(text).fontSize); size > 14 && box.scrollHeight > box.clientHeight + 1; size -= 0.5) text.style.fontSize = `${size}px`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box.parentElement!);
    void document.fonts.ready.then(fit);
    return () => watch.disconnect();
  }, [data, broken]);
  return (
    <div className="adm-story">
      <Scroll>
        <article ref={words}>
          <p>{n('visitors', data.visitors, one(data.visitors, 'unique visitor'))} {one(data.visitors, 'has', 'have')} come by{data.online ? <>, <span className="adm-live">{show(data.online)} here now</span></> : ''}.</p>
          {t['open:canvas'] ? <p>{n('canvas', t['open:canvas'], one(t['open:canvas'], 'time', 'times'))} someone opened the whiteboard.</p> : <p className="adm-quiet">Nobody has opened the whiteboard yet.</p>}
          {drawings ? <p>They spoke {n('drawing', drawings, one(drawings, 'diagram'))} into being, {n('boxes', t.boxes ?? 0, one(t.boxes ?? 0, 'box', 'boxes'))} in all{provider && <>, mostly with <Mark id={provider} /></>}.</p> : <p className="adm-quiet">No diagram has been spoken yet.</p>}
          {lessons ? <p>Unfold explained {n('explain', lessons, one(lessons, 'lesson'))} out loud{voice && <>, mostly in <span className="adm-whole"><Mark id={voice} />’s voice</span></>}.</p> : <p className="adm-quiet">Nothing has been explained yet.</p>}
          {extras.length > 0 && <p>Along the way: {extras.map((x, i) => <span key={i}><span className="adm-whole">{x}{i < extras.length - 2 ? ',' : i === extras.length - 1 ? '.' : ''}</span>{i === extras.length - 2 ? ' and ' : ' '}</span>)}</p>}
          <p>
            In your inbox:{' '}
            {data.notes ? inbox.map((x, i) => (
              <span key={x.k}>
                {x.n ? <button type="button" className="adm-n" onClick={() => notes(x.k)}><b>{show(x.n)}</b> {x.word}</button> : <span className="adm-quiet">no {x.word}</span>}
                {i === 0 ? ', ' : i === 1 ? ' and ' : '.'}
              </span>
            )) : <span className="adm-quiet">it could not be read. Press Reload.</span>}
          </p>
          <p className="adm-small">Pages opened: {Object.entries(PAGES).map(([k, name]) => <span key={k} className="adm-page">{name} <b>{show(t[`open:${k}`] ?? 0)}</b></span>)}</p>
          <p className="adm-small">
            {failures ? <>{n('failed', failures, one(failures, 'thing broke', 'things broke'))} <button type="button" className="adm-more" aria-expanded={broken} onClick={() => setBroken(!broken)}>{broken ? 'hide' : 'where?'}</button></> : 'Nothing has broken.'}
            <span className="adm-read">Read at {new Date(data.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
          </p>
          {broken && <ul className="adm-broke">{where.map(([k, v]) => <li key={k}>{k.slice(7).replace(':', ', while ').replace(/-/g, ' ')}<b>×{show(v)}</b><small>{whys(t, k)}</small></li>)}</ul>}
        </article>
      </Scroll>
      <Ridge days={data.days} line={line} />
    </div>
  );
}

/** Thirty days as a ridge of light along the bottom. Point along it to read a day. */
function Ridge({ days, line }: { days: Data['days']; line: Line }) {
  const [at, setAt] = useState<number | null>(null);
  const [name, of] = LINES[line];
  const values = days.map(of), last = values.length - 1, most = Math.max(...values, 1);
  const x = (i: number) => (i / last) * 100, y = (v: number) => 94 - (v / most) * 80;
  // A curve through the middle of each pair of days, so it never dips below nothing.
  const path = values.map((v, i) => (i ? `C${(x(i) + x(i - 1)) / 2} ${y(values[i - 1])} ${(x(i) + x(i - 1)) / 2} ${y(v)} ${x(i)} ${y(v)}` : `M0 ${y(v)}`)).join('');
  const on = at ?? last;
  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last))));
  };
  const date = (i: number) => new Date(`${days[i].date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <figure className="adm-ridge">
      <figcaption><b>{show(values[on])}</b> {name} {on === last ? 'today' : `on ${date(on)}`}<span>30 days, UTC</span></figcaption>
      <div tabIndex={0} role="img" aria-label={`${name} over 30 days, ${values[last]} today`} onPointerMove={point} onPointerDown={point} onPointerLeave={() => setAt(null)}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') setAt(Math.max(0, on - 1)); if (e.key === 'ArrowRight') setAt(Math.min(last, on + 1)); }}>
        <svg key={line} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="adm-under" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3f68d8" stopOpacity="0.55" /><stop offset="1" stopColor="#3f68d8" stopOpacity="0" /></linearGradient></defs>
          <path d={`${path}L100 100L0 100Z`} fill="url(#adm-under)" />
          <path className="adm-stroke" d={path} />
        </svg>
        <i style={{ left: `${x(on)}%`, top: `${y(values[on])}%` }} />
      </div>
    </figure>
  );
}

const KINDS = { all: 'Everyone', feature: 'Ideas', testimonial: 'Kind words', help: 'Needs help' } as const;
type Kind = keyof typeof KINDS;

const region = new Intl.DisplayNames(['en'], { type: 'region' });

/** Where the pages were opened from: the globe, and the countries beside it. */
function World({ countries }: { countries: Data['countries'] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const list = Object.entries(countries).sort((a, b) => b[1] - a[1]);
  const spots = list.flatMap(([code, n]) => {
    const at = (places as unknown as Record<string, [number, number]>)[code];
    return at ? [{ code, name: region.of(code) ?? code, n, at, active: code === picked }] : [];
  });
  const pick = (code: string) => setPicked((was) => (was === code ? null : code));
  const most = list[0]?.[1] ?? 1;
  // A country picked on the globe may be further down the list than can be seen.
  const rows = useRef<HTMLOListElement>(null);
  useEffect(() => { rows.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [picked]);
  return (
    <div className="adm-world" data-empty={!list.length || undefined}>
      <Globe spots={spots} focus={spots.find((s) => s.active)?.at ?? null} onPick={pick} />
      <div className="adm-where">
        <h2><b>{show(list.length)}</b> {one(list.length, 'country', 'countries')}</h2>
        {list.length ? (
          <Scroll>
            <ol ref={rows}>{list.map(([code, n]) => (
              <li key={code}><button type="button" aria-pressed={code === picked} onClick={() => pick(code)}>
                <span><Flag code={code} />{region.of(code) ?? code}</span><b>{show(n)}</b><i style={{ width: `${(n / most) * 100}%` }} />
              </button></li>
            ))}</ol>
          </Scroll>
        ) : <p>Countries are noted from now on, on the live site. Nobody yet.</p>}
      </div>
    </div>
  );
}

/** When reading each kind of note last failed, so it is not asked again straight away. */
const failedAt = new Map<string, number>();

/** The newest of one kind, fetched the first time its tab is opened. */
function useNotes(kind: string, kept: Map<string, Page>, signedOut: () => void) {
  const [, redraw] = useState(0);
  const [failed, setFailed] = useState('');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    setFailed('');
    if (kept.has(kind)) return;
    if (Date.now() < (failedAt.get(kind) ?? 0) + GAP) return setFailed(kind);
    let gone = false;
    void (async () => {
      try {
        const res = await fetch(`/api/admin?notes=${kind}`);
        if (res.status === 401) return signedOut();
        if (!res.ok) throw new Error(`The server answered ${res.status}.`);
        kept.set(kind, await res.json() as Page);
        if (!gone) redraw((n) => n + 1);
      } catch (error) {
        report('App', 'reading the notes', error);
        failedAt.set(kind, Date.now());
        if (!gone) setFailed(kind);
      }
    })();
    return () => { gone = true; };
  }, [kind, again, kept, signedOut]);
  const wait = useWait((failedAt.get(kind) ?? 0) + GAP);
  return { page: kept.get(kind), failed: failed === kind, wait, retry: () => setAgain((n) => n + 1) };
}

/** The shape of a note while it is on its way. */
const Waiting = () => (
  <>
    <div className="adm-said adm-bones" role="status" aria-label="Loading notes"><blockquote><i /><i /><i /><i /></blockquote></div>
    <div className="adm-faces adm-bones" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <span key={i}><i /></span>)}</div>
    <p className="adm-count adm-bones" aria-hidden="true"><i /></p>
  </>
);

/** One note at a time, said large. The newest senders wait underneath as their planets. */
function Notes({ kept, signedOut, totals, kind, setKind }: { kept: Map<string, Page>; signedOut: () => void; totals: Totals | null; kind: Kind; setKind: (k: Kind) => void }) {
  const [at, setAt] = useState(0);
  const { page, failed, wait, retry } = useNotes(kind, kept, signedOut);
  const rows = page?.list ?? [], total = page?.total ?? 0;
  const note = rows[Math.min(at, rows.length - 1)];
  const step = (by: number) => setAt((i) => Math.max(0, Math.min(rows.length - 1, i + by)));
  return (
    <div className="adm-notes" onKeyDown={(e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); }}>
      <div className="adm-kinds" role="group" aria-label="Kind of note">
        {(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => <button type="button" key={k} aria-pressed={k === kind} onClick={() => { setKind(k); setAt(0); }}>{KINDS[k]}{totals && <sup>{show(k === 'all' ? all(totals) : totals[k])}</sup>}</button>)}
      </div>
      {failed ? <p className="adm-silent">The notes could not be read.<button type="button" className="adm-more" onClick={retry} disabled={wait > 0}>{wait ? `Try again in ${clock(wait)}` : 'Try again'}</button></p>
        : !page ? <Waiting />
        : !note ? <p className="adm-silent">{kind === 'all' ? 'Nobody has written yet.' : 'Nothing of this kind yet.'}</p>
        : (
          <>
            <Scroll className="adm-said" key={`${note.at}-${note.text}`}>
              <blockquote data-long={note.text.length > 220 || undefined}>
                <p>{note.text}</p>
                <footer><b>{note.name || 'No name'}</b> {KINDS[note.kind].toLowerCase()} · {new Date(note.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</footer>
              </blockquote>
            </Scroll>
            <div className="adm-faces">
              {rows.map((n, i) => (
                <button type="button" key={`${n.at}-${n.text}`} aria-pressed={n === note} aria-label={`Note from ${n.name || 'no name'}`} onClick={() => setAt(i)}>
                  <Suspense fallback={<i />}><Planet name={n.name || String(n.at)} size={44} shape="auto" role="none" aria-hidden="true" /></Suspense>
                </button>
              ))}
            </div>
            <p className="adm-count">{total > rows.length ? `The latest ${rows.length} of ${show(total)}` : `${show(total)} ${one(total, 'note')}`}</p>
          </>
        )}
    </div>
  );
}
