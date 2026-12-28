import { useEffect, useRef, useState } from 'react';
import { IDS, PROVIDERS, type ProviderId, opencodeSetup } from '../../ai/providers';
import { FaceArt } from '../../persona/Avatar';
import type { El, Point } from '../../shapes/types';
import { handLayers, POSES, type Pose } from '../flatHand';
import { paintItem, tidy, type Item } from '../sections/YoursInk';
import './demos.css';

/* Small, simpler copies of parts of the app, to try. The names and numbers in them are made up. */
const logo = `${import.meta.env.BASE_URL}providers/groq.svg`;
const PHRASES: [string, number][] = [['so what happens is', 6], ['make sense?', 4], ['simple as that', 3]];

/** Two made-up Creases, one in each of the two Winkfold styles the app offers. */
const FACES = [{ name: 'Maya', style: 'bauhaus' }, { name: 'Arun', style: 'pixels' }] as const;

function Teacher() {
  const [who, setWho] = useState(0);
  const [phrases, setPhrases] = useState(PHRASES);
  const [rules, setRules] = useState(['Never call me “guys”']);
  const [rule, setRule] = useState('');
  return (
    <>
      <div className="m-faces" role="group" aria-label="Creases">
        {FACES.map((f, i) => (
          <button type="button" key={f.name} aria-pressed={i === who} onClick={() => setWho(i)}>
            <FaceArt name={f.name} face={{ style: f.style, pick: 0 }} size={56} live={i === who} interactive />{f.name}
          </button>
        ))}
      </div>
      <p className="m-title">A Crease: how they teach
        <button type="button" onClick={() => setPhrases(PHRASES)}>Read again</button></p>
      <p className="m-label">Keeps saying</p>
      <ul className="m-chips">
        {phrases.map(([text, count]) => (
          <li key={text}>{text}<small>{count}×</small><button type="button" aria-label={`Remove “${text}”`} onClick={() => setPhrases(phrases.filter((p) => p[0] !== text))}>×</button></li>
        ))}
        {!phrases.length && <li className="m-none">All removed</li>}
      </ul>
      <p className="m-label">Your rules</p>
      <ul className="m-rules">
        {rules.map((r) => <li key={r}>{r}<button type="button" aria-label={`Remove “${r}”`} onClick={() => setRules(rules.filter((x) => x !== r))}>×</button></li>)}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); const next = rule.trim(); if (next && !rules.includes(next) && rules.length < 10) setRules([...rules, next]); setRule(''); }}>
        <input aria-label="New rule" value={rule} maxLength={80} placeholder="Use a cooking example" onChange={(e) => setRule(e.target.value)} />
        <button type="submit" disabled={!rule.trim()}>Add rule</button>
      </form>
      <p className="m-cost"><span>Reading their style<b>2,140 tokens</b></span><span>Added to each script<b>about 180</b></span></p>
    </>
  );
}

function History() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <svg className="m-sketch" viewBox="0 0 300 70" role="img" aria-label="Sketch: Sign in, Check, Session">
        {['Sign in', 'Check', 'Session'].map((t, i) => (
          <g key={t} transform={`translate(${8 + i * 104} 18)`}><rect width="76" height="34" rx="8" /><text x="38" y="21">{t}</text>{i < 2 && <path d="M80 17h20m-6-5 6 5-6 5" />}</g>
        ))}
      </svg>
      <p className="m-said">“A user signs in, we check, then make a session”</p>
      <p className="m-meta">
        <img src={logo} width="16" height="16" alt="Groq" />
        <b>3,420 tokens</b>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>SRT</button>
        <time>10:42</time>
      </p>
      {open && (
        <dl className="m-sum">
          <div><dt>Drawing it</dt><dd>1,240</dd></div>
          <div><dt>Explaining it</dt><dd>2,180</dd></div>
          <div><dt>Sent to explain</dt><dd>1,860</dd></div>
          <div><dt>Written back</dt><dd>320</dd></div>
          <div><dt>Total tokens</dt><dd>3,420</dd></div>
        </dl>
      )}
    </>
  );
}

const LINES = ['First the user signs in.', 'Next we check the password.', 'Then we start a session.'];
const RATES = [1, 1.25, 1.5];
function Player() {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => { if (at < LINES.length - 1) setAt(at + 1); else setPlaying(false); }, 2200 / RATES[rate]);
    return () => clearTimeout(t);
  }, [playing, at, rate]);
  const go = (n: number) => setAt(Math.max(0, Math.min(LINES.length - 1, n)));
  return (
    <>
      <div className="m-boxes" aria-hidden="true">{['Sign in', 'Check', 'Session'].map((t, i) => <span key={t} data-on={i === at || undefined}>{t}</span>)}</div>
      <p className="m-caption" aria-live="polite">{LINES[at]}</p>
      <div className="m-dock">
        <small>{at + 1} of {LINES.length}</small>
        <button type="button" aria-label="Previous sentence" disabled={!at} onClick={() => go(at - 1)}>‹</button>
        <button type="button" className="m-play" onClick={() => { if (!playing && at === LINES.length - 1) setAt(0); setPlaying(!playing); }}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" aria-label="Next sentence" disabled={at === LINES.length - 1} onClick={() => go(at + 1)}>›</button>
        <button type="button" aria-label={`Speed ${RATES[rate]}`} onClick={() => setRate((rate + 1) % RATES.length)}>{RATES[rate]}×</button>
      </div>
    </>
  );
}

/** A small board. The strokes go through the app's own shape tidying, so what you see is what it does. */
function Board() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const items = useRef<Item[]>([]);
  const stroke = useRef<Point[] | null>(null);
  const frame = useRef(0);
  const [said, setSaid] = useState('Draw a rough box, circle or line here');

  const paint = () => {
    const c = canvas.current!, ratio = devicePixelRatio || 1;
    if (c.width !== Math.round(c.clientWidth * ratio)) { c.width = Math.round(c.clientWidth * ratio); c.height = Math.round(c.clientHeight * ratio); }
    const ctx = c.getContext('2d')!, now = performance.now();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, c.clientWidth, c.clientHeight);
    let moving = false;
    for (const item of items.current) {
      const snap = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : (now - item.at) / 450;
      moving ||= snap < 2;
      paintItem(ctx, item, 1, Math.min(1, snap), snap - 1);
    }
    const s = stroke.current;
    if (s && s.length > 1) {
      ctx.strokeStyle = '#e6e6e3'; ctx.lineWidth = 2.6; ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      s.forEach((q) => ctx.lineTo(q.x, q.y));
      ctx.stroke();
    }
    cancelAnimationFrame(frame.current);
    if (moving) frame.current = requestAnimationFrame(paint);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const spot = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const end = () => {
    const s = stroke.current;
    stroke.current = null;
    if (!s || s.length < 4) return paint();
    const item = tidy(s, items.current.map((i): El => i.el), items.current.length + 7);
    item.at = performance.now();
    items.current.push(item);
    setSaid(item.name ? `Tidied into ${item.name === 'oval' || item.name === 'arrow' ? 'an' : 'a'} ${item.name}` : 'Kept as you drew it');
    paint();
  };

  return (
    <>
      <canvas ref={canvas} className="m-board" aria-label="Drawing area"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); stroke.current = [spot(e)]; }}
        onPointerMove={(e) => { if (stroke.current) { stroke.current.push(spot(e)); paint(); } }}
        onPointerUp={end} onPointerCancel={end} />
      <p className="m-foot"><span role="status">{said}</span><button type="button" onClick={() => { items.current = []; setSaid('Draw a rough box, circle or line here'); paint(); }}>Clear</button></p>
    </>
  );
}

const HEARD = 'a user signs in, we check the password, then start a session'.split(' ');
const STEPS = ['Sign in', 'Check', 'Session'];
type Stage = 'idle' | 'listening' | 'thinking' | 'drawing' | 'done';
const NOW: Record<Stage, string> = { idle: 'Hold ` or this button', listening: 'Listening', thinking: 'Your AI is working it out', drawing: 'Drawing', done: 'Done. Hold again to change it' };

/** Hold and let go, as on the canvas. No microphone: the sentence is a sample. */
function Talk() {
  const [stage, setStage] = useState<Stage>('idle');
  const [words, setWords] = useState(0);
  const [boxes, setBoxes] = useState(0);
  const hold = () => { setStage('listening'); setWords(0); setBoxes(0); };
  const letGo = () => setStage((s) => (s === 'listening' ? 'thinking' : s));

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Backquote' || e.repeat || (e.target as HTMLElement).tagName === 'INPUT') return;
      e.preventDefault();
      if (e.type === 'keydown') hold(); else letGo();
    };
    addEventListener('keydown', key); addEventListener('keyup', key); addEventListener('blur', letGo);
    return () => { removeEventListener('keydown', key); removeEventListener('keyup', key); removeEventListener('blur', letGo); };
  }, []);

  useEffect(() => {
    const next = (ms: number, job: () => void) => { const t = setTimeout(job, ms); return () => clearTimeout(t); };
    if (stage === 'listening' && words < HEARD.length) return next(190, () => setWords(words + 1));
    if (stage === 'thinking') return next(1100, () => setStage('drawing'));
    if (stage === 'drawing') return next(420, () => (boxes < STEPS.length ? setBoxes(boxes + 1) : setStage('done')));
  }, [stage, words, boxes]);

  const own = (e: React.KeyboardEvent) => (e.key === ' ' || e.key === 'Enter') && !e.repeat;
  return (
    <>
      <div className="m-notch" data-stage={stage}>
        <button type="button" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); hold(); }} onPointerUp={letGo} onPointerCancel={letGo}
          onKeyDown={(e) => own(e) && (e.preventDefault(), hold())} onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), letGo())} onContextMenu={(e) => e.preventDefault()}>
          <kbd>`</kbd><span role="status">{NOW[stage]}</span>
        </button>
        <p>{stage === 'idle' ? '' : HEARD.slice(0, words).join(' ')}</p>
      </div>
      <div className="m-flow" aria-label="The diagram">
        {STEPS.map((t, i) => <span key={t} data-on={i < boxes || undefined}>{t}</span>)}
      </div>
    </>
  );
}

/** A command with its Copy button. */
function Line({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="m-cmd">
      <code>{text}</code>
      <button type="button" onClick={() => void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>{done ? 'Copied' : 'Copy'}</button>
    </span>
  );
}

const COST: Record<ProviderId, string> = { groq: 'Free plan', gemini: 'Free plan', openrouter: 'Free models', claude: 'Paid', openai: 'Paid', opencode: 'Free' };

const VOICE_SERVICES = [
  { name: 'Edge', mark: 'edge', cost: 'Free', about: 'No key and no account. The sentences go to Microsoft to be read aloud.', steps: ['Set up the free helper once (steps below).', 'Press Test to check it is online.', 'Choose Edge, then pick a voice.'] },
  { name: 'ElevenLabs', mark: 'elevenlabs', cost: 'Your key', about: 'Can sound curious, excited, calm, serious or warm. Uses your credits.', steps: [<>Create a key at <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">elevenlabs.io</a></>, 'Paste it in and press Save.', 'Pick a voice, then press Use.'] },
  { name: 'Deepgram', mark: 'deepgram', cost: 'Your key', about: 'Two voices offered. Captions are paced by their length. Uses your credits.', steps: [<>Create a key at <a href="https://console.deepgram.com" target="_blank" rel="noreferrer">console.deepgram.com</a></>, 'Paste it in and press Save.', 'Pick a voice, then press Use.'] },
];

/** The settings window, to look through. It takes no key: that is only ever typed into the app. */
function Settings() {
  const [id, setId] = useState<ProviderId>('groq');
  const [tab, setTab] = useState<'ai' | 'voice'>('ai');
  const [voice, setVoice] = useState(0);
  const v = VOICE_SERVICES[voice];
  const p = PROVIDERS[id], local = id === 'opencode';
  const steps = local
    ? [<>Install it once:<Line text={opencodeSetup(location.origin).install} /></>, <>In an empty folder, run this and leave it open:<Line text={opencodeSetup(location.origin).serve} /></>, 'Paste the server password it prints into the box in the app. The app’s settings can also copy a prompt that has your AI do all this.']
    : [<>Sign in at <a href={`https://${p.keys}`} target="_blank" rel="noreferrer">{p.keys}</a></>, 'Create a key there and copy it.', `In the app, choose ${p.name}, paste the key and press Save.`];
  const tabs = (
    <div className="m-gestures m-tabs" role="group" aria-label="Settings">
      <button type="button" aria-pressed={tab === 'ai'} onClick={() => setTab('ai')}>AI provider</button>
      <button type="button" aria-pressed={tab === 'voice'} onClick={() => setTab('voice')}>Explanation voice</button>
    </div>
  );
  if (tab === 'voice') return (
    <>
      {tabs}
      <p className="m-label">Who speaks</p>
      <div className="m-providers" role="group" aria-label="Voice services">
        {VOICE_SERVICES.map((x, i) => (
          <button type="button" key={x.name} aria-pressed={i === voice} onClick={() => setVoice(i)}>
            <img src={`${import.meta.env.BASE_URL}providers/${x.mark}.svg`} width="18" height="18" alt="" />
            <span>{x.name}<small>{x.cost}</small></span>
          </button>
        ))}
      </div>
      <p className="m-about">{v.about}</p>
      <p className="m-label">How to set up {v.name}</p>
      <ol className="m-steps">{v.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
      {v.mark !== 'edge' && <><p className="m-label">{v.name} API key</p><p className="m-field" aria-label="An example of a hidden key">••••••••••••••••••••</p></>}
    </>
  );
  return (
    <>
      {tabs}
      <ol className="m-route" aria-label="Where your words go">
        <li>Your voice</li><li>Speech to text</li><li data-out>{p.name}</li><li>Your drawing</li>
      </ol>
      <p className="m-label">Who draws</p>
      <div className="m-providers" role="group" aria-label="Providers">
        {IDS.map((x) => (
          <button type="button" key={x} aria-pressed={x === id} onClick={() => setId(x)}>
            <img src={`${import.meta.env.BASE_URL}providers/${x}.svg`} width="18" height="18" alt="" />
            <span>{PROVIDERS[x].name}<small>{COST[x]}</small></span>
          </button>
        ))}
      </div>
      <p className="m-about">{p.note}</p>
      <p className="m-label">How to set up {p.name}</p>
      <ol className="m-steps">{steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
      <p className="m-label">{p.name} {local ? 'server password' : 'API key'}</p>
      <p className="m-field" aria-label="An example of a hidden key">••••••••••••••••••••</p>
      <p className="m-label">Model, already filled in</p>
      <p className="m-field">{p.model}</p>
      <label className="m-switch" data-fixed><input type="checkbox" checked disabled readOnly />Online speech recognition</label>
      <p className="m-about">Always on: if your computer has no speech model, your voice goes to your browser’s maker, such as Google or Microsoft.</p>
    </>
  );
}

const GESTURES = [
  { name: 'Draw', how: 'Raise one finger and move it. It leaves a line.', pose: POSES.point, move: 'draw', at: '80 86' },
  { name: 'Zoom', how: 'Pinch on empty board. Lift to zoom in, lower to zoom out.', pose: POSES.pinch, move: 'zoom', at: '196 62' },
  { name: 'Move board', how: 'Hold an open palm, then move to slide the whole board.', pose: POSES.palm, move: 'pan', at: '110 70' },
];

function FlatHand({ pose }: { pose: Pose }) {
  return <>{handLayers(pose).map((l, i) => <path key={i} d={l.d} style={{ fill: l.fill ?? 'none', stroke: l.stroke, strokeWidth: l.width }} />)}</>;
}

function Hand() {
  const [at, setAt] = useState(0);
  const g = GESTURES[at];
  // It goes through the three by itself; choosing one starts its turn again.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setTimeout(() => setAt((at + 1) % GESTURES.length), 4800);
    return () => clearTimeout(t);
  }, [at]);
  return (
    <>
      <svg className="m-hand" data-move={g.move} viewBox="0 0 320 200" role="img" aria-label={`${g.name}: ${g.how}`} key={g.move}>
        <g className="m-things">
          <rect x="24" y="30" width="70" height="42" rx="8" />
          <rect x="132" y="30" width="70" height="42" rx="8" />
          {g.move === 'draw' && <path className="m-ink" pathLength="100" d="M110 106q30-34 60-6t60-12" />}
        </g>
        <g className="m-mover">
          {/* Placed so the fingers that are working sit on what they work on. */}
          <g transform={`translate(${g.at})`}>
            <FlatHand pose={g.pose} />
          </g>
        </g>
      </svg>
      <div className="m-gestures" role="group" aria-label="Gestures">
        {GESTURES.map((x, i) => <button type="button" key={x.name} aria-pressed={i === at} onClick={() => setAt(i)}>{x.name}</button>)}
      </div>
      <p className="m-about" role="status">{g.how}</p>
    </>
  );
}

const DEMOS: Record<string, () => JSX.Element> = { Canvas: Board, Talk, 'AI settings': Settings, Explain: Player, Creases: Teacher, Hand, History };

export const hasDemo = (topic: string) => topic in DEMOS;

/** The demo for a topic, if it has one. */
export function Demo({ topic }: { topic: string }) {
  const Part = DEMOS[topic];
  return Part ? <figure className="m" aria-label="Try it, with example data"><Part /></figure> : null;
}
