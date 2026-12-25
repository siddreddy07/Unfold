import { useEffect, useRef, useState } from 'react';
import { CANVAS } from '../common';
import { Close } from '../sections/Close';
import '../home.css';
import './soon.css';

/**
 * A map of this project's own code. Every box is a real file and every arrow a real import: keep it
 * true when files move. Positions are [wide x, wide y, tall x, tall y] on the board.
 */
const FILES: Record<string, { does: string; at: [number, number, number, number] }> = {
  'App.tsx': { does: 'the whole screen', at: [820, 0, 300, 0] },
  'speech.ts': { does: 'hears you', at: [0, 230, 0, 420] },
  'Notch.tsx': { does: 'hold ` and speak', at: [420, 230, 0, 210] },
  'explain.ts': { does: 'talks you through', at: [1640, 230, 600, 630] },
  'draw.ts': { does: 'asks your AI', at: [0, 460, 0, 630] },
  'editor.ts': { does: 'the board', at: [820, 460, 300, 1050] },
  'voice.ts': { does: 'reads aloud', at: [1640, 460, 600, 840] },
  'providers.ts': { does: 'your key, your model', at: [0, 690, 0, 840] },
  'diagram.ts': { does: 'reply into boxes', at: [420, 690, 300, 840] },
  'recognize.ts': { does: 'tidies your shapes', at: [820, 690, 0, 1260] },
  'history.ts': { does: 'undo', at: [1230, 690, 300, 1260] },
  'session.ts': { does: 'saves as you go', at: [1230, 230, 600, 210] },
  'db.ts': { does: 'stays in your browser', at: [1640, 690, 600, 1260] },
};
const LINKS = [
  ['App.tsx', 'Notch.tsx'], ['App.tsx', 'editor.ts'], ['App.tsx', 'session.ts'], ['Notch.tsx', 'speech.ts'], ['Notch.tsx', 'draw.ts'],
  ['Notch.tsx', 'diagram.ts'], ['Notch.tsx', 'editor.ts'], ['draw.ts', 'providers.ts'], ['editor.ts', 'recognize.ts'], ['editor.ts', 'history.ts'],
  ['session.ts', 'db.ts'], ['session.ts', 'editor.ts'], ['explain.ts', 'voice.ts'], ['explain.ts', 'editor.ts'],
];
const STOPS: { say: string; path: string; see: string[] }[] = [
  { say: 'It starts with a key you hold.', path: 'src/ui/Notch.tsx', see: ['Notch.tsx'] },
  { say: 'Your voice becomes words.', path: 'src/ai/speech.ts', see: ['Notch.tsx', 'speech.ts'] },
  { say: 'The words go to the AI you chose.', path: 'src/ai/draw.ts, src/ai/providers.ts', see: ['draw.ts', 'providers.ts'] },
  { say: 'Its reply becomes boxes on the board.', path: 'src/ai/diagram.ts, src/editor/editor.ts', see: ['diagram.ts', 'editor.ts'] },
  { say: 'And it stays on your computer.', path: 'src/storage/session.ts, src/storage/db.ts', see: ['session.ts', 'db.ts'] },
];
const W = 280, H = 108, LAST = STOPS.length + 1;

/** A box as a hand draws it: a little bowed, and past where it began. */
const box = `M${-W / 2 + 8} ${-H / 2 + 2}Q0 ${-H / 2 - 6} ${W / 2 - 7} ${-H / 2 + 3}Q${W / 2 + 6} 0 ${W / 2 - 4} ${H / 2 - 2}Q0 ${H / 2 + 6} ${-W / 2 + 4} ${H / 2 - 3}Q${-W / 2 - 6} 0 ${-W / 2 + 3} ${-H / 2 + 5}L${-W / 2 + 26} ${-H / 2 - 2}`;

function arrow([ax, ay]: number[], [bx, by]: number[], bow = 0) {
  // A link that would run behind a box, and look like two, is bent round it.
  if (bow) return `M${ax - W / 2 - 12} ${ay + 20}C${ax - bow} ${ay + 90} ${bx - bow} ${by - 90} ${bx - W / 2 - 12} ${by - 20}m-20 -4l20 4l-6 -19`;
  const dx = bx - ax, dy = by - ay;
  const k = Math.min((W / 2 + 14) / Math.abs(dx || 1e-6), (H / 2 + 14) / Math.abs(dy || 1e-6));
  const x1 = ax + dx * k, y1 = ay + dy * k, x2 = bx - dx * k, y2 = by - dy * k, t = Math.atan2(y2 - y1, x2 - x1);
  const barb = (s: number) => `${x2 - 18 * Math.cos(t + s)} ${y2 - 18 * Math.sin(t + s)}`;
  return `M${x1} ${y1}L${x2} ${y2}M${barb(0.45)}L${x2} ${y2}L${barb(-0.45)}`;
}

/** The board, seen through a camera that the scroll moves from file to file and then pulls back. */
function Journey() {
  const track = useRef<HTMLElement>(null), svg = useRef<SVGSVGElement>(null);
  const [stop, setStop] = useState(0);
  const [tall, setTall] = useState(() => innerWidth < innerHeight);
  const at = (name: string) => FILES[name].at.slice(tall ? 2 : 0, tall ? 4 : 2);
  /** When a file opens: after the headline, one row of the map after another. */
  const opens = (name: string) => 650 + (at(name)[1] / (tall ? 210 : 230)) * 260 + (at(name)[0] % 500) / 8;

  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0, before = 0, cam: number[] | null = null, goal = [0, 0, 1], size = [1, 1], here = 0, ease = 210, opened = still;

    /** The middle and scale that fit these files into the room above the words. */
    const aim = () => {
      const see = here > 0 && here < LAST ? STOPS[here - 1].see : Object.keys(FILES);
      const narrow = size[0] < size[1];
      const points = see.map((n) => FILES[n].at.slice(narrow ? 2 : 0, narrow ? 4 : 2));
      const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
      const left = Math.min(...xs) - W / 2, right = Math.max(...xs) + W / 2, top = Math.min(...ys) - H / 2, bottom = Math.max(...ys) + H / 2;
      // The first screen keeps the lower half for the headline; later ones a strip for the line said.
      const words = svg.current!.parentElement!.querySelector<HTMLElement>(here === 0 ? '.s-title' : '.s-close')!;
      const under = (words.offsetTop + words.offsetHeight + 24) / size[1];
      const room = here === 0 || here === LAST ? { from: under, to: 0.92 } : { from: 0.1, to: 0.66 };
      const wide = size[0] * 0.9, high = size[1] * (room.to - room.from);
      const scale = Math.min(wide / (right - left), high / (bottom - top), narrow ? 0.9 : 1.5);
      goal = [(left + right) / 2, (top + bottom) / 2 - (size[1] * ((room.from + room.to) / 2 - 0.5)) / scale, scale];
    };
    const paint = () => {
      const [x, y, scale] = cam!, w = size[0] / scale, h = size[1] / scale;
      svg.current!.setAttribute('viewBox', `${x - w / 2} ${y - h / 2} ${w} ${h}`);
    };
    const step = (now: number) => {
      const k = still ? 1 : 1 - Math.exp(-Math.min(50, before ? now - before : 16) / ease);
      before = now;
      cam = cam!.map((v, i) => (i === 2 ? v * (goal[2] / v) ** k : v + (goal[i] - v) * k));
      const there = Math.abs(cam[0] - goal[0]) < 0.3 && Math.abs(cam[1] - goal[1]) < 0.3 && Math.abs(cam[2] - goal[2]) < 0.001;
      if (there) cam = [...goal];
      paint();
      frame = there ? 0 : requestAnimationFrame(step);
    };
    const move = () => {
      aim();
      if (!cam && !opened && here === 0) {
        // On opening, the camera starts close and settles back as the map is drawn.
        opened = true; ease = 520; cam = [goal[0], goal[1], goal[2] * 1.45]; paint(); frame = requestAnimationFrame(step);
      } else if (!cam) { cam = [...goal]; paint(); }
      else if (!frame) { before = 0; frame = requestAnimationFrame(step); }
    };
    const read = () => {
      const r = track.current!.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - innerHeight)));
      here = Math.min(LAST, Math.floor(p * (LAST + 0.999)));
      if (here) ease = 210;
      setStop(here);
      move();
    };
    const fit = () => {
      const next = [svg.current!.clientWidth, svg.current!.clientHeight];
      if (next[0] === size[0] && next[1] === size[1]) return read();
      size = next;
      cancelAnimationFrame(frame);
      frame = 0;
      setTall(size[0] < size[1]);
      cam = null;
      read();
    };
    const watch = new ResizeObserver(fit);
    watch.observe(svg.current!);
    // The headline changes height once its font is in.
    void document.fonts.ready.then(fit);
    addEventListener('scroll', read, { passive: true });
    return () => { watch.disconnect(); removeEventListener('scroll', read); cancelAnimationFrame(frame); };
  }, []);

  const lit = stop > 0 && stop < LAST ? STOPS[stop - 1].see : null;
  return (
    <section className="s-track" ref={track} aria-label="A map of Unfold's own code">
      <div className="s-stage" data-stop={stop === 0 ? 'start' : stop === LAST ? 'end' : 'tour'}>
        <svg ref={svg} role="img" aria-label="Unfold's files as boxes, joined by arrows where one uses another">
          {LINKS.map(([a, b]) => (
            <path key={a + b} className="s-wire" style={{ animationDelay: `${opens(a) + 300}ms` }} pathLength="1" d={arrow(at(a), at(b), tall && a === 'Notch.tsx' && b === 'draw.ts' ? 215 : 0)} data-dim={lit && !(lit.includes(a) || lit.includes(b)) || undefined} />
          ))}
          {Object.entries(FILES).map(([name, f]) => (
            <g key={name} className="s-file" transform={`translate(${at(name).join(' ')})`} data-dim={lit && !lit.includes(name) || undefined} data-lit={lit?.includes(name) || undefined}>
              <path className="s-box" style={{ animationDelay: `${opens(name)}ms` }} pathLength="1" d={box} />
              <text y="-4" style={{ animationDelay: `${opens(name) + 320}ms` }}>{name}</text>
              <text className="s-does" y="31" style={{ animationDelay: `${opens(name) + 440}ms` }}>{f.does}</text>
            </g>
          ))}
        </svg>

        <div className="s-title">
          <h1><span><i>Soon your agent</i></span> <span><i>draws your code</i></span></h1>
          <div className="s-term">
            <p><b>&gt;</b> <span className="s-typed">draw how this project works</span></p>
            <p className="s-did"><i />Read {Object.keys(FILES).length} files of Unfold. Scroll to follow.</p>
          </div>
        </div>
        {STOPS.map((s, i) => (
          <p key={s.path} className="s-say" data-on={stop === i + 1 || undefined} aria-hidden={stop !== i + 1}>
            <span>{s.say}</span>
            {s.path.split(', ').map((path) => <code key={path}><i />Read({path})</code>)}
          </p>
        ))}
        <div className="s-close">
          <h2>Now picture your project.</h2>
          <div className="s-term"><p className="s-did"><i />Wrote the map: {Object.keys(FILES).length} boxes, {LINKS.length} arrows.</p></div>
          <p>A coding agent read Unfold’s code and wrote this map. Sending one to your board by itself is the part still being built. No date yet.</p>
          <a className="h-button" href={CANVAS}>Start drawing today</a>
        </div>
        <span className="s-dots" aria-hidden="true">{Array.from({ length: LAST + 1 }, (_, i) => <i key={i} data-on={i === stop || undefined} />)}</span>
      </div>
    </section>
  );
}

export function SoonPage() {
  return (
    <div className="h s">
      <header className="s-top">
        <a href={import.meta.env.BASE_URL} className="h-logo"><img src={`${import.meta.env.BASE_URL}mark.svg`} width="22" height="21" alt="" />Unfold</a>
        <span className="s-agents">
          {['Claude Code', 'Codex', 'OpenCode', 'Antigravity'].map((a, i) => <img key={a} style={{ animationDelay: `${1500 + i * 130}ms` }} src={`${import.meta.env.BASE_URL}providers/${a.toLowerCase().replace(' ', '')}.svg`} width="26" height="26" alt={a} title={a} />)}
        </span>
      </header>
      <main><Journey /></main>
      <Close />
    </div>
  );
}
