import { useEffect, useRef, useState } from 'react';
import { IDS, PROVIDERS, type ProviderId } from '../../ai/providers';
import type { El, Point } from '../../shapes/types';
import { paintItem, tidy, type Item } from '../sections/YoursInk';
import './demos.css';

/* Small, simpler copies of parts of the app, to try. The names and numbers in them are made up. */
const logo = `${import.meta.env.BASE_URL}providers/groq.svg`;
const PHRASES: [string, number][] = [['so what happens is', 6], ['make sense?', 4], ['simple as that', 3]];

function Teacher() {
  const [phrases, setPhrases] = useState(PHRASES);
  const [rules, setRules] = useState(['Never call me “guys”']);
  const [rule, setRule] = useState('');
  return (
    <>
      <p className="m-title">How your teacher teaches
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

const COST: Record<ProviderId, string> = { groq: 'Free plan', gemini: 'Free plan', openrouter: 'Free models', claude: 'Paid', openai: 'Paid', opencode: 'Free' };
const LANGUAGES = ['English (US)', 'English (India)', 'English (UK)', 'Hindi', 'Telugu', 'Tamil'];

/** The settings window, to look through. It takes no key: that is only ever typed into the app. */
function Settings() {
  const [id, setId] = useState<ProviderId>('groq');
  const [online, setOnline] = useState(false);
  const p = PROVIDERS[id], local = id === 'opencode';
  const steps = local
    ? ['Install OpenCode on your computer.', 'Start Unfold with npm run dev and choose OpenCode.', 'Paste the password it prints into the box in the app.']
    : [<>Sign in at <a href={`https://${p.keys}`} target="_blank" rel="noreferrer">{p.keys}</a></>, 'Create a key there and copy it.', `In the app, choose ${p.name}, paste the key and press Save.`];
  return (
    <>
      <ol className="m-route" aria-label="Where your words go">
        <li>Your voice</li><li data-out={online || undefined}>Speech to text</li><li data-out>{p.name}</li><li>Your drawing</li>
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
      <label className="m-lang">Language you speak<select>{LANGUAGES.map((l) => <option key={l}>{l}</option>)}</select></label>
      <label className="m-switch"><input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} />Allow online speech recognition</label>
      <p className="m-about">{online ? 'On: if your computer has no speech model, your voice goes to your browser’s maker, such as Google or Microsoft.' : 'Off: your voice is not sent anywhere to be turned into text.'}</p>
    </>
  );
}

/** The 21 points the camera finds on a hand, for each gesture. */
type Pts = [number, number][];
const OPEN: Pts = [[50, 100], [34, 88], [24, 76], [16, 66], [10, 57], [38, 62], [34, 44], [32, 32], [30, 20], [50, 60], [50, 40], [50, 27], [50, 14], [61, 62], [64, 44], [66, 32], [68, 21], [71, 68], [77, 54], [80, 45], [83, 36]];
const ONE: Pts = [[50, 100], [36, 88], [32, 76], [40, 70], [50, 68], [38, 62], [34, 44], [32, 32], [30, 20], [50, 60], [52, 48], [53, 60], [52, 70], [61, 62], [64, 52], [63, 64], [62, 72], [71, 68], [74, 60], [72, 70], [70, 76]];
const PINCH: Pts = [[50, 100], [34, 88], [24, 74], [20, 54], [24, 36], [38, 62], [28, 50], [24, 42], [25, 34], [50, 60], [50, 40], [50, 27], [50, 16], [61, 62], [64, 44], [66, 32], [68, 23], [71, 68], [77, 54], [80, 45], [83, 37]];
const TWO: Pts = ONE.map((q, i) => (i >= 9 && i <= 12 ? OPEN[i] : q));
const FIST: Pts = ONE.map((q, i) => (i >= 6 && i <= 8 ? ([[36, 52], [39, 62], [40, 70]] as Pts)[i - 6] : q));
const GESTURES = [
  { name: 'Draw', how: 'Raise one finger and move it. It leaves a line.', pose: ONE, move: 'draw' },
  { name: 'Point', how: 'Two fingers up moves around without drawing.', pose: TWO, move: 'point' },
  { name: 'Grab', how: 'Pinch a shape to pick it up and carry it.', pose: PINCH, move: 'grab' },
  { name: 'Move board', how: 'Hold an open palm, then move to slide the whole board.', pose: OPEN, move: 'pan' },
  { name: 'Stop', how: 'A fist stops whatever you were doing.', pose: FIST, move: 'stop' },
];
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]];

function Hand() {
  const [at, setAt] = useState(0);
  const g = GESTURES[at];
  const path = BONES.map((bone) => bone.map((i, n) => `${n ? 'L' : 'M'}${g.pose[i][0]} ${g.pose[i][1]}`).join('')).join('');
  return (
    <>
      <svg className="m-hand" data-move={g.move} viewBox="0 0 320 200" role="img" aria-label={`${g.name}: ${g.how}`} key={g.move}>
        <g className="m-things">
          <rect x="24" y="30" width="70" height="42" rx="8" />
          <rect className="m-held" x="132" y="30" width="70" height="42" rx="8" />
          {g.move === 'draw' && <path className="m-ink" pathLength="100" d="M110 106q30-34 60-6t60-12" />}
        </g>
        <g className="m-mover">
          {/* Placed so the fingers that are working sit on what they work on. */}
            <g transform={`translate(${g.move === 'draw' ? '80 86' : g.move === 'grab' ? '143 16' : '110 70'})`}>
            {/* The path's own shape changes between gestures; the attribute is for browsers that cannot style it. */}
            <path className="m-bones" d={path} />
            {g.pose.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.6" />)}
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

const DEMOS: Record<string, () => JSX.Element> = { Canvas: Board, Talk, 'AI settings': Settings, Explain: Player, Teachers: Teacher, Hand, History };

export const hasDemo = (topic: string) => topic in DEMOS;

/** The demo for a topic, if it has one. */
export function Demo({ topic }: { topic: string }) {
  const Part = DEMOS[topic];
  return Part ? <figure className="m" aria-label="Try it, with example data"><Part /></figure> : null;
}
