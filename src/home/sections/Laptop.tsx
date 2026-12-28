import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { isLinear, type El } from '../../shapes/types';
import { Icon, Ring } from '../../ui/Icons';
import { build, drawScene, PER, sceneSeconds, THINK, view, WORD, type Built, type Scene } from '../board';
import { Pause, useFonts } from '../common';
import { useClock } from '../useClock';
import './laptop.css';

const SCENE: Scene = {
  said: 'show me how a JWT is signed at login and checked on every request',
  reply: 'a(Login)\nb[Sign JWT]\nc[API request]\nd{Signature valid?}\ne[Send data]\nf[401]\na>b\nb>c token\nc>d\nd>e yes\nd>f no',
};
const SAID = SCENE.said.split(' '), SPOKEN = SAID.length * WORD;
/** Seconds the board waits before the key goes down. */
const LEAD = 1.2;
const MOST = 2.2;
const mark = `${import.meta.env.BASE_URL}mark.svg`;

/** Row widths to try: the screen keeps whichever draws the diagram largest. */
const ROWS = [1900, 1400, 1100, 800, 660, 560, 340];

type State = 'idle' | 'listening' | 'thinking' | 'drawing' | 'done';
const TOOLS = ['select', 'hand', 'free', 'rect', 'ellipse', 'diamond', 'line', 'arrow', 'text', 'eraser'] as const;

/** A laptop lid running the real hold-and-speak screen: hold, listen, send, draw. */
export function Laptop({ held }: { held: boolean }) {
  const box = useRef<HTMLDivElement>(null), screen = useRef<HTMLDivElement>(null), paper = useRef<HTMLDivElement>(null);
  const ink = useRef<HTMLCanvasElement>(null), spot = useRef<HTMLSpanElement>(null), key = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState({ w: 1100, h: 640, scale: 1 });
  const [now, setNow] = useState<{ state: State; said: number; step: number }>({ state: 'idle', said: 0, step: 0 });
  const ready = useFonts();
  const narrow = size.w < 700;

  useLayoutEffect(() => {
    const node = screen.current!;
    const measure = () => {
      const w = node.clientWidth, h = node.clientHeight;
      // The app is laid out at a fixed width and scaled as a whole, so it keeps its own proportions.
      const wide = w < 600 ? 500 : 1100;
      if (w && h) setSize({ w: wide, h: Math.round((h * wide) / w), scale: w / wide });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  const built = useMemo(() => {
    const w = size.w - (narrow ? 24 : 120), h = size.h - 190;
    let best: Built | null = null, most = 0;
    for (const row of ROWS) {
      const b = build(SCENE.reply, row < 500, row), { k } = view(w, h, b.els, MOST);
      if (k > most) { best = b; most = k; }
    }
    return best!;
  }, [size.w, size.h, narrow, ready]);
  const shapes = useMemo(() => built.els.filter((e) => !isLinear(e)), [built]);
  const length = LEAD + sceneSeconds(SCENE, built);

  const at = useRef(0), last = useRef<number | null>(null), holding = useRef(false), moves = useRef(true);
  const show = () => {
    const t = moves.current || holding.current ? at.current : length - 1;
    const st = t - LEAD;
    drawScene(ink.current!, SCENE, built, Math.max(0, st), MOST);
    const drawnFor = st - SPOKEN - THINK;
    const state: State = st < 0 ? 'idle' : st < SPOKEN ? 'listening' : drawnFor < 0 ? 'thinking' : drawnFor < built.els.length * PER ? 'drawing' : 'done';
    let step = 0;
    const mark = spot.current!;
    mark.hidden = state !== 'drawing';
    if (state === 'drawing') {
      const i = Math.floor(drawnFor / PER);
      step = built.els.slice(0, i + 1).filter((e) => !isLinear(e)).length;
      const el: El = built.els[i];
      const { k, x, y } = view(ink.current!.clientWidth, ink.current!.clientHeight, built.els, MOST);
      mark.style.translate = `${x + el.x * k - 8}px ${y + el.y * k - 8}px`;
      mark.style.width = `${el.w * k + 16}px`;
      mark.style.height = `${el.h * k + 16}px`;
    }
    const said = state === 'listening' ? Math.floor(st / WORD) + 1 : SAID.length;
    key.current!.dataset.down = String(state === 'listening');
    setNow((n) => (n.state === state && n.said === said && n.step === step ? n : { state, said, step }));
  };

  const clock = useClock((s) => {
    const passed = last.current === null ? 0 : s - last.current;
    last.current = s;
    at.current += Math.min(passed, 0.1);
    // While it is held it only listens: nothing is sent until the key is let go.
    if (holding.current) at.current = Math.min(at.current, LEAD + SPOKEN - 0.02);
    else if (at.current >= length) at.current = 0;
    show();
  }, 3600, box);
  moves.current = clock.moves;
  useEffect(show, [built, size, clock.moves]);

  useEffect(() => {
    if (held === holding.current) return;
    holding.current = held;
    at.current = held ? LEAD : Math.max(at.current, LEAD + SPOKEN);
    if (held && clock.paused) clock.toggle();
    show();
  }, [held]); // eslint-disable-line react-hooks/exhaustive-deps

  const { state, said, step } = now;
  const label = state === 'idle' ? 'Hold ` and speak'
    : state === 'listening' ? SAID.slice(0, said).join(' ')
    : state === 'thinking' ? SCENE.said
    : state === 'drawing' ? `Drawing ${shapes[Math.max(0, step - 1)]?.text ?? ''}`
    : `${shapes.length} boxes drawn`;

  return (
    <div className="h-laptop" ref={box}>
      <div className="h-lid">
        <div className="h-screenwin" ref={screen}>
          <div className="h-app" style={{ width: size.w, height: size.h, scale: String(size.scale) }} data-narrow={narrow || undefined} role="img"
            aria-label={`The Unfold board. A person holds the backtick key and says: ${SCENE.said}. The flow diagram is then drawn.`}>
            <div className="h-paper" ref={paper}>
              <canvas ref={ink} />
              <span ref={spot} className="h-spot" hidden />
            </div>
            <div className="h-top">
              <span className="h-brand"><img src={mark} width="22" height="21" alt="" /><b>Unfold</b></span>
              <Icon name="boards" size={17} />
              <span className="h-name">JWT auth</span>
              <span className="h-saved">Saved</span>
              <span className="h-end">
                <Icon name="undo" size={17} /><Icon name="redo" size={17} /><Icon name="teacher" size={17} /><Icon name="help" size={17} />
                <span className="h-export"><Icon name="export" size={15} />Export</span>
              </span>
            </div>
            <div className="h-rail">{TOOLS.map((t, i) => <span key={t} data-on={i === 0 || undefined}><Icon name={t} size={18} /></span>)}</div>
            <div className="h-notch" data-state={state}>
              {(state === 'listening' || state === 'drawing' || state === 'thinking') && <span className="h-glow" />}
              {(state === 'listening' || state === 'drawing' || state === 'thinking') && <span className="h-stop"><Icon name="close" size={12} />{state === 'listening' ? 'Cancel' : 'Stop'}</span>}
              {state === 'idle' && <span className="h-history">History</span>}
              <div className="h-notch-main">
                {(state === 'thinking' || state === 'drawing') && <Ring name="Groq" size={34} value={state === 'drawing' ? step / shapes.length : undefined} />}
                <span className="h-notch-label">{label}</span>
                {state === 'drawing' && <span className="h-count">{step} of {shapes.length}</span>}
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* Outside the lid, so the fade along its lower edge does not take the key with it. */}
      <span className="h-key" ref={key} style={{ '--s': size.scale } as CSSProperties} aria-hidden="true"><kbd>`</kbd>Hold</span>
      <Pause {...clock} />
    </div>
  );
}
