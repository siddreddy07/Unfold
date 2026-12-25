import { useEffect, useRef, useState, type ReactNode } from 'react';
import { report } from '../../ai/trace';
import { Pause } from '../common';
import './glass.css';

/** A made-up thing to ask for, and what gets drawn. The agent link is not built. */
export interface Story { ask: string; file: string; boxes: string[]; edges: [number, number][]; note: string; marked: number; said: string }

type Spot = [number, number];
/** Where things sit, on a wide pane and on an upright one. */
const LAYOUTS = {
  wide: { w: 1000, h: 500, boxes: [[105, 200], [370, 200], [650, 200], [370, 360], [650, 360], [895, 360]] as Spot[], note: [855, 122] as Spot, caption: 468, font: 30, box: [190, 74] },
  tall: { w: 500, h: 640, boxes: [[118, 160], [382, 160], [382, 310], [118, 310], [382, 460], [118, 460]] as Spot[], note: [118, 235] as Spot, caption: 575, font: 33, box: [214, 82] },
};
const AGENTS = [['Claude Code', 'claudecode'], ['Codex', 'codex'], ['OpenCode', 'opencode'], ['Antigravity', 'antigravity']];
const BOARD = '#0b0c10', INK = '#f2f2ef', BLUE = '#8fafff';
/** How long a wiped patch stays clear, in seconds, and how much of that is the fogging back. */
const LIFE = 5, FOG = 2.8;
const clamp = (k: number) => Math.max(0, Math.min(1, k));
const ease = (k: number) => 1 - (1 - clamp(k)) ** 3;

const FIRST_BOX = 3.2, PER_BOX = 0.85;
const timing = (s: Story) => {
  const note = FIRST_BOX + s.boxes.length * PER_BOX + 0.2, say = note + 1.2;
  return { note, say, end: say + s.said.split(' ').length * 0.26 + 3 };
};

/** Where the line between two box centres leaves the first box. */
function rim(a: Spot, b: Spot, [w, h]: number[]): Spot {
  const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.min((w / 2 + 12) / Math.abs(dx || 1e-6), (h / 2 + 12) / Math.abs(dy || 1e-6));
  return [a[0] + dx * k, a[1] + dy * k];
}

/** Draws the board as it stands `t` seconds in, and says where the agent's pen is. */
function paint(c: CanvasRenderingContext2D, story: Story, l: typeof LAYOUTS.wide, t: number): Spot {
  const at = timing(story), [w, h] = l.box;
  let pen: Spot = [40, 30];
  const stroke = (path: Path2D, length: number, k: number, colour: string, width: number) => {
    if (k <= 0) return;
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.setLineDash([length, length]);
    c.lineDashOffset = length * (1 - k);
    c.stroke(path);
    c.setLineDash([]);
  };
  c.lineCap = c.lineJoin = 'round';
  c.textBaseline = 'middle';

  // What was asked, as typed in a terminal.
  const typed = story.ask.slice(0, Math.round(story.ask.length * clamp((t - 0.2) / 1.7)));
  c.textAlign = 'left';
  c.font = `${l.font * 0.66}px ui-monospace, Consolas, monospace`;
  c.fillStyle = BLUE;
  c.fillText('>', 6, 30);
  c.fillStyle = INK;
  c.fillText(typed, 30, 30);
  if (t < FIRST_BOX) pen = [36 + c.measureText(typed).width, 34];
  if (t > 2.1) {
    c.fillStyle = '#7f8598';
    c.font = `${l.font * 0.54}px ui-monospace, Consolas, monospace`;
    c.fillText(`${t < FIRST_BOX ? 'Reading' : 'Read'} ${story.file}`, 30, 64);
  }

  for (const [from, to] of story.edges) {
    const k = ease((t - FIRST_BOX - to * PER_BOX) / 0.5);
    if (!k) continue;
    const a = rim(l.boxes[from], l.boxes[to], l.box), b = rim(l.boxes[to], l.boxes[from], l.box), turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const line = new Path2D(), length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    line.moveTo(...a);
    line.quadraticCurveTo((a[0] + b[0]) / 2 + 5, (a[1] + b[1]) / 2 - 7, ...b);
    stroke(line, length + 8, k, BLUE, 3.4);
    if (k > 0.85) {
      const head = new Path2D();
      head.moveTo(b[0] - 15 * Math.cos(turn + 0.5), b[1] - 15 * Math.sin(turn + 0.5));
      head.lineTo(...b);
      head.lineTo(b[0] - 15 * Math.cos(turn - 0.5), b[1] - 15 * Math.sin(turn - 0.5));
      stroke(head, 40, 1, BLUE, 3.4);
    }
  }

  story.boxes.forEach((text, i) => {
    const since = t - FIRST_BOX - i * PER_BOX - 0.2, k = ease(since / 0.65);
    if (since <= 0) return;
    const [x, y] = l.boxes[i], left = x - w / 2, top = y - h / 2;
    const path = new Path2D();
    // Drawn a little past where it began, as a hand does.
    path.moveTo(left + 7, top + 1);
    path.quadraticCurveTo(x, top - 5, left + w - 5, top + 2);
    path.quadraticCurveTo(left + w + 4, y, left + w - 3, top + h - 1);
    path.quadraticCurveTo(x, top + h + 5, left + 3, top + h - 2);
    path.quadraticCurveTo(left - 4, y, left + 2, top + 3);
    path.lineTo(left + 18, top - 2);
    c.fillStyle = `rgb(58 104 232 / ${(i === story.marked && t > at.note ? 0.4 : 0.15) * k})`;
    c.fillRect(left + 3, top + 3, w - 6, h - 6);
    stroke(path, 2 * (w + h) + 30, k, INK, 3);
    c.globalAlpha = clamp((since - 0.3) / 0.3);
    c.fillStyle = INK;
    c.textAlign = 'center';
    c.font = `${l.font}px 'Patrick Hand', cursive`;
    c.fillText(text, x, y + 2);
    c.globalAlpha = 1;
    if (since < PER_BOX) pen = [left + w * (0.25 + 0.65 * k), y + h * (0.55 - 0.3 * Math.sin(k * Math.PI))];
  });

  // The thing it noticed: a ring round one box, and a few words beside it.
  if (t > at.note) {
    const [x, y] = l.boxes[story.marked], k = ease((t - at.note) / 0.7), ring = new Path2D();
    ring.ellipse(x, y, w * 0.66, h * 0.86, -0.04, -0.6, Math.PI * 2 - 0.3);
    stroke(ring, Math.PI * (w * 0.66 + h * 0.86) + 40, k, BLUE, 2.6);
    c.globalAlpha = clamp((t - at.note - 0.4) / 0.4);
    c.fillStyle = BLUE;
    c.textAlign = 'center';
    c.font = `${l.font * 0.86}px 'Patrick Hand', cursive`;
    c.fillText(story.note, ...l.note);
    c.globalAlpha = 1;
    // The pen rests under the box it ringed, clear of the words.
    pen = [l.boxes[story.marked][0] + w / 3, l.boxes[story.marked][1] + h / 2 + 4];
  }

  // Explain's captions, with the word being said underlined.
  if (t > at.say) {
    const words = story.said.split(' '), now = Math.min(words.length - 1, Math.floor((t - at.say) / 0.26));
    c.font = `500 ${l.font * 0.6}px 'Sora Variable', system-ui, sans-serif`;
    c.textAlign = 'left';
    const rows: number[][] = [[]];
    let wide = 0;
    words.forEach((word, i) => {
      const size = c.measureText(`${word} `).width;
      if (wide + size > l.w - 40 && rows[rows.length - 1].length) { rows.push([]); wide = 0; }
      rows[rows.length - 1].push(i);
      wide += size;
    });
    rows.forEach((row, r) => {
      let x = (l.w - c.measureText(row.map((i) => words[i]).join(' ')).width) / 2;
      const y = l.caption + r * l.font;
      for (const i of row) {
        const size = c.measureText(words[i]).width;
        c.fillStyle = i <= now ? INK : '#5b5f6d';
        c.fillText(words[i], x, y);
        if (i === now) { c.fillStyle = '#5a84f2'; c.fillRect(x, y + l.font * 0.45, size, 4); }
        x += size + c.measureText(' ').width;
      }
    });
  }
  return pen;
}

/** The agent's own cursor, wearing its name. */
function cursor(c: CanvasRenderingContext2D, [x, y]: Spot, name: string, mark: HTMLImageElement, size: number, room: number) {
  c.save();
  c.translate(x, y);
  c.fillStyle = BLUE;
  c.fill(new Path2D('M0 0l7 23 4.5-9L21 10z'));
  c.scale(size, size);
  c.font = "600 15px 'Sora Variable', system-ui, sans-serif";
  const wide = c.measureText(name).width + 50;
  // Kept on the board: near the right edge the name hangs to the left.
  const left = x + (16 + wide) * size > room ? -wide - 4 : 16;
  c.fillStyle = '#2d58cc';
  c.shadowColor = '#3c6be0';
  c.shadowBlur = 24;
  c.beginPath();
  c.roundRect(left, 20, wide, 34, 17);
  c.fill();
  c.shadowBlur = 0;
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(left + 19, 37, 12, 0, Math.PI * 2);
  c.fill();
  if (mark.complete && mark.naturalWidth) c.drawImage(mark, left + 11, 29, 16, 16);
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText(name, left + 38, 38);
  c.restore();
}

const layer = () => {
  const el = document.createElement('canvas');
  return [el, el.getContext('2d')!] as const;
};

/**
 * A pane of fogged glass with an agent drawing behind it. The pointer wipes it clear for a moment;
 * the glass also clears a little round the agent's pen. `children` sit on the glass, and the board
 * is fitted into the element they mark with `data-board`.
 */
export function Glass({ story, className = '', children }: { story: Story; className?: string; children?: ReactNode }) {
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [paused, setPaused] = useState(false);
  const pane = useRef<HTMLDivElement>(null), view = useRef<HTMLCanvasElement>(null);
  const halt = useRef(false);
  halt.current = paused;

  useEffect(() => {
    const host = pane.current!, canvas = view.current!;
    let frame = 0;
    try {
      const out = canvas.getContext('2d')!;
      const [sharp, s] = layer(), [soft, f] = layer(), [mask, m] = layer(), [clear, k] = layer(), [grain, g] = layer(), [brush, b] = layer();
      // Condensation: a fine grain, and droplets that each catch the light underneath.
      grain.width = grain.height = 320;
      const dots = g.createImageData(320, 320);
      for (let i = 0; i < dots.data.length; i += 4) dots.data.set([190, 205, 255, Math.random() * 18], i);
      g.putImageData(dots, 0, 0);
      for (let i = 0; i < 55; i++) {
        const x = 6 + Math.random() * 308, y = 6 + Math.random() * 308, r = 0.8 + Math.random() ** 3 * 3.4;
        g.fillStyle = 'rgb(3 6 18 / 0.3)';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgb(205 220 255 / 0.55)';
        g.lineWidth = 0.8;
        g.beginPath(); g.arc(x, y, r, 0.25, Math.PI - 0.25); g.stroke();
      }
      brush.width = brush.height = 128;
      const soften = b.createRadialGradient(64, 64, 20, 64, 64, 64);
      soften.addColorStop(0, '#000');
      soften.addColorStop(1, 'transparent');
      b.fillStyle = soften;
      b.fillRect(0, 0, 128, 128);
      const marks = AGENTS.map(([, file]) => Object.assign(new Image(), { src: `${import.meta.env.BASE_URL}providers/${file}.svg` }));

      let W = 1, H = 1, ratio = 1, layout = LAYOUTS.wide, fit = { x: 0, y: 0, k: 1 };
      let t = still ? timing(story).end - 1 : 4.6, agent = 0, clock = 0, last = 0, seen = true;
      let pen: Spot | null = null;
      let wipes: { x: number; y: number; born: number }[] = [];
      let swipeAt = 0.9;
      let finger: Spot | null = null;

      const radius = () => Math.max(52, Math.min(120, W * 0.085));
      const size = () => {
        const box = host.getBoundingClientRect();
        const area = (host.querySelector('[data-board]') ?? host).getBoundingClientRect();
        W = Math.max(1, Math.round(box.width));
        H = Math.max(1, Math.round(box.height));
        ratio = Math.min(2, devicePixelRatio || 1);
        for (const el of [canvas, sharp, clear]) { el.width = W * ratio; el.height = H * ratio; }
        mask.width = Math.ceil(W / 4);
        mask.height = Math.ceil(H / 4);
        // Where the canvas cannot blur (Safari), a smaller copy stretched back up has to do it.
        const shrink = 'filter' in CanvasRenderingContext2D.prototype ? 4 : 10;
        soft.width = Math.ceil(W / shrink);
        soft.height = Math.ceil(H / shrink);
        layout = area.width / Math.max(1, area.height) > 1.15 ? LAYOUTS.wide : LAYOUTS.tall;
        const scale = Math.min(area.width / layout.w, area.height / layout.h);
        fit = { k: scale, x: area.left - box.left + (area.width - layout.w * scale) / 2, y: area.top - box.top + (area.height - layout.h * scale) / 2 };
        pen = null;
        render(0);
      };

      const render = (dt: number) => {
        clock += dt;
        const total = timing(story).end;
        if (!halt.current && !still) t += dt;
        if (t > total) { t = 0; agent = (agent + 1) % AGENTS.length; }

        // Left alone, the glass is wiped once by nobody, to show that it can be.
        if (!still && !halt.current && seen && clock > swipeAt) {
          const k2 = (clock - swipeAt) / 1.1;
          if (k2 >= 1) { swipeAt = clock + 9; finger = null; }
          else {
            const u = ease(k2), box = { x: fit.x, y: fit.y, w: layout.w * fit.k, h: layout.h * fit.k };
            wipe(box.x + box.w * (0.04 + 0.8 * u), box.y + box.h * (0.66 - 0.36 * u + 0.12 * Math.sin(u * Math.PI * 2)));
          }
        }

        // The board itself, sharp: its own light, dots, then what has been drawn.
        s.setTransform(ratio, 0, 0, ratio, 0, 0);
        s.fillStyle = BOARD;
        s.fillRect(0, 0, W, H);
        for (const [x, y, r, a] of [[0.82 + 0.08 * Math.sin(t * 0.5), 1.05, 0.6, 0.45], [0.1, 0.75 + 0.15 * Math.cos(t * 0.4), 0.35, 0.2]]) {
          const glow = s.createRadialGradient(W * x, H * y, 0, W * x, H * y, Math.max(W, H) * r);
          glow.addColorStop(0, `rgb(45 88 204 / ${a})`);
          glow.addColorStop(1, 'rgb(45 88 204 / 0)');
          s.fillStyle = glow;
          s.fillRect(0, 0, W, H);
        }
        s.fillStyle = 'rgb(255 255 255 / 0.1)';
        for (let x = 14; x < W; x += 28) for (let y = 14; y < H; y += 28) s.fillRect(x, y, 1.5, 1.5);
        s.translate(fit.x, fit.y);
        s.scale(fit.k, fit.k);
        s.globalAlpha = 1;
        const to = paint(s, story, layout, t);
        pen = pen && !still ? [pen[0] + (to[0] - pen[0]) * Math.min(1, dt * 7), pen[1] + (to[1] - pen[1]) * Math.min(1, dt * 7)] : to;
        cursor(s, pen, AGENTS[agent][0], marks[agent], Math.max(1, 0.8 / fit.k), layout.w);
        // Wiped clean before the next agent starts.
        const gone = still ? 0 : clamp((t - total + 0.6) / 0.6);
        if (gone) {
          s.setTransform(1, 0, 0, 1, 0, 0);
          s.globalAlpha = gone;
          s.fillStyle = BOARD;
          s.fillRect(0, 0, sharp.width, sharp.height);
          s.globalAlpha = 1;
        }

        // The same, seen through the fog.
        f.clearRect(0, 0, soft.width, soft.height);
        f.filter = 'blur(1.5px)';
        f.drawImage(sharp, 0, 0, soft.width, soft.height);
        f.globalCompositeOperation = 'lighter';
        f.globalAlpha = 0.2;
        f.drawImage(sharp, 0, 0, soft.width, soft.height);
        f.globalCompositeOperation = 'source-over';
        f.globalAlpha = 1;
        f.filter = 'none';
        out.setTransform(1, 0, 0, 1, 0, 0);
        out.drawImage(soft, 0, 0, canvas.width, canvas.height);
        out.fillStyle = 'rgb(140 165 235 / 0.045)';
        out.fillRect(0, 0, canvas.width, canvas.height);
        out.fillStyle = out.createPattern(grain, 'repeat')!;
        out.fillRect(0, 0, canvas.width, canvas.height);

        // Where the glass is clear.
        const r = radius();
        wipes = still ? wipes.slice(-400) : wipes.filter((p) => clock - p.born < LIFE);
        m.clearRect(0, 0, mask.width, mask.height);
        const dab = (x: number, y: number, reach: number, strength: number) => {
          m.globalAlpha = strength;
          m.drawImage(brush, (x - reach) / 4, (y - reach) / 4, reach / 2, reach / 2);
        };
        dab(fit.x + pen[0] * fit.k, fit.y + pen[1] * fit.k, r * 2.1, 1);
        // With motion turned down, one swipe is left open so there is something to see.
        if (still) for (let i = 0; i <= 14; i++) dab(fit.x + layout.w * fit.k * (0.12 + i * 0.045), fit.y + layout.h * fit.k * (0.62 - i * 0.017), r, 0.9);
        for (const p of wipes) dab(p.x, p.y, r, still ? 0.8 : clamp((LIFE - (clock - p.born)) / FOG));
        k.setTransform(1, 0, 0, 1, 0, 0);
        k.globalCompositeOperation = 'copy';
        k.drawImage(sharp, 0, 0);
        k.globalCompositeOperation = 'destination-in';
        k.drawImage(mask, 0, 0, clear.width, clear.height);
        out.drawImage(clear, 0, 0);
      };

      const tick = (now: number) => {
        const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
        last = now;
        if (seen) render(dt);
        frame = requestAnimationFrame(tick);
      };

      /** Wipes from where the finger was to where it is, leaving no gaps. */
      const wipe = (x: number, y: number) => {
        const [ax, ay] = finger ?? [x, y], steps = Math.max(1, Math.ceil(Math.hypot(x - ax, y - ay) / (radius() / 3)));
        for (let i = 1; i <= steps; i++) wipes.push({ x: ax + ((x - ax) * i) / steps, y: ay + ((y - ay) * i) / steps, born: clock });
        if (wipes.length > 500) wipes.splice(0, wipes.length - 500);
        finger = [x, y];
        if (still) render(0);
      };
      const move = (e: PointerEvent) => {
        swipeAt = clock + 9;
        const box = host.getBoundingClientRect();
        wipe(e.clientX - box.left, e.clientY - box.top);
      };
      const lift = () => { finger = null; };
      const keys = (e: KeyboardEvent) => {
        const by: Record<string, Spot> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (e.target !== host || !by[e.key]) return;
        e.preventDefault();
        const [x, y] = finger ?? [W / 2, H / 2];
        wipe(Math.max(0, Math.min(W, x + by[e.key][0] * 50)), Math.max(0, Math.min(H, y + by[e.key][1] * 50)));
      };
      host.addEventListener('pointermove', move);
      host.addEventListener('pointerdown', move);
      host.addEventListener('pointerleave', lift);
      host.addEventListener('pointercancel', lift);
      host.addEventListener('keydown', keys);
      const watch = new ResizeObserver(size);
      watch.observe(host);
      const inView = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
      inView.observe(host);
      void document.fonts.ready.then(() => render(0));
      size();
      if (!still) frame = requestAnimationFrame(tick);

      return () => {
        cancelAnimationFrame(frame);
        watch.disconnect();
        inView.disconnect();
        host.removeEventListener('pointermove', move);
        host.removeEventListener('pointerdown', move);
        host.removeEventListener('pointerleave', lift);
        host.removeEventListener('pointercancel', lift);
        host.removeEventListener('keydown', keys);
      };
    } catch (error) {
      cancelAnimationFrame(frame);
      report('App', 'drawing the coming soon preview', error);
    }
  }, [story, still]);

  return (
    <div className={`g ${className}`} ref={pane} tabIndex={0} role="group"
      aria-label={`A preview behind fogged glass: an agent is asked to ${story.ask}, and draws ${story.boxes.join(', ')}. Arrow keys wipe the glass.`}>
      <canvas ref={view} aria-hidden="true" />
      {children}
      <Pause paused={paused} toggle={() => setPaused(!paused)} moves={!still} />
    </div>
  );
}
