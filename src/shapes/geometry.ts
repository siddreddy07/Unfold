import { labelBox } from '../canvas/text';
import { isLinear, type Box, type El, type Point, type Pt } from './types';

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function rotate(p: Point, c: Point, a: number): Point {
  const cos = Math.cos(a), sin = Math.sin(a), dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

export const center = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

export const boxFrom = (a: Point, b: Point): Box => ({
  x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y),
});

export function boundsOfPoints(pts: Point[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Axis-aligned bounds of an element as drawn, rotation included. */
export function bounds(el: El): Box {
  if (el.text && isLinear(el)) {
    const l = labelBox(el);
    return boundsOfPoints([{ x: el.x, y: el.y }, { x: el.x + el.w, y: el.y + el.h }, l, { x: l.x + l.w, y: l.y + l.h }]);
  }
  if (!el.angle) return { x: el.x, y: el.y, w: el.w, h: el.h };
  const c = center(el);
  return boundsOfPoints(
    [[el.x, el.y], [el.x + el.w, el.y], [el.x + el.w, el.y + el.h], [el.x, el.y + el.h]]
      .map(([x, y]) => rotate({ x, y }, c, el.angle)),
  );
}

export function unionBounds(els: El[]): Box | null {
  if (!els.length) return null;
  return boundsOfPoints(els.flatMap((el) => {
    const b = bounds(el);
    return [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }];
  }));
}

export const intersects = (a: Box, b: Box) =>
  a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;

export function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

export function polylineDistance(p: Point, line: Point[]): number {
  if (line.length === 1) return dist(p, line[0]);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) best = Math.min(best, segmentDistance(p, line[i - 1], line[i]));
  return best;
}

/** Closed outline of a box shape, unrotated, clockwise from the top. */
export function outline(kind: 'rect' | 'ellipse' | 'diamond', b: Box, steps = 64): Point[] {
  const { x, y, w, h } = b;
  if (kind === 'ellipse') {
    return Array.from({ length: steps + 1 }, (_, i) => {
      const a = (i / steps) * Math.PI * 2 - Math.PI / 2;
      return { x: x + w / 2 + (Math.cos(a) * w) / 2, y: y + h / 2 + (Math.sin(a) * h) / 2 };
    });
  }
  const c = kind === 'rect'
    ? [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]
    : [{ x: x + w / 2, y }, { x: x + w, y: y + h / 2 }, { x: x + w / 2, y: y + h }, { x, y: y + h / 2 }];
  return [...c, c[0]];
}

export function pathLength(pts: Point[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
  return total;
}

/** n points evenly spaced along a polyline. */
export function resample(pts: Point[], n: number): Point[] {
  const total = pathLength(pts);
  if (!total) return Array.from({ length: n }, () => ({ ...pts[0] }));
  const step = total / (n - 1);
  const out: Point[] = [{ ...pts[0] }];
  let walked = 0;
  for (let i = 1; i < pts.length && out.length < n; i++) {
    const a = pts[i - 1], b = pts[i], seg = dist(a, b);
    while (seg && out.length < n && walked + seg >= step * out.length) {
      const t = (step * out.length - walked) / seg;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    walked += seg;
  }
  while (out.length < n) out.push({ ...pts[pts.length - 1] });
  return out;
}

/** Where a line or arrow starts and finishes, however it curves between. */
export function ends(el: El): [Point, Point] {
  const pts = worldPoints(el);
  return [pts[0], pts[pts.length - 1]];
}

/** World positions of a linear or freehand element's points. */
export function worldPoints(el: El): Point[] {
  const pts = (el.points ?? []).map(([x, y]) => ({ x: el.x + x, y: el.y + y }));
  if (!el.angle) return pts;
  const c = center(el);
  return pts.map((p) => rotate(p, c, el.angle));
}

/** Build x/y/w/h and relative points from world points. */
export function fromWorld(pts: { x: number; y: number; p?: number }[]): Box & { points: Pt[] } {
  const b = boundsOfPoints(pts);
  return { ...b, points: pts.map((p) => [p.x - b.x, p.y - b.y, p.p ?? 0.5] as Pt) };
}
