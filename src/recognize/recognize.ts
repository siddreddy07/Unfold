import { bindTarget } from '../shapes/binding';
import { boundsOfPoints, center, dist, outline, pathLength, polylineDistance, resample, rotate } from '../shapes/geometry';
import type { Box, El, Point } from '../shapes/types';

export type Recognized =
  | { kind: 'rect' | 'ellipse' | 'diamond'; box: Box; angle: number }
  | { kind: 'line'; from: Point; to: Point }
  | { kind: 'arrow'; from: Point; to: Point; start: string; end: string };

const DEG = Math.PI / 180;

/** Turn one freehand stroke into a shape, or null to keep it as drawn. Pure. */
export function recognize(stroke: Point[], shapes: El[] = []): Recognized | null {
  if (stroke.length < 4) return null;
  const size = boundsOfPoints(stroke);
  const diag = Math.hypot(size.w, size.h);
  if (diag < 24) return null;
  // Measure along a coarse resample, so hand shake does not count as distance travelled.
  const length = pathLength(resample(stroke, 24));
  const pts = resample(stroke, 72);
  const first = pts[0], last = pts[pts.length - 1];
  const chord = dist(first, last);

  if (chord / length > 0.9) {
    const sag = Math.max(...pts.map((p) => polylineDistance(p, [first, last])));
    if (sag < chord * 0.06) {
      const a = bindTarget(shapes, first), b = bindTarget(shapes, last);
      if (a && b && a.id !== b.id) return { kind: 'arrow', from: first, to: last, start: a.id, end: b.id };
      return { kind: 'line', from: first, to: snapAngle(first, last) };
    }
    return null;
  }

  // Closed: the ends meet, allowing a little gap or overshoot.
  const tail = pts.slice(-12);
  const gap = Math.min(...tail.map((p) => dist(p, first)));
  if (gap > diag * 0.22 || length < diag * 1.8) return null;

  let best: { kind: 'rect' | 'ellipse' | 'diamond'; box: Box; angle: number; score: number } | null = null;
  const mid = center(size);
  for (let deg = -42; deg <= 42; deg += 3) {
    const angle = deg * DEG;
    const local = pts.map((p) => rotate(p, mid, -angle));
    const box = boundsOfPoints(local);
    const scale = Math.min(box.w, box.h);
    if (scale < 12) continue;
    for (const kind of ['rect', 'ellipse', 'diamond'] as const) {
      // A tilted diamond and a tilted square are the same drawing, so diamonds stay near upright.
      if (kind === 'diamond' && Math.abs(deg) > 12) continue;
      const shape = outline(kind, box);
      const near = local.reduce((s, p) => s + polylineDistance(p, shape), 0) / local.length;
      // The reverse check rejects strokes that only trace part of the shape.
      const cover = resample(shape, 48).reduce((s, p) => s + polylineDistance(p, local), 0) / 48;
      // Prefer upright unless tilting clearly helps.
      const score = (near + cover) / 2 / scale + Math.abs(deg) * 0.00018;
      if (!best || score < best.score) {
        const c = rotate(center(box), mid, angle);
        best = { kind, box: { x: c.x - box.w / 2, y: c.y - box.h / 2, w: box.w, h: box.h }, angle, score };
      }
    }
  }
  if (!best || best.score > 0.07) return null;

  let { box, angle } = best;
  if (Math.abs(angle) < 7 * DEG) angle = 0;
  const ratio = box.w / box.h;
  if (ratio > 0.86 && ratio < 1.16) {
    const side = (box.w + box.h) / 2, c = center(box);
    box = { x: c.x - side / 2, y: c.y - side / 2, w: side, h: side };
    if (best.kind === 'ellipse') angle = 0;
  }
  return { kind: best.kind, box, angle };
}

/** Snap a line to the nearest 45° when it is already within 4° of it. */
function snapAngle(a: Point, b: Point): Point {
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const snapped = Math.round(angle / (45 * DEG)) * 45 * DEG;
  if (Math.abs(angle - snapped) > 4 * DEG) return b;
  const len = dist(a, b);
  return { x: a.x + Math.cos(snapped) * len, y: a.y + Math.sin(snapped) * len };
}
