import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import '@fontsource-variable/sora';
import './admin.css';
import { report } from '../ai/trace';

interface Note { kind: 'feature' | 'testimonial' | 'help'; text: string; name: string; at: number }
interface Inbox { list: Note[]; totals: Record<Note['kind'], number> }
const all = (inbox: Inbox | null) => Object.values(inbox?.totals ?? {}).reduce((a, b) => a + b, 0);
interface Data {
  at: number; online: number; creases: number; visitors: number; totals: Record<string, number>;
  days: { date: string; visitors: number; counts: Record<string, number> }[]; notes: Inbox | null;
}

const base = import.meta.env.BASE_URL;
const address = (name: string) => history.replaceState(null, '', base.replace(/\/?$/, '/') + name);
const show = (n: number) => n.toLocaleString('en-GB');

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

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const { status, sent } = await ask();
      if (status === 401) { setState('out'); address('admin-login'); return; }
      if (status !== 200) throw new Error(sent.error ?? `The server answered ${status}.`);
      setData(sent as unknown as Data); setState('in'); setError(''); address('admin');
    } catch (e) {
      report('App', 'loading the dashboard', e);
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
  return <Dashboard data={data} busy={busy} error={error} reload={load} leave={leave} />;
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

const TABS = ['Overview', 'Usage', 'Problems', 'Notes'] as const;

function Dashboard({ data, busy, error, reload, leave }: { data: Data; busy: boolean; error: string; reload: () => void; leave: () => void }) {
  const [tab, setTab] = useState(0);
  return (
    <div className="adm adm-app">
      <header className="adm-top">
        <a href={base} className="adm-brand"><img src={`${base}mark.svg`} width="24" height="23" alt="" />Unfold</a>
        <nav className="adm-tabs" aria-label="Views" style={{ '--at': tab } as React.CSSProperties}>
          {TABS.map((name, i) => <button type="button" key={name} aria-current={i === tab ? 'page' : undefined} onClick={() => setTab(i)}>{name}</button>)}
        </nav>
        <div className="adm-acts">
          <button type="button" onClick={reload} disabled={busy} aria-label="Reload" title={`Read at ${new Date(data.at).toLocaleTimeString()}`}>
            <svg viewBox="0 0 16 16" aria-hidden="true" data-spin={busy || undefined}><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5V5h-2.5" /></svg>
          </button>
          <button type="button" onClick={leave} aria-label="Sign out" title="Sign out">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 2.5h-3v11h3M10 5l3 3-3 3M13 8H6.5" /></svg>
          </button>
        </div>
      </header>
      {error && <p className="adm-error" role="alert">{error}</p>}
      <main className="adm-view" key={tab}>
        {tab === 0 ? <Overview data={data} /> : tab === 1 ? <Usage data={data} /> : tab === 2 ? <Problems data={data} /> : <Notes notes={data.notes} />}
      </main>
    </div>
  );
}

/** A box that scrolls inside itself, fading whichever edge has more beyond it. */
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

const open = (c: Record<string, number>) => Object.entries(c).reduce((sum, [k, n]) => (k.startsWith('open:') ? sum + n : sum), 0);
const CHARTS = [
  { name: 'Visitors', of: (d: Data['days'][number]) => d.visitors },
  { name: 'Page opens', of: (d: Data['days'][number]) => open(d.counts) },
  { name: 'Drawings', of: (d: Data['days'][number]) => d.counts.drawing ?? 0 },
  { name: 'Lessons', of: (d: Data['days'][number]) => d.counts.explain ?? 0 },
];
const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function Chart({ days }: { days: Data['days'] }) {
  const [pick, setPick] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const values = days.map(CHARTS[pick].of);
  const most = Math.max(...values, 1);
  const on = at ?? days.length - 1;
  return (
    <section className="adm-panel adm-chart">
      <div className="adm-head">
        <h2><b>{show(values[on])}</b> <span>{CHARTS[pick].name.toLowerCase()} · {day(days[on].date)}</span></h2>
        <div className="adm-chips" role="group" aria-label="What to draw">
          {CHARTS.map((c, i) => <button type="button" key={c.name} aria-pressed={i === pick} onClick={() => setPick(i)}>{c.name}</button>)}
        </div>
      </div>
      <div className="adm-bars" onPointerLeave={() => setAt(null)}>
        {values.map((v, i) => (
          <button type="button" key={days[i].date} data-on={i === on || undefined} aria-label={`${day(days[i].date)}: ${v}`}
            onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)}>
            <i style={{ height: `${(v / most) * 100}%`, '--i': i } as React.CSSProperties} />
          </button>
        ))}
      </div>
      <p className="adm-ends"><span>{day(days[0].date)}</span><span>most {show(most === 1 && !values.some(Boolean) ? 0 : most)}</span><span>Today (UTC)</span></p>
    </section>
  );
}

/** Names and numbers, each with a thin bar against the biggest. */
function Table({ title, head = 'What', rows, empty = 'Nothing yet.' }: { title: string; head?: string; rows: [string, number][]; empty?: string }) {
  const most = Math.max(...rows.map((r) => r[1]), 1);
  return (
    <section className="adm-panel">
      <h2>{title}</h2>
      <Scroll>
        {rows.length ? (
          <table>
            <thead><tr><th scope="col">{head}</th><th scope="col">Times</th></tr></thead>
            <tbody>{rows.map(([name, n]) => <tr key={name}><th scope="row">{name}{n > 0 && <i style={{ width: `${(n / most) * 100}%` }} />}</th><td>{show(n)}</td></tr>)}</tbody>
          </table>
        ) : <p className="adm-none">{empty}</p>}
      </Scroll>
    </section>
  );
}

/** The counts whose name starts with `start`, biggest first. */
const under = (totals: Data['totals'], start: string, names: Record<string, string> = {}): [string, number][] =>
  Object.entries(totals).filter(([k]) => k.startsWith(start)).map(([k, n]): [string, number] => [names[k.slice(start.length)] ?? k.slice(start.length), n]).sort((a, b) => b[1] - a[1]);

const PAGES = { home: 'Homepage', canvas: 'Whiteboard', docs: 'Docs', contact: 'Contact', soon: 'Coming soon' };
const AI = { groq: 'Groq', gemini: 'Gemini', openrouter: 'OpenRouter', openai: 'OpenAI', claude: 'Claude', anthropic: 'Claude', opencode: 'OpenCode' };
const VOICES = { edge: 'Edge (free)', elevenlabs: 'ElevenLabs', deepgram: 'Deepgram' };

function Overview({ data }: { data: Data }) {
  const t = data.totals;
  const tiles: [string, number][] = [['Visitors', data.visitors], ['Online now', data.online], ['Drawings', t.drawing ?? 0], ['Lessons', t.explain ?? 0], ['Creases', data.creases], ['Notes', all(data.notes)]];
  return (
    <Scroll className="adm-over">
      <dl className="adm-tiles">{tiles.map(([name, n], i) => <div key={name} style={{ '--i': i } as React.CSSProperties}><dt>{name}</dt><dd>{show(n)}</dd></div>)}</dl>
      <Chart days={data.days} />
      <Table title="Pages opened" head="Page" rows={under(t, 'open:', PAGES)} />
    </Scroll>
  );
}

function Usage({ data }: { data: Data }) {
  const t = data.totals;
  const used: [string, number][] = ([['Voice drawings', t.drawing], ['Boxes drawn', t.boxes], ['Lessons played', t.explain], ['Boards made', t.board], ['Camera turned on', t.camera], ['Creases made', t.crease]] as [string, number | undefined][])
    .map(([name, n]): [string, number] => [name, n ?? 0]).sort((a, b) => b[1] - a[1]);
  return (
    <Scroll className="adm-grid">
      <Table title="Features" head="Feature" rows={used} />
      <Table title="AI chosen" head="Provider" rows={under(t, 'provider:', AI)} />
      <Table title="Voice used" head="Voice" rows={under(t, 'voice:', VOICES)} />
      <Table title="Exports" head="Format" rows={under(t, 'export:', { png: 'PNG', svg: 'SVG', json: 'Board file' })} />
    </Scroll>
  );
}

function Problems({ data }: { data: Data }) {
  return (
    <div className="adm-one">
      <Table title="Failures, by step" head="Where" empty="Nothing has failed." rows={under(data.totals, 'failed:').map(([k, n]) => [k.replace(':', ' › ').replace(/-/g, ' '), n])} />
    </div>
  );
}

const KINDS = { all: 'All', feature: 'Ideas', testimonial: 'Testimonials', help: 'Help' } as const;

function Notes({ notes }: { notes: Inbox | null }) {
  const [kind, setKind] = useState<keyof typeof KINDS>('all');
  const rows = (notes?.list ?? []).filter((n) => kind === 'all' || n.kind === kind).slice(0, 20);
  const total = kind === 'all' ? all(notes) : notes?.totals[kind] ?? 0;
  return (
    <div className="adm-one">
      <section className="adm-panel">
        <div className="adm-head">
          <h2>Notes <span>{total > rows.length ? `latest ${rows.length} of ${show(total)}` : show(total)}</span></h2>
          <div className="adm-chips" role="group" aria-label="Kind">
            {(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => <button type="button" key={k} aria-pressed={k === kind} onClick={() => setKind(k)}>{KINDS[k]}</button>)}
          </div>
        </div>
        <Scroll key={kind}>
          {rows.length ? (
            <table className="adm-notes">
              <thead><tr><th scope="col">From</th><th scope="col">Note</th><th scope="col">When</th></tr></thead>
              <tbody>{rows.map((n) => (
                <tr key={`${n.at}-${n.text}`}>
                  <th scope="row">{n.name || 'No name'}<small>{KINDS[n.kind]}</small></th>
                  <td>{n.text}</td>
                  <td>{new Date(n.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="adm-none">{notes ? 'No notes yet.' : 'The notes could not be read. Press Reload.'}</p>}
        </Scroll>
      </section>
    </div>
  );
}
