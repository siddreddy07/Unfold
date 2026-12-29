// The pencil. Turns elements into SVG path data used by both the canvas and SVG export.
import { dist, outline, pathLength, resample, worldPoints } from '../shapes/geometry';
import { isLinear, type El, type Point } from '../shapes/types';

import { rng } from './random';
export { rng };

const f = (n: number) => Math.round(n * 100) / 100;
const poly = (pts: Point[], close = false) =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`).join('') + (close ? 'Z' : '');

/** A filled ribbon along pts, so the line can change weight. */
function ribbon(pts: Point[], width: (t: number, i: number) => number): string {
  const n = pts.length;
  if (n < 2 || pts.every((p) => dist(p, pts[0]) < 0.5)) {
    const r = width(0.5, 0) / 2, { x, y } = pts[0];
    return `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(r * 2)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-r * 2)} 0Z`;
  }
  const left: Point[] = [], right: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const len = dist(a, b) || 1;
    const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    const w = width(i / (n - 1), i) / 2;
    left.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w });
    right.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w });
  }
  const cap = width(1, n - 1) / 2, cap0 = width(0, 0) / 2;
  right.reverse();
  return poly(left) + `A${f(cap)} ${f(cap)} 0 0 0 ${f(right[0].x)} ${f(right[0].y)}` +
    poly(right).replace('M', 'L') + `A${f(cap0)} ${f(cap0)} 0 0 0 ${f(left[0].x)} ${f(left[0].y)}Z`;
}

/** One hand-drawn pass over a straight or curved run: slow wobble, slight bow, weight that breathes. */
function pass(run: Point[], sw: number, rand: () => number, loose: number): string {
  const len = run.reduce((s, p, i) => (i ? s + dist(run[i - 1], p) : 0), 0);
  const pts = resample(run, Math.max(6, Math.min(90, Math.round(len / 7))));
  const amp = Math.min(2.6, 0.5 + len / 260) * loose;
  const phase = [rand() * 6.3, rand() * 6.3], freq = [1.2 + rand(), 2.6 + rand() * 1.5];
  const bow = (rand() - 0.5) * amp * 2.2;
  const shift = { x: (rand() - 0.5) * amp, y: (rand() - 0.5) * amp };
  const a = pts[0], b = pts[pts.length - 1], chord = dist(a, b) || 1;
  const nx = -(b.y - a.y) / chord, ny = (b.x - a.x) / chord;
  const moved = pts.map((p, i) => {
    const t = i / (pts.length - 1);
    const off = Math.sin(t * Math.PI) * bow;
    return {
      x: p.x + shift.x + nx * off + Math.sin(t * freq[0] * 6.3 + phase[0]) * amp * 0.45,
      y: p.y + shift.y + ny * off + Math.sin(t * freq[1] * 6.3 + phase[1]) * amp * 0.45,
    };
  });
  const wp = rand() * 6.3;
  return ribbon(moved, (t) => sw * (0.92 + 0.2 * Math.sin(t * 5 + wp) - 0.25 * Math.pow(Math.abs(t - 0.5) * 2, 6)));
}

export interface Drawing { fill: string; ink: string; /** centre line, for clean mode and hit tests */ guide: string; fillShift: number }

/** Path data in world coordinates, before the element's rotation. */
export function buildDrawing(el: El, sketch: boolean): Drawing {
  const rand = rng(el.seed);
  const sw = el.strokeWidth;

  if (el.kind === 'text' || el.bare) return { fill: '', ink: '', guide: '', fillShift: 0 };

  if (el.kind === 'free') {
    const pts = (el.points ?? []).map(([x, y, p]) => ({ x: el.x + x, y: el.y + y, p }));
    // Two rounds of neighbour averaging take the shake out without moving corners far.
    let smooth = pts;
    for (let r = 0; r < 2; r++) {
      smooth = smooth.map((p, i) => {
        if (i === 0 || i === smooth.length - 1) return p;
        return { x: (smooth[i - 1].x + 2 * p.x + smooth[i + 1].x) / 4, y: (smooth[i - 1].y + 2 * p.y + smooth[i + 1].y) / 4, p: p.p };
      });
    }
    const ink = smooth.length
      ? ribbon(smooth, (t, i) => {
        const taper = Math.min(1, 0.45 + Math.min(t, 1 - t) * 9);
        const breathe = sketch ? 1 + 0.14 * Math.sin(i * 0.21 + (el.seed % 7)) + 0.07 * Math.sin(i * 0.57) : 1;
        return sw * 1.25 * (0.35 + 1.3 * (smooth[i]?.p ?? 0.5)) * taper * breathe;
      })
      : '';
    return { fill: '', ink, guide: poly(smooth), fillShift: 0 };
  }

  if (isLinear(el)) {
    const line = worldPoints({ ...el, angle: 0 });
    const a = line[line.length - 2], b = line[line.length - 1];
    let ink = sketch ? pass(line, sw, rand, 1) : '';
    let guide = poly(line);
    if (el.kind === 'arrow') {
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const size = Math.min(10 + sw * 3, pathLength(line) * 0.45);
      for (const side of [-1, 1]) {
        const tip = { x: b.x - Math.cos(angle + side * 0.45) * size, y: b.y - Math.sin(angle + side * 0.45) * size };
        if (sketch) ink += pass([tip, b], sw, rand, 0.5);
        guide += poly([tip, b]);
      }
    }
    return { fill: '', ink, guide, fillShift: 0 };
  }

  const shape = outline(el.kind as 'rect' | 'ellipse' | 'diamond', el, 72);
  const guide = poly(shape, true);
  const fill = el.fill === 'none' ? '' : guide;
  if (!sketch) return { fill, ink: '', guide, fillShift: 0 };

  let ink = '';
  if (el.kind === 'ellipse') {
    // Start somewhere new each time and run past the start, as a wrist does.
    const start = Math.floor(rand() * 72);
    const run = Array.from({ length: 80 }, (_, i) => shape[(start + i) % 72]);
    ink += pass(run, sw, rand, 1);
    ink += pass(run.slice(0, 34), sw * 0.55, rand, 1.4);
  } else {
    for (let i = 0; i < shape.length - 1; i++) {
      const a = shape[i], b = shape[i + 1];
      const over = Math.min(5, dist(a, b) * 0.04), len = dist(a, b) || 1;
      const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
      const run = [
        { x: a.x - ux * over * rand(), y: a.y - uy * over * rand() },
        { x: b.x + ux * over * rand(), y: b.y + uy * over * rand() },
      ];
      ink += pass(run, sw, rand, 1);
      if (rand() > 0.55) ink += pass(run, sw * 0.5, rand, 1.5);
    }
  }
  // Fill sits a hair off the line, like a second print pass.
  return { fill, ink, guide, fillShift: 2.5 };
}
