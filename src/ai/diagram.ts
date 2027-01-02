import { measureText } from '../canvas/text';
import { resolveBindings, route } from '../shapes/binding';
import { fromWorld, unionBounds } from '../shapes/geometry';
import { canHoldText, isLinear, newSeed, uid, type Box, type El, type Point, type Style } from '../shapes/types';
import { formula, formulas } from './chem';
import { DELETE, tidy } from './tidy';

/**
 * The language the model answers in. One thing per line, no coordinates, so replies stay tiny
 * and each line can be drawn the moment it arrives:
 *   a[Box]   b(Oval)   c{Decision}   a>b   a>b>c   b>c yes   -a   -a>b
 */
const NODE = /^([A-Za-z_]\w*)\s*(\[.*\]|\(.*\)|\{.*\})$/;
const EDGE = /^([A-Za-z_]\w*(?:\s*>\s*[A-Za-z_]\w*)+)(?:\s+(.+))?$/;
/** A line written under the drawing: what it means, or why it is built that way. */
const NOTE = /^=\s*(.+)$/;
const KIND = { '[': 'rect', '(': 'ellipse', '{': 'diamond' } as const;
const NOTE_FONT = 20;
/** What a formula is made of: element symbols (and R and X for any group), counts, charges and bonds. JWT is not one. */
const FORMULA = /^(?:A[lrsgutcm]|B[aeihrk]?|C[aroudsnlefm]?|D[ysb]|E[urs]|F[erlm]?|G[aed]|H[efgos]?|I[nr]?|Kr?|L[iauvr]|M[gnotcd]|N[aeibdhop]?|O[sg]?|P[dtbormua]?|R[abehfgnu]?|S[icernbgm]?|T[ahebicmls]|U|V|W|X[e]?|Yb?|Z[nr]|\d|[()[\]^+\-=≡·.*\s₀-₉⁺⁻→])+$/;
/** The most sentences written under a drawing. */
const NOTES = 3;
const FONT = 22, GAP_X = 92, GAP_Y = 44, BAND_GAP = 100;

export interface Known { els: Map<string, El>; text: string }

/** What is already on the board, in the same language, so a follow-up costs few tokens. */
export function describe(els: El[]): Known {
  const map = new Map<string, El>(), ids = new Map<string, string>(), lines: string[] = [];
  for (const e of els.filter((x) => canHoldText(x) && x.text).slice(-60)) {
    const id = `n${map.size + 1}`;
    map.set(id, e);
    ids.set(e.id, id);
    const [open, close] = e.kind === 'ellipse' ? '()' : e.kind === 'diamond' ? '{}' : '[]';
    // A formula goes back the way it came, so a follow-up writes it the same way.
    const words = e.bare ? `${e.text!.split('\n')[0]} | ${e.text!.split('\n').slice(1).join(' ')}` : e.text!;
    lines.push(`${id}${open}${words.replace(/\s+/g, ' ').slice(0, 60)}${close}`);
  }
  for (const e of els) {
    const a = e.start && ids.get(e.start), b = e.end && ids.get(e.end);
    if (a && b) lines.push(`${a}>${b}${e.text ? ` ${e.text}` : ''}`);
  }
  return { els: map, text: lines.join('\n') };
}

type Edge = { a: string; b: string; text?: string };
interface Node { key: string; kind: 'rect' | 'ellipse' | 'diamond'; text: string; w: number; h: number; bare?: boolean }

const readEdge = (line: string) => EDGE.exec(line.replace(/\s*-+>\s*\|([^|]*)\|\s*(\w+)/, '>$2 $1').replace(/-+>/g, '>').replace(/;$/, ''));

/** The words on each shape of the board, for a reply that names a shape by them. */
const wordsOn = (els: Map<string, El>) => new Map([...els].map(([id, e]) => [id, e.text ?? '']));

/** The lines of a finished reply that draw nothing: not understood, or an arrow to a shape that is not there. */
export function ignored(reply: string, known: Iterable<string> | Map<string, El>): string[] {
  const board = known instanceof Map ? wordsOn(known) : new Map([...known].map((id) => [id, '']));
  const lines = tidy(reply, board).filter(Boolean);
  const ids = new Set(board.keys());
  for (const line of lines) { const node = NODE.exec(line); if (node) ids.add(node[1]); }
  return lines.filter((line) => {
    if (NODE.test(line) || DELETE.test(line) || NOTE.test(line)) return false;
    const edge = readEdge(line);
    return !edge || edge[1].split('>').some((id) => !ids.has(id.trim()));
  });
}

/** Turns reply lines into board elements. Safe to call again with more lines: ids and strokes stay put. */
export function diagramBuilder(base: El[], known: Known, style: Style, centre: Point, maxWidth = 1300) {
  const marks = new Map<string, { id: string; seed: number }>();
  const mark = (key: string) => marks.get(key) ?? marks.set(key, { id: uid(), seed: newSeed() }).get(key)!;
  const area = unionBounds(base);

  return (reply: string): El[] => {
    const nodes = new Map<string, Node>(), edges = new Map<string, { a: string; b: string; text?: string }>();
    const renamed = new Map<string, Node>(), dropped = new Set<string>(), cut = new Set<string>();
    const notes: string[] = [];
    let noted = 0;
    const lines = tidy(reply, wordsOn(known.els));
    // Once anything is written as a formula, the words on arrows and below are chemistry too.
    const chemistry = lines.some((l) => NODE.exec(l)?.[2].includes('|')) || [...known.els.values()].some((e) => e.bare);
    const set = (words: string) => (chemistry ? formulas(words) : words);

    for (const line of lines) {
      const node = NODE.exec(line), note = NOTE.exec(line);
      if (note) {
        if (noted++ < NOTES) notes.push(...wrap(set(note[1].slice(0, 200))));
      } else if (node) {
        const [, key, shape] = node;
        const kind = KIND[shape[0] as keyof typeof KIND];
        const words = shape.slice(1, -1).trim().slice(0, 80);
        // `a[C2H5OH | Ethanol]`: a formula over its name, with no box.
        const [top, ...name] = words.split('|').map((s) => s.trim());
        // Ordinary words either side of a | are not a formula, and keep their box.
        const bare = words.includes('|') && FORMULA.test(top);
        const text = bare ? [formula(top), name.join(' ')].filter(Boolean).join('\n') : words.replace(/\s*\|\s*/g, ' ').trim();
        const m = measureText(text, FONT);
        const n: Node = bare
          ? { key, kind: 'rect', text, bare, w: m.w + 28, h: m.h + 16 }
          : kind === 'diamond'
          ? { key, kind, text, w: Math.max(150, m.w * 1.5 + 40), h: Math.max(96, m.h * 2 + 30) }
          : { key, kind, text, w: Math.max(130, m.w + (kind === 'ellipse' ? 70 : 44)), h: Math.max(64, m.h + 30) };
        (known.els.has(key) ? renamed : nodes).set(key, n);
        // Deleted and then declared again is a rename.
        dropped.delete(key);
      } else if (DELETE.test(line)) {
        const [a, b] = line.slice(1).replace(/;$/, '').split(/-*>/).map((s) => s.trim());
        if (b) cut.add(`${a}>${b}`);
        else dropped.add(a);
      } else {
        const edge = readEdge(line);
        if (!edge) continue;
        const chain = edge[1].split('>').map((s) => s.trim());
        for (let i = 1; i < chain.length; i++) edges.set(`${chain[i - 1]}>${chain[i]}`, { a: chain[i - 1], b: chain[i], text: edge[2] && set(edge[2].slice(0, 40)) });
      }
    }

    // Changes to what was already there.
    const oldId = new Map([...known.els].map(([k, e]) => [e.id, k]));
    const gone = new Set([...dropped].map((k) => known.els.get(k)?.id).filter(Boolean));
    let kept = base
      .filter((e) => !gone.has(e.id) && !gone.has(e.start) && !gone.has(e.end) && !cut.has(`${oldId.get(e.start!)}>${oldId.get(e.end!)}`))
      .map((e) => {
        const next = renamed.get(oldId.get(e.id) ?? '');
        if (!next || (next.text === e.text && next.kind === e.kind && !next.bare === !e.bare)) return e;
        const w = Math.max(e.w, next.w);
        // New words carry none of the old marks.
        return { ...e, kind: next.kind, text: next.text, bare: next.bare, ...(next.text !== e.text && { bold: undefined, underline: undefined }), x: e.x - (w - e.w) / 2, w };
      });

    // A line that would loop back or cut through a box becomes a short note beside where it starts.
    let placed = layout(nodes, edges, kept, known, area, centre, maxWidth);
    for (let pass = 0; pass < 2; pass++) {
      const rank = ranks([...nodes.keys()], [...edges.values()]);
      const box = (k: string): Box | undefined => (nodes.has(k) ? { ...placed.get(k)!, w: nodes.get(k)!.w, h: nodes.get(k)!.h } : known.els.get(k));
      let changed = false;
      for (const [key, e] of [...edges]) {
        const a = box(e.a), b = box(e.b), target = nodes.get(e.b) ?? known.els.get(e.b);
        if (!a || !b || !target?.text || !nodes.has(e.a) || e.a === e.b || e.b.startsWith('ref:')) continue;
        const back = nodes.has(e.b) && rank.get(e.b)! <= rank.get(e.a)!;
        const others = [...nodes.keys()].filter((k) => k !== e.a && k !== e.b).map((k) => box(k)!);
        const onlyWayIn = ![...edges.values()].some((x) => x !== e && x.b === e.b && x.a !== e.a);
        if (!back && onlyWayIn) continue;
        if (!back && !crosses(a, b, [...others, ...kept.filter((x) => !isLinear(x) && x !== known.els.get(e.b))])) continue;
        // Drawn as a curve where there is room for one, and as a note only where there is not.
        if (around({ ...a, kind: nodes.get(e.a)!.kind }, { ...b, kind: target.kind }, [...others, ...kept.filter((x) => !isLinear(x) && x !== known.els.get(e.b))]) !== undefined) continue;
        const text = `${back ? 'back to' : 'to'} ${target.text}`, m = measureText(text, FONT), ref = `ref:${key}`;
        nodes.set(ref, { key: ref, kind: 'ellipse', text, w: Math.max(130, m.w + 70), h: 56 });
        edges.delete(key);
        edges.set(`${e.a}>${ref}`, { a: e.a, b: ref, text: e.text });
        changed = true;
      }
      if (!changed) break;
      placed = layout(nodes, edges, kept, known, area, centre, maxWidth);
    }
    const byKey = new Map<string, El>([...known.els].filter(([k]) => !dropped.has(k)).map(([k, e]) => [k, e]));
    const depth = ranks([...nodes.keys()], [...edges.values()]);
    const shapes: El[] = [...nodes.values()].sort((a, b) => depth.get(a.key)! - depth.get(b.key)!).map((n) => {
      const el: El = { ...style, ...mark(n.key), kind: n.kind, angle: 0, text: n.text, fontSize: FONT, w: n.w, h: n.h, ...placed.get(n.key)!, ...(n.bare && { bare: true }) };
      byKey.set(n.key, el);
      return el;
    });
    const arrows: El[] = [];
    for (const [key, edge] of edges) {
      const a = byKey.get(edge.a), b = byKey.get(edge.b);
      if (!a || !b || a === b || (known.els.has(edge.a) && known.els.has(edge.b) && kept.some((e) => e.start === a.id && e.end === b.id))) continue;
      const geo = fromWorld([{ x: a.x + a.w / 2, y: a.y + a.h / 2 }, { x: b.x + b.w / 2, y: b.y + b.h / 2 }]);
      // Curved when it goes back up the flow, would cut through a box, or shares its line with one coming back.
      const reverse = edges.has(`${edge.b}>${edge.a}`) || kept.some((e) => e.start === b.id && e.end === a.id);
      const back = nodes.has(edge.a) && nodes.has(edge.b) && depth.get(edge.b)! <= depth.get(edge.a)!;
      const solid = [...kept.filter((e) => !isLinear(e) && e !== a && e !== b), ...shapes.filter((e) => e !== a && e !== b)];
      // The same bend the other way round is the other side, so a pair never lies on top of itself.
      const twin = reverse ? [...arrows, ...kept].find((e) => e.start === b.id && e.end === a.id)?.bend : undefined;
      const bend = twin || (back || reverse || crosses(a, b, solid) ? around(a, b, solid) ?? (reverse ? 60 : undefined) : undefined);
      arrows.push({ ...style, fill: 'none', ...mark(key), kind: 'arrow', angle: 0, ...geo, start: a.id, end: b.id, text: edge.text, fontSize: 18, ...(bend && { bend }) });
    }
    // The notes sit under the whole of what was just drawn.
    const under = shapes.length ? unionBounds(shapes) : area;
    // No diagram, no writing: a board is not a place for a written answer.
    const text = byKey.size < 2 ? '' : notes.join('\n'), size = measureText(text, NOTE_FONT);
    const note: El[] = !text ? [] : [{ ...style, fill: 'none', ...mark('notes'), kind: 'text', angle: 0, text, fontSize: NOTE_FONT, w: size.w, h: size.h, x: under?.x ?? centre.x - size.w / 2, y: under ? under.y + under.h + 70 : centre.y }];
    return resolveBindings([...kept, ...shapes, ...arrows, ...note]);
  };
}

/** How far an arrow from `a` to `b` must curve to pass no other box. Nothing when none of the curves does. */
function around(a: Box & { kind: El['kind'] }, b: Box & { kind: El['kind'] }, others: Box[]): number | undefined {
  const from = { ...a, angle: 0 } as El, to = { ...b, angle: 0 } as El;
  // Under the row first: to the right of an arrow that points left.
  const under = b.x + b.w / 2 > a.x + a.w / 2 ? -1 : 1;
  const clear = (bend: number) => {
    const pts = route(from, to, bend);
    return pts.slice(1).every((q, i) => Array.from({ length: 8 }, (_, n) => n / 8).every((t) => {
      const x = pts[i].x + (q.x - pts[i].x) * t, y = pts[i].y + (q.y - pts[i].y) * t;
      return !others.some((o) => x > o.x - 6 && x < o.x + o.w + 6 && y > o.y - 6 && y < o.y + o.h + 6);
    }));
  };
  return [60, 100, 150, 210, 280].flatMap((size) => [size * under, -size * under]).find(clear);
}

/** Breaks a long note between words. */
function wrap(text: string, width = 80): string[] {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const last = lines.length - 1;
    if (lines[last] && lines[last].length + word.length >= width) lines.push(word);
    else lines[last] = lines[last] ? `${lines[last]} ${word}` : word;
  }
  return lines;
}

/** Layers: each node comes after whatever points to it. */
export function ranks(keys: string[], edges: { a: string; b: string }[]): Map<string, number> {
  const out = new Map<string, string[]>(keys.map((k) => [k, []]));
  for (const { a, b } of edges) if (out.has(a) && out.has(b)) out.get(a)!.push(b);
  // Arrows that loop back are left out, or a cycle would push its nodes down forever.
  const state = new Map<string, 1 | 2>(), order: string[] = [], back = new Set<string>();
  const visit = (k: string) => {
    state.set(k, 1);
    for (const n of out.get(k)!) {
      if (state.get(n) === 1) back.add(`${k}>${n}`);
      else if (!state.has(n)) visit(n);
    }
    state.set(k, 2);
    order.unshift(k);
  };
  for (const k of keys) if (!state.has(k)) visit(k);
  const rank = new Map(keys.map((k) => [k, 0]));
  for (const k of order) for (const n of out.get(k)!) if (!back.has(`${k}>${n}`)) rank.set(n, Math.max(rank.get(n)!, rank.get(k)! + 1));
  return rank;
}

/** Flows left to right and turns back on itself at the edge, so a long flow stays a readable shape. */
function place(nodes: Node[], edges: Edge[], kept: El[], known: Known, area: Box | null, centre: Point, maxWidth: number) {
  const at = new Map<string, Point>();
  if (!nodes.length) return at;
  const rank = ranks(nodes.map((n) => n.key), edges);
  const layers: Node[][] = [];
  for (const n of nodes) (layers[rank.get(n.key)!] ??= []).push(n);
  // Each box is stacked level with what points to it, so the arrows do not cross on the way.
  const height = new Map<string, number>();
  layers.forEach((list) => {
    const from = (n: Node) => {
      const at = edges.filter((e) => e.b === n.key).flatMap((e) => height.get(e.a) ?? []);
      return at.length ? at.reduce((sum, h) => sum + h, 0) / at.length : 0;
    };
    list.sort((a, b) => from(a) - from(b));
    list.forEach((n, i) => height.set(n.key, i - (list.length - 1) / 2));
  });
  const columns = layers.filter(Boolean).map((list) => {
    const keys = new Set(list.map((n) => n.key));
    // Room for the longest words written on an arrow coming in.
    const label = Math.max(0, ...edges.filter((e) => e.text && keys.has(e.b)).map((e) => measureText(e.text!, 18).w));
    return { list, gap: Math.max(GAP_X, label + 56), w: Math.max(...list.map((n) => n.w)), h: list.reduce((sum, n) => sum + n.h + GAP_Y, -GAP_Y) };
  });

  const bands: (typeof columns)[] = [];
  let used = 0;
  for (const c of columns) {
    const single = c.list.length === 1 && bands.at(-1)?.at(-1)!.list.length === 1;
    if (!bands.length || (used + c.gap + c.w > maxWidth && single)) { bands.push([c]); used = c.w; }
    else { bands[bands.length - 1].push(c); used += c.gap + c.w; }
  }

  // Lay out around (0, 0), then move the whole drawing into place.
  let y = 0, turn = 0;
  bands.forEach((band, i) => {
    const h = Math.max(...band.map((c) => c.h)), dir = i % 2 ? -1 : 1;
    let cx = turn;
    band.forEach((c, j) => {
      if (j) cx += dir * (band[j - 1].w / 2 + c.gap + c.w / 2);
      let top = y + (h - c.h) / 2;
      for (const n of c.list) {
        at.set(n.key, { x: cx - n.w / 2, y: top });
        top += n.h + GAP_Y;
      }
    });
    turn = cx;
    y += h + BAND_GAP;
  });
  const placed = nodes.map((n) => ({ ...at.get(n.key)!, w: n.w, h: n.h }));
  const bx = Math.min(...placed.map((b) => b.x)), wide = Math.max(...placed.map((b) => b.x + b.w)) - bx, tall = y - BAND_GAP;

  // Next to the shape the new part hangs from, else under the existing work.
  let left = centre.x - wide / 2, top = centre.y - tall / 2;
  const link = edges.find((e) => known.els.has(e.a) !== known.els.has(e.b) && (known.els.has(e.a) || known.els.has(e.b)));
  const anchor = link && known.els.get(known.els.has(link.a) ? link.a : link.b);
  if (anchor) {
    left = known.els.has(link!.a) ? anchor.x + anchor.w + GAP_X : anchor.x - wide - GAP_X;
    top = anchor.y + anchor.h / 2 - columns[0].h / 2;
  } else if (area) {
    left = area.x;
    top = area.y + area.h + BAND_GAP;
  }
  const solid = kept.filter((e) => !isLinear(e));
  const clash = () => solid.some((e) => e.x < left + wide && e.x + e.w > left && e.y < top + tall && e.y + e.h > top);
  for (let i = 0; i < 60 && clash(); i++) top += GAP_Y * 2;

  for (const [key, p] of at) at.set(key, { x: left + p.x - bx, y: top + p.y });
  return at;
}

/** Places the flow itself, then tucks each short note into free space beside the step it comes from. */
function layout(nodes: Map<string, Node>, edges: Map<string, Edge>, kept: El[], known: Known, area: Box | null, centre: Point, maxWidth: number) {
  const note = (k: string) => k.startsWith('ref:');
  const main = [...nodes.values()].filter((n) => !note(n.key));
  const at = place(main, [...edges.values()].filter((e) => !note(e.b)), kept, known, area, centre, maxWidth);
  const taken: Box[] = [...main.map((n) => ({ ...at.get(n.key)!, w: n.w, h: n.h })), ...kept.filter((e) => !isLinear(e))];
  const boxOf = (k: string): Box | undefined => (nodes.has(k) ? (at.has(k) ? { ...at.get(k)!, w: nodes.get(k)!.w, h: nodes.get(k)!.h } : undefined) : known.els.get(k));
  const lines = [...edges.values()].filter((e) => !note(e.b)).flatMap((e) => { const a = boxOf(e.a), b = boxOf(e.b); return a && b ? [[a, b]] : []; });
  for (const e of edges.values()) {
    if (!note(e.b)) continue;
    const n = nodes.get(e.b)!, from = nodes.get(e.a)!, s = { ...at.get(e.a)!, w: from.w, h: from.h };
    const mid = s.x + (s.w - n.w) / 2, below = s.y + s.h + 56, above = s.y - n.h - 56;
    const spots = [
      [mid, below], [mid, above], [s.x + s.w + 20, below], [s.x + s.w + 20, above], [s.x - n.w - 20, below], [s.x - n.w - 20, above],
      [s.x + s.w + GAP_X, s.y + (s.h - n.h) / 2],
    ].map(([x, y]) => ({ x, y, w: n.w, h: n.h }));
    const free = (b: Box) => !taken.some((o) => o.x < b.x + b.w + 12 && b.x < o.x + o.w + 12 && o.y < b.y + b.h + 12 && b.y < o.y + o.h + 12)
      && !crosses(s, b, taken.filter((o) => o.x !== s.x || o.y !== s.y))
      && !lines.some(([p, q]) => crosses(p, q, [b]));
    let spot = spots.find(free);
    for (let i = 1; !spot && i < 20; i++) {
      const lower = { x: mid, y: below + i * (n.h + 24), w: n.w, h: n.h };
      if (free(lower)) spot = lower;
    }
    spot ??= spots[0];
    taken.push(spot);
    at.set(n.key, { x: spot.x, y: spot.y });
  }
  return at;
}

/** Does the straight line between two boxes' middles pass through a third box? */
function crosses(a: Box, b: Box, others: Box[]) {
  const x = a.x + a.w / 2, y = a.y + a.h / 2, dx = b.x + b.w / 2 - x, dy = b.y + b.h / 2 - y;
  return others.some((o) => {
    let from = 0, to = 1;
    for (const [start, delta, lo, hi] of [[x, dx, o.x + 6, o.x + o.w - 6], [y, dy, o.y + 6, o.y + o.h - 6]]) {
      if (!delta) { if (start < lo || start > hi) return false; continue; }
      const p = (lo - start) / delta, q = (hi - start) / delta;
      from = Math.max(from, Math.min(p, q));
      to = Math.min(to, Math.max(p, q));
    }
    return from < to;
  });
}

/** The new elements in the order to show them: each box, then the arrows it completes. */
export function order(base: El[], next: El[]): El[] {
  const had = new Set(base.map((e) => e.id)), shown = new Set(had), out: El[] = [];
  const fresh = next.filter((e) => !had.has(e.id));
  const arrows = fresh.filter(isLinear);
  const add = (e: El) => { out.push(e); shown.add(e.id); };
  for (const shape of fresh.filter((e) => !isLinear(e))) {
    add(shape);
    for (const a of arrows) if (!shown.has(a.id) && shown.has(a.start!) && shown.has(a.end!)) add(a);
  }
  for (const a of arrows) if (!shown.has(a.id)) add(a);
  return out;
}
