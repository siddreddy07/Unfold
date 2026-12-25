/**
 * Works out what "Explain" should talk about. A board can hold several unrelated diagrams, and a
 * selection can be half of one, so nobody should have to select a whole diagram by hand.
 */
import { contains } from '../shapes/binding';
import { unionBounds, worldPoints } from '../shapes/geometry';
import { canHoldText, isLinear, type Box, type El, type Point } from '../shapes/types';

/** How close an arrow end or a loose shape must be to count as belonging. */
const NEAR_END = 30, NEAR_LOOSE = 90;

export interface Choice { title: string; detail: string; ids: string[]; all?: boolean }
export type Plan = { go: string[] } | { ask: Choice[] };

const named = (e: El) => canHoldText(e) && !!e.text;
const gap = (a: Box, b: Box) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
const grown = (e: El, by: number): El => ({ ...e, x: e.x - by, y: e.y - by, w: e.w + by * 2, h: e.h + by * 2 });

/** Arrows with their ends filled in, including ones that only point at a shape without being attached. */
export function linked(els: El[]): El[] {
  const shapes = els.filter(canHoldText);
  const at = (p: Point) => shapes.find((s) => contains(grown(s, NEAR_END), p))?.id;
  return els.map((e) => {
    if (!isLinear(e) || (e.start && e.end)) return e;
    const points = worldPoints(e);
    return { ...e, start: e.start ?? at(points[0]), end: e.end ?? at(points[points.length - 1]) };
  });
}

/** The separate diagrams on the board, each as the ids of its named shapes, in reading order. */
export function parts(els: El[]): string[][] {
  const all = linked(els), shapes = all.filter(canHoldText);
  const parent = new Map(shapes.map((s) => [s.id, s.id]));
  const root = (id: string): string => (parent.get(id) === id ? id : root(parent.get(id)!));
  const join = (a: string, b: string) => parent.set(root(a), root(b));

  for (const e of all) if (isLinear(e) && e.start && e.end && parent.has(e.start) && parent.has(e.end)) join(e.start, e.end);
  // A frame drawn around things says they belong together.
  for (const frame of shapes) {
    const inside = shapes.filter((s) => s !== frame && s.x >= frame.x && s.y >= frame.y && s.x + s.w <= frame.x + frame.w && s.y + s.h <= frame.y + frame.h);
    if (inside.length > 1 || (inside.length && named(frame))) inside.forEach((s) => join(s.id, frame.id));
  }

  const groups = () => {
    const by = new Map<string, El[]>();
    for (const s of shapes) by.set(root(s.id), [...(by.get(root(s.id)) ?? []), s]);
    return [...by.values()];
  };
  // A note or box on its own joins what it sits next to. Two whole diagrams never merge by distance.
  for (const s of shapes.filter(named)) {
    if (groups().find((g) => g.includes(s))!.filter(named).length > 1) continue;
    const near = shapes.filter((o) => o !== s && named(o) && root(o.id) !== root(s.id) && gap(s, o) <= NEAR_LOOSE)
      .sort((a, b) => gap(s, a) - gap(s, b))[0];
    if (near) join(s.id, near.id);
  }

  return groups()
    .map((g) => g.filter(named))
    .filter((g) => g.length)
    .map((g) => ({ g, box: unionBounds(g)! }))
    .sort((a, b) => (a.box.y + a.box.h <= b.box.y ? -1 : b.box.y + b.box.h <= a.box.y ? 1 : a.box.x - b.box.x))
    .map(({ g }) => g.map((s) => s.id));
}

const steps = (n: number) => `${n} ${n === 1 ? 'box' : 'boxes'}`;

/** A diagram named by where it starts and ends. */
function title(els: El[], ids: string[]): string {
  const inside = new Set(ids), arrows = linked(els).filter((e) => isLinear(e) && inside.has(e.start!) && inside.has(e.end!));
  const shapes = ids.map((id) => els.find((e) => e.id === id)!);
  const first = shapes.find((s) => !arrows.some((a) => a.end === s.id) && arrows.some((a) => a.start === s.id)) ?? shapes[0];
  const last = [...shapes].reverse().find((s) => s !== first && !arrows.some((a) => a.start === s.id));
  return [first, last].flatMap((s) => (s?.text ? [s.text.replace(/\s+/g, ' ')] : [])).join(' → ');
}

/** What to explain, or what to ask first. Null when there is nothing with words on it. */
export function plan(els: El[], selection: ReadonlySet<string>): Plan | null {
  const groups = parts(els);
  if (!groups.length) return null;
  const known = new Set(groups.flat());
  // Selecting an arrow means the two things it joins.
  const picked = [...new Set(linked(els).filter((e) => selection.has(e.id)).flatMap((e) => (isLinear(e) ? [e.start, e.end] : [e.id])))]
    .filter((id): id is string => !!id && known.has(id));
  const whole = (ids: string[], name = title(els, ids)): Choice => ({ title: name, detail: steps(ids.length), ids });

  if (!picked.length) {
    if (groups.length === 1) return { go: groups[0] };
    return { ask: [...groups.map((g) => whole(g)), { title: 'All of them, one by one', detail: `${groups.length} diagrams`, ids: groups.flat(), all: true }] };
  }
  const touched = groups.filter((g) => g.some((id) => picked.includes(id))), full = touched.flat();
  if (full.every((id) => picked.includes(id))) return { go: full };
  return {
    ask: [
      { ...whole(full, touched.length > 1 ? `All ${touched.length} diagrams you touched` : `Whole diagram: ${title(els, full)}`) },
      { title: picked.length === 1 ? `Just “${els.find((e) => e.id === picked[0])!.text}”` : 'Just what you selected', detail: steps(picked.length), ids: picked },
    ],
  };
}

/** The named shapes asked for and the arrows between them. */
export function only(els: El[], ids: string[]): El[] {
  const wanted = new Set(ids);
  return linked(els).filter((e) => (isLinear(e) ? wanted.has(e.start!) && wanted.has(e.end!) : wanted.has(e.id)));
}
