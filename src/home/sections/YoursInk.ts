/** The pencil work: a stroke goes through the app's own path. `recognize` names it and the app's renderer draws it. */
import { report } from '../../ai/trace';
import { rng } from '../../canvas/random';
import { drawElement } from '../../canvas/render';
import { recognize } from '../../recognize/recognize';
import { resolveBindings } from '../../shapes/binding';
import { center, dist, fromWorld, outline, resample, rotate, worldPoints } from '../../shapes/geometry';
import { isLinear, uid, type Box, type El, type Point } from '../../shapes/types';

/** One stroke: the hand-drawn element, the shape it became, and the path between them. */
export interface Item { raw: El; el: El; from: Point[]; to: Point[]; name: string | null; at: number }

export const STYLE = { stroke: '#e6e6e3', fill: 'none', strokeWidth: 2.6, opacity: 1 } as const;
const POINTS = 80;
export const clamp = (k: number) => Math.max(0, Math.min(1, k));
export const ease = (k: number) => 1 - (1 - k) ** 4;

export const free = (points: Point[], seed: number): El =>
  ({ ...STYLE, id: uid(), kind: 'free', angle: 0, seed, ...fromWorld(points) });

/** Starting point and direction matched to the stroke, so nothing twists on the way (as the app does). */
function target(from: Point[], el: El): Point[] {
  if (isLinear(el)) return resample(worldPoints(el), POINTS);
  const ring = resample(outline(el.kind as 'rect', el, 72), POINTS).map((p) => rotate(p, center(el), el.angle));
  let best = ring, score = Infinity;
  for (const dir of [ring, [...ring].reverse()]) {
    for (let k = 0; k < POINTS; k += 2) {
      let sum = 0;
      for (let i = 0; i < POINTS; i += 5) sum += dist(from[i], dir[(i + k) % POINTS]);
      if (sum < score) { score = sum; best = Array.from({ length: POINTS }, (_, i) => dir[(i + k) % POINTS]); }
    }
  }
  return best;
}

/** What the app would make of this stroke, given the shapes already there. */
export function tidy(points: Point[], shapes: El[], seed: number): Item {
  const raw = free(points, seed), from = resample(points, POINTS);
  let el = raw, name: string | null = null;
  try {
    const found = recognize(points, shapes);
    if (found?.kind === 'line' || found?.kind === 'arrow') {
      const line: El = { ...raw, kind: found.kind, ...fromWorld([found.from, found.to]) };
      if (found.kind === 'arrow') { line.start = found.start; line.end = found.end; }
      el = resolveBindings([...shapes, line]).find((e) => e.id === raw.id)!;
      name = found.kind;
    } else if (found) {
      el = { ...raw, points: undefined, kind: found.kind, ...found.box, angle: found.angle };
      const square = Math.abs(found.box.w - found.box.h) < 0.5;
      name = found.kind === 'rect' ? (square ? 'square' : 'rectangle') : found.kind === 'ellipse' ? (square ? 'circle' : 'oval') : 'diamond';
    }
  } catch (error) {
    report('App', 'tidying a homepage stroke', error);
  }
  return { raw, el, from, to: name ? target(from, el) : from, name, at: 0 };
}

/** A shaky hand going along `path`: a slow drift and a small tremor, the same every time. */
function shaky(path: Point[], amount: number, seed: number): Point[] {
  const rand = rng(seed), a = rand() * 6, b = rand() * 6;
  return resample(path, 64).map((p, i) => {
    const t = (i / 64) * Math.PI * 2;
    return { x: p.x + Math.sin(t * 2 + a) * amount + (rand() - 0.5) * amount * 0.5, y: p.y + Math.cos(t * 3 + b) * amount + (rand() - 0.5) * amount * 0.5 };
  });
}

/** A small flow laid out inside `area`: three shapes and the two lines that become arrows. */
export function script({ x: ox, y: oy, w, h }: Box): Item[] {
  const wide = w > h * 1.05;
  const sw = wide ? Math.min(w * (w < 500 ? 0.25 : 0.23), 180) : Math.min(w * 0.46, 230);
  const sh = wide ? Math.min(h * 0.3, 118) : Math.min(h * 0.15, 118);
  const spots = wide ? [[0.14, 0.5], [0.5, 0.5], [0.86, 0.5]] : [[0.5, 0.14], [0.5, 0.5], [0.5, 0.86]];
  const amount = Math.max(1.4, Math.min(sw, sh) * 0.035);
  const items: Item[] = [], shapes: El[] = [];
  const add = (path: Point[], shake: number, seed: number) => {
    const item = tidy(shaky(path, shake, seed), shapes, seed);
    items.push(item);
    shapes.push(item.el);
  };
  const boxes = spots.map(([x, y]) => ({ x: ox + x * w - sw / 2, y: oy + y * h - sh / 2, w: sw, h: sh }));
  const join = (i: number, j: number, seed: number) => {
    const a = center(boxes[i]), b = center(boxes[j]), k = (sh * 0.32) / dist(a, b);
    add([{ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, { x: b.x - (b.x - a.x) * k, y: b.y - (b.y - a.y) * k }], amount * 0.35, seed);
  };
  add(outline('rect', boxes[0]), amount, 11);
  add(outline('ellipse', boxes[1]), amount * 0.8, 23);
  join(0, 1, 5);
  add(outline('diamond', boxes[2]), amount * 0.7, 41);
  join(1, 2, 8);
  ['Sketch it', 'Saved here', 'Export?'].forEach((text, i) => {
    // Items go box, box, line, box, line.
    const item = items[[0, 1, 3][i]];
    // The words shrink with a narrow board, so they stay inside their shapes.
    item.el = { ...item.el, text, fontSize: Math.min(24, Math.round(sw * 0.16)) };
  });
  return items;
}

/** One item `drawn` of the way along its stroke and `snap` of the way to its clean shape. `run` sends the light round it. */
export function paintItem(ctx: CanvasRenderingContext2D, item: Item, drawn: number, snap: number, run: number) {
  if (drawn <= 0) return;
  if (drawn < 1) {
    const points = item.from.slice(0, Math.max(2, Math.round(drawn * POINTS)));
    return drawElement(ctx, free(points, item.raw.seed), true);
  }
  if (!item.name || snap <= 0) return drawElement(ctx, item.raw, true);
  if (snap >= 1) drawElement(ctx, item.el, true);
  else {
    const e = ease(snap);
    ctx.save();
    ctx.strokeStyle = STYLE.stroke;
    ctx.lineWidth = STYLE.strokeWidth;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    item.from.forEach((p, i) => ctx.lineTo(p.x + (item.to[i].x - p.x) * e, p.y + (item.to[i].y - p.y) * e));
    ctx.stroke();
    ctx.restore();
  }
  if (run > 0 && run < 1) light(ctx, item.to, run);
}

/** A short blue light that travels the new clean outline once, with a fading tail. */
function light(ctx: CanvasRenderingContext2D, path: Point[], run: number) {
  const tail = 26, head = Math.round(run * (path.length - 1 + tail));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = '#5a84f2';
  ctx.shadowBlur = 18;
  for (let i = Math.max(1, head - tail); i <= Math.min(head, path.length - 1); i++) {
    const k = 1 - (head - i) / tail;
    ctx.strokeStyle = `rgb(140 172 255 / ${k})`;
    ctx.lineWidth = 2 + k * 3;
    ctx.beginPath();
    ctx.moveTo(path[i - 1].x, path[i - 1].y);
    ctx.lineTo(path[i].x, path[i].y);
    ctx.stroke();
  }
  ctx.restore();
}
