import { center, fromWorld, rotate, worldPoints } from './geometry';
import { canHoldText, type El, type Point } from './types';

const GAP = 7;

/** Where a ray from the shape's centre toward `to` leaves the shape, pushed out by a small gap. */
export function edgePoint(shape: El, to: Point): Point {
  const c = center(shape);
  const local = rotate(to, c, -shape.angle);
  const dx = local.x - c.x, dy = local.y - c.y;
  const len = Math.hypot(dx, dy);
  if (!len) return c;
  const ux = dx / len, uy = dy / len;
  const rx = shape.w / 2 || 1, ry = shape.h / 2 || 1;
  let r: number;
  if (shape.kind === 'ellipse') r = 1 / Math.hypot(ux / rx, uy / ry);
  else if (shape.kind === 'diamond') r = 1 / (Math.abs(ux) / rx + Math.abs(uy) / ry);
  else r = Math.min(rx / (Math.abs(ux) || 1e-9), ry / (Math.abs(uy) || 1e-9));
  return rotate({ x: c.x + ux * (r + GAP), y: c.y + uy * (r + GAP) }, c, shape.angle);
}

export function contains(shape: El, p: Point): boolean {
  const c = center(shape);
  const q = rotate(p, c, -shape.angle);
  const dx = Math.abs(q.x - c.x) / (shape.w / 2 || 1), dy = Math.abs(q.y - c.y) / (shape.h / 2 || 1);
  if (shape.kind === 'ellipse') return dx * dx + dy * dy <= 1;
  if (shape.kind === 'diamond') return dx + dy <= 1;
  return dx <= 1 && dy <= 1;
}

/** Topmost shape an arrow end could attach to. */
export function bindTarget(els: El[], p: Point, skip?: string): El | undefined {
  for (let i = els.length - 1; i >= 0; i--) {
    const el = els[i];
    if (el.id !== skip && (canHoldText(el) || el.kind === 'text') && contains(el, p)) return el;
  }
}

/** Re-aim every bound arrow and line. Returns the same array when nothing moved. */
export function resolveBindings(els: El[]): El[] {
  const byId = new Map(els.map((e) => [e.id, e]));
  let changed = false;
  const next = els.map((el) => {
    if (!el.start && !el.end) return el;
    const a = el.start ? byId.get(el.start) : undefined;
    const b = el.end ? byId.get(el.end) : undefined;
    const pts = worldPoints(el);
    let p0 = pts[0], p1 = pts[pts.length - 1];
    const aim0 = b ? center(b) : p1, aim1 = a ? center(a) : p0;
    if (a) p0 = edgePoint(a, aim0);
    if (b) p1 = edgePoint(b, aim1);
    const geo = fromWorld([p0, p1]);
    const same =
      (!el.start || a) && (!el.end || b) &&
      Math.abs(geo.x - el.x) < 0.01 && Math.abs(geo.y - el.y) < 0.01 &&
      Math.abs(geo.w - el.w) < 0.01 && Math.abs(geo.h - el.h) < 0.01 &&
      geo.points.every((p, i) => Math.abs(p[0] - el.points![i][0]) < 0.01 && Math.abs(p[1] - el.points![i][1]) < 0.01);
    if (same) return el;
    changed = true;
    return { ...el, ...geo, angle: 0, start: a?.id, end: b?.id };
  });
  return changed ? next : els;
}
