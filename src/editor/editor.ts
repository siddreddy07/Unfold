// All editing state and every action. React reads it, the renderer draws it,
// and mouse, keyboard and hand gestures drive it through the same methods.
import { DEFAULT_FONT, labelBox, LINE, measureText, TEXT_SIZE } from '../canvas/text';
import { follow, toggle } from '../shapes/marks';
import type { PaperSound } from '../sound/paper';
import { History } from '../history/history';
import { recognize, type Recognized } from '../recognize/recognize';
import { bindTarget, contains, resolveBindings, route } from '../shapes/binding';
import {
  bounds, boxFrom, center, dist, ends, fromWorld, intersects, outline, polylineDistance, resample, rotate, unionBounds, worldPoints,
} from '../shapes/geometry';
import { canHoldText, canLabel, isLinear, newSeed, uid, type Box, type El, type Point, type Style, type Tool } from '../shapes/types';
import type { BoardRecord, View } from '../storage/db';

export type HandleId = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw' | 'rotate' | 'p0' | 'p1' | 'bend';
export interface Input {
  /** screen coordinates relative to the canvas */
  x: number; y: number;
  pressure?: number; pen?: boolean;
  shift?: boolean; /** Ctrl or Command: adds to what is picked, as Shift does. */ add?: boolean; alt?: boolean; pan?: boolean;
  /** overrides the current tool for this drag, used by gestures */
  tool?: Tool;
}
export interface Morph { id: string; from: Point[]; to: Point[]; started: number }
export interface HandCursor { x: number; y: number; mode: 'draw' | 'pinch' | 'hover' | 'palm' | 'fist' | 'none'; hold: number }

type Drag =
  | { type: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { type: 'move'; from: Point; before: El[]; orig: El[]; moved: boolean }
  | { type: 'resize'; handle: HandleId; before: El[]; orig: El[]; box: Box; from: Point }
  | { type: 'rotate'; before: El[]; orig: El; from: number }
  | { type: 'marquee'; from: Point; base: Set<string> }
  | { type: 'create'; from: Point; el: El }
  | { type: 'free'; el: El; pts: { x: number; y: number; p: number }[]; raw: boolean }
  | { type: 'erase'; before: El[] };

export const HANDLE_CURSOR: Record<HandleId, string> = {
  n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize',
  ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize',
  rotate: 'grab', p0: 'crosshair', p1: 'crosshair', bend: 'grab',
};

export class Editor {
  /** set by the app; editing works the same without it */
  sound: PaperSound | null = null;
  // document
  elements: El[] = [];
  view: View = { x: 0, y: 0, zoom: 1, grid: true };
  sketch = true;
  // session
  tool: Tool = 'select';
  style: Style = { stroke: '#e6e6e3', fill: 'none', strokeWidth: 2.5, opacity: 1, font: DEFAULT_FONT };
  recognition = true;
  selection = new Set<string>();
  marquee: Box | null = null;
  bindHint: string | null = null;
  editing: string | null = null;
  morph: Morph | null = null;
  /** set for a few seconds after a stroke snaps to a shape */
  snapped: { id: string; label: string; at: number } | null = null;
  hand: HandCursor | null = null;
  spaceDown = false;
  cursor = 'default';
  size = { w: 1000, h: 700 };
  pointerWorld: Point | null = null;

  private history = new History<El[]>();
  private drag: Drag | null = null;
  private listeners = new Set<() => void>();
  private clipboard: El[] = [];
  private pasteCount = 0;
  private editBefore: El[] | null = null;
  private burst: { key: string; at: number } | null = null;
  /** bumps on any change, for React */
  version = 0;
  /** bumps only when the saved document changes, for autosave */
  docVersion = 0;

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => void this.listeners.delete(fn); };
  emit() { this.version++; this.listeners.forEach((fn) => fn()); }
  private touch() { this.docVersion++; this.emit(); }

  load(board: BoardRecord) {
    this.opened++;
    this.elements = board.elements;
    this.view = { ...board.view };
    this.sketch = board.sketch;
    this.history.clear();
    this.selection = new Set();
    this.drag = null;
    this.morph = this.snapped = null;
    this.editing = this.marquee = this.bindHint = null;
    this.docVersion = 0;
    this.emit();
  }

  get canUndo() { return this.history.canUndo; }
  get canRedo() { return this.history.canRedo; }
  get busy() { return this.drag !== null; }
  get selected() { return this.elements.filter((e) => this.selection.has(e.id)); }

  toWorld(x: number, y: number): Point {
    return { x: x / this.view.zoom + this.view.x, y: y / this.view.zoom + this.view.y };
  }
  toScreen(p: Point): Point {
    return { x: (p.x - this.view.x) * this.view.zoom, y: (p.y - this.view.y) * this.view.zoom };
  }

  // ---------------------------------------------------------------- history

  private commit(next: El[], before = this.elements) {
    this.history.push(before);
    this.elements = resolveBindings(next);
    this.burst = null;
    this.touch();
  }

  undo() { this.step(this.history.undo(this.elements)); }
  redo() { this.step(this.history.redo(this.elements)); }
  /** Held while a spoken diagram is being drawn, so nothing else edits the board under it. */
  locked = false;
  /** Counts boards opened, so late replies never land on a different one. */
  opened = 0;
  /** Show work in progress without adding to undo. */
  preview(els: El[]) {
    this.elements = els;
    this.touch();
  }
  /** Make what is shown one undo step. False if nothing changed. */
  keep(before: El[]) {
    const now = this.elements;
    if (now.length === before.length && now.every((e, i) => e === before[i])) return false;
    this.selection = new Set();
    this.commit(now, before);
    return true;
  }
  private step(els?: El[]) {
    if (this.locked) return;
    if (!els || this.drag) return;
    this.elements = els;
    this.selection = new Set([...this.selection].filter((id) => els.some((e) => e.id === id)));
    this.morph = this.snapped = null;
    this.burst = null;
    this.touch();
  }

  // ---------------------------------------------------------------- actions

  setTool(tool: Tool) {
    this.cancel();
    this.tool = tool;
    if (tool !== 'select') this.selection = new Set();
    this.cursor = tool === 'select' ? 'default' : tool === 'hand' ? 'grab' : tool === 'text' ? 'text' : 'crosshair';
    this.emit();
  }

  /** Apply a style to the selection, and keep it for what you draw next. */
  setStyle(patch: Partial<Style>) {
    this.style = { ...this.style, ...patch };
    const apply = (e: El): El => {
      const next = { ...e, ...patch };
      // A new hand has a new width, so free text needs measuring again.
      if (patch.font && e.kind === 'text') Object.assign(next, measureText(next.text ?? '', next.fontSize ?? TEXT_SIZE, next.font));
      return next;
    };
    if (this.editing) {
      // Still typing: change the words in hand; they are committed with the text.
      this.elements = this.elements.map((e) => (e.id === this.editing ? apply(e) : e));
      this.emit();
    } else if (this.selection.size) {
      // A slider drag sends many values: record one undo step for the whole drag.
      const key = Object.keys(patch).join() + [...this.selection].join();
      const merge = this.burst?.key === key && Date.now() - this.burst.at < 800;
      const next = this.elements.map((e) => (this.selection.has(e.id) ? apply(e) : e));
      if (merge) { this.elements = next; this.touch(); }
      else this.commit(next);
      this.burst = { key, at: Date.now() };
    } else this.emit();
  }

  /** Bold or underline for a stretch of one text; the whole of it when no letters are picked. */
  mark(id: string, kind: 'bold' | 'underline', from = 0, to = from) {
    const next = this.elements.map((e) => {
      if (e.id !== id || !e.text) return e;
      const [a, b] = to > from ? [from, to] : [0, e.text.length];
      return { ...e, [kind]: toggle(e[kind], a, b) };
    });
    if (this.editing) { this.elements = next; this.emit(); }
    else this.commit(next);
  }

  /** Larger or smaller letters for these texts, keeping their sizes in step with each other. */
  private resized(els: El[], factor: number, which: (e: El) => boolean): El[] {
    return els.map((e) => {
      if (!which(e)) return e;
      const fontSize = Math.round(Math.min(400, Math.max(8, (e.fontSize ?? TEXT_SIZE) * factor)));
      return { ...e, fontSize, ...(e.kind === 'text' ? measureText(e.text ?? '', fontSize, e.font) : {}) };
    });
  }

  /** One text's size, from the bar beside it. */
  sizeText(id: string, factor: number) {
    const next = this.resized(this.elements, factor, (e) => e.id === id);
    if (this.editing) { this.elements = next; this.emit(); }
    else this.commit(next);
  }

  /** The hand for every word on the board, and for what is written next. One undo step. */
  setBoardFont(font: Style['font']) {
    if (this.locked || this.editing) return;
    this.style = { ...this.style, font };
    const next = this.elements.map((e) => ({ ...e, font, ...(e.kind === 'text' ? measureText(e.text ?? '', e.fontSize ?? TEXT_SIZE, font) : {}) }));
    if (next.length) this.commit(next);
    else this.emit();
  }

  remove() {
    if (this.locked) return;
    if (!this.selection.size) return;
    this.commit(this.elements.filter((e) => !this.selection.has(e.id)));
    this.selection = new Set();
    this.emit();
  }

  /** Empties this board. One undo brings everything back, so it needs no "are you sure". */
  clearBoard() {
    if (this.locked || !this.elements.length) return;
    this.selection = new Set();
    this.commit([]);
    this.emit();
  }

  /** Put cleared work back, keeping anything drawn since. */
  restore(els: El[]) {
    if (this.locked) return;
    this.commit([...els, ...this.elements]);
  }

  /** Drop every undo step, so what was cleared is gone for good. */
  forget() {
    this.history.clear();
    this.emit();
  }

  selectAll() {
    this.tool = 'select';
    this.cursor = 'default';
    this.selection = new Set(this.elements.map((e) => e.id));
    this.emit();
  }
  deselect() { this.selection = new Set(); this.emit(); }

  copy() {
    if (!this.selection.size) return;
    this.clipboard = this.selected;
    this.pasteCount = 0;
  }
  cut() { this.copy(); this.remove(); }
  paste() { if (this.clipboard.length) this.insertCopies(this.clipboard, 16 * ++this.pasteCount); }
  duplicate() { if (this.selection.size) this.insertCopies(this.selected, 16); }

  private insertCopies(source: El[], offset: number) {
    const ids = new Map(source.map((e) => [e.id, uid()]));
    const copies = source.map((e) => ({
      ...e, id: ids.get(e.id)!, x: e.x + offset, y: e.y + offset, seed: newSeed(),
      // Arrows stay attached only to shapes that were copied with them.
      start: e.start && ids.get(e.start), end: e.end && ids.get(e.end),
    }));
    this.tool = 'select';
    this.selection = new Set(copies.map((c) => c.id));
    this.commit([...this.elements, ...copies]);
  }

  nudge(dx: number, dy: number) {
    if (!this.selection.size) return;
    const key = 'nudge' + [...this.selection].join();
    const merge = this.burst?.key === key && Date.now() - this.burst.at < 600;
    const next = this.moved(this.elements, this.selection, dx, dy);
    if (merge) { this.elements = resolveBindings(next); this.touch(); }
    else this.commit(next);
    this.burst = { key, at: Date.now() };
  }

  private moved(els: El[], ids: Set<string>, dx: number, dy: number): El[] {
    return els.map((e) => {
      if (!ids.has(e.id)) return e;
      // Dragging an arrow away from a shape it points at detaches that end.
      return { ...e, x: e.x + dx, y: e.y + dy, start: e.start && ids.has(e.start) ? e.start : undefined, end: e.end && ids.has(e.end) ? e.end : undefined };
    });
  }

  toggleSketch() { this.sketch = !this.sketch; this.touch(); }
  toggleGrid() { this.view = { ...this.view, grid: !this.view.grid }; this.touch(); }

  // ---------------------------------------------------------------- view

  zoomAt(factor: number, sx = this.size.w / 2, sy = this.size.h / 2) {
    const zoom = Math.min(8, Math.max(0.1, this.view.zoom * factor));
    const p = this.toWorld(sx, sy);
    this.view = { ...this.view, zoom, x: p.x - sx / zoom, y: p.y - sy / zoom };
    this.touch();
  }
  panBy(dx: number, dy: number) {
    this.view = { ...this.view, x: this.view.x + dx / this.view.zoom, y: this.view.y + dy / this.view.zoom };
    this.touch();
  }
  resetZoom() { this.zoomAt(1 / this.view.zoom); }
  /** Points the view somewhere, and gives back the view that now holds. */
  look(to: { x: number; y: number; zoom: number }) {
    this.view = { ...this.view, ...to };
    this.touch();
    return this.view;
  }
  /** `right` and `bottom` leave that many pixels free for a panel. */
  fit(right = 0, bottom = 0, els = this.elements) {
    const b = unionBounds(els);
    if (!b) { this.view = { ...this.view, x: 0, y: 0, zoom: 1 }; return this.touch(); }
    const zoom = Math.min(2, Math.max(0.1, Math.min((this.size.w - right - 168) / (b.w || 1), (this.size.h - 120 - bottom) / (b.h || 1))));
    this.view = { ...this.view, zoom, x: b.x + b.w / 2 - (this.size.w - right) / 2 / zoom, y: b.y + b.h / 2 - (this.size.h - bottom) / 2 / zoom };
    this.touch();
  }

  // ---------------------------------------------------------------- hit testing

  hit(p: Point): El | undefined {
    const tol = 8 / this.view.zoom;
    for (let i = this.elements.length - 1; i >= 0; i--) {
      const el = this.elements[i];
      const b = bounds(el);
      if (!intersects(b, { x: p.x - tol, y: p.y - tol, w: tol * 2, h: tol * 2 })) continue;
      if (el.kind === 'text') return el;
      if (isLinear(el) || el.kind === 'free') {
        if (polylineDistance(p, worldPoints(el)) <= tol + el.strokeWidth / 2) return el;
        if (el.text && isLinear(el)) {
          const l = labelBox(el);
          if (p.x >= l.x && p.x <= l.x + l.w && p.y >= l.y && p.y <= l.y + l.h) return el;
        }
        continue;
      }
      const local = rotate(p, center(el), -el.angle);
      const edge = polylineDistance(local, outline(el.kind as 'rect', el));
      // Filled or labelled shapes are solid; empty ones are picked by their line or selected interior.
      if (edge <= tol + el.strokeWidth / 2) return el;
      if ((el.fill !== 'none' || el.text || this.selection.has(el.id)) && contains(el, p)) return el;
    }
  }

  handles(): { id: HandleId; x: number; y: number }[] {
    const sel = this.selected;
    if (!sel.length || this.editing) return [];
    if (sel.length === 1 && isLinear(sel[0])) {
      const [a, b] = ends(sel[0]);
      // The middle of an arrow can be pulled into a curve. A very short one has no room for it.
      const line = worldPoints(sel[0]), mid = line.length > 2 ? line[line.length >> 1] : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const curving = sel[0].kind === 'arrow' && dist(a, b) * this.view.zoom > 50;
      return [{ id: 'p0', ...this.toScreen(a) }, { id: 'p1', ...this.toScreen(b) }, ...(curving ? [{ id: 'bend' as const, ...this.toScreen(mid) }] : [])];
    }
    const single = sel.length === 1 ? sel[0] : null;
    const box = single ?? unionBounds(sel)!;
    const angle = single?.angle ?? 0;
    const c = center(box);
    const at = (fx: number, fy: number, off = 0) => {
      const s = this.toScreen(rotate({ x: box.x + box.w * fx, y: box.y + box.h * fy }, c, angle));
      return off ? { x: s.x + Math.sin(angle) * off, y: s.y - Math.cos(angle) * off } : s;
    };
    const list: { id: HandleId; x: number; y: number }[] = [
      { id: 'nw', ...at(0, 0) }, { id: 'ne', ...at(1, 0) }, { id: 'se', ...at(1, 1) }, { id: 'sw', ...at(0, 1) },
    ];
    if (single) {
      list.push({ id: 'rotate', ...at(0.5, 0, 26) });
      if (single.kind !== 'text') list.push({ id: 'n', ...at(0.5, 0) }, { id: 'e', ...at(1, 0.5) }, { id: 's', ...at(0.5, 1) }, { id: 'w', ...at(0, 0.5) });
    }
    return list;
  }

  private handleAt(x: number, y: number) {
    return this.handles().find((h) => Math.hypot(h.x - x, h.y - y) <= 8);
  }

  // ---------------------------------------------------------------- pointer

  private make(kind: El['kind'], extra: Partial<El>): El {
    return { id: uid(), kind, x: 0, y: 0, w: 0, h: 0, angle: 0, seed: newSeed(), ...this.style, ...extra };
  }

  down(i: Input) {
    if (this.locked && !i.pan && this.tool !== 'hand' && !this.spaceDown) return;
    if (this.editing) this.finishText();
    this.cancel();
    this.snapped = null;
    const tool = i.tool ?? this.tool;
    const p = this.toWorld(i.x, i.y);

    if (i.pan || this.spaceDown || tool === 'hand') {
      this.drag = { type: 'pan', sx: i.x, sy: i.y, vx: this.view.x, vy: this.view.y };
      this.cursor = 'grabbing';
      return this.emit();
    }

    if (tool === 'select') {
      const h = this.handleAt(i.x, i.y);
      const before = this.elements;
      if (h && h.id === 'rotate') {
        const orig = this.selected[0], c = center(orig);
        this.drag = { type: 'rotate', before, orig, from: Math.atan2(p.y - c.y, p.x - c.x) - orig.angle };
      } else if (h) {
        const sel = this.selected;
        this.drag = { type: 'resize', handle: h.id, before, orig: sel, box: sel.length === 1 ? sel[0] : unionBounds(sel)!, from: p };
      } else {
        const el = this.hit(p);
        if (el) {
          if (i.shift || i.add) {
            const next = new Set(this.selection);
            next.has(el.id) ? next.delete(el.id) : next.add(el.id);
            this.selection = next;
          } else if (!this.selection.has(el.id)) this.selection = new Set([el.id]);
          this.drag = { type: 'move', from: p, before, orig: this.selected, moved: false };
        } else {
          const base = i.shift || i.add ? this.selection : new Set<string>();
          this.selection = new Set(base);
          this.drag = { type: 'marquee', from: p, base };
        }
      }
      return this.emit();
    }

    this.selection = new Set();
    if (tool !== 'text') this.sound?.start(tool === 'eraser' ? 'rubber' : 'pencil', i.x, i.y);
    if (tool === 'eraser') {
      this.drag = { type: 'erase', before: this.elements };
      return this.erase(p);
    }
    if (tool === 'text') return this.startText(p);
    if (tool === 'free') {
      const pt = { x: p.x, y: p.y, p: i.pen ? i.pressure ?? 0.5 : 0.5 };
      this.drag = { type: 'free', pts: [pt], el: this.make('free', fromWorld([pt])), raw: !!i.alt };
    } else {
      const start = tool === 'arrow' || tool === 'line' ? bindTarget(this.elements, p) : undefined;
      const el = this.make(tool, { x: p.x, y: p.y, start: start?.id });
      if (isLinear(el)) el.points = [[0, 0, 0.5], [0, 0, 0.5]];
      this.drag = { type: 'create', from: p, el };
    }
    this.emit();
  }

  /** The element being drawn, shown on top until the pointer lifts. */
  get draft(): El | null {
    const d = this.drag;
    if (d?.type === 'free' || d?.type === 'create') return d.el;
    return null;
  }

  move(i: Input) {
    const p = this.toWorld(i.x, i.y);
    this.pointerWorld = p;
    const d = this.drag;
    if (d && (d.type === 'free' || d.type === 'create' || d.type === 'erase')) this.sound?.move(i.x, i.y);
    if (!d) {
      if (this.tool === 'select' && !this.spaceDown) {
        const h = this.handleAt(i.x, i.y);
        this.cursor = h ? HANDLE_CURSOR[h.id] : this.hit(p) ? 'move' : 'default';
      }
      return this.emit();
    }

    switch (d.type) {
      case 'pan':
        this.view = { ...this.view, x: d.vx - (i.x - d.sx) / this.view.zoom, y: d.vy - (i.y - d.sy) / this.view.zoom };
        return this.touch();
      case 'move': {
        let dx = p.x - d.from.x, dy = p.y - d.from.y;
        if (!d.moved && Math.hypot(dx, dy) * this.view.zoom < 3) return;
        d.moved = true;
        if (i.shift) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
        this.elements = resolveBindings(this.moved(d.before, new Set(d.orig.map((e) => e.id)), dx, dy));
        return this.touch();
      }
      case 'rotate': {
        const c = center(d.orig);
        let a = Math.atan2(p.y - c.y, p.x - c.x) - d.from;
        if (i.shift) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
        a = Math.atan2(Math.sin(a), Math.cos(a));
        this.elements = resolveBindings(d.before.map((e) => (e.id === d.orig.id ? { ...e, angle: a } : e)));
        return this.touch();
      }
      case 'resize': return this.resize(d, p, !!i.shift);
      case 'marquee': {
        this.marquee = boxFrom(d.from, p);
        const inside = this.elements.filter((e) => {
          const b = bounds(e);
          return b.x >= this.marquee!.x && b.y >= this.marquee!.y && b.x + b.w <= this.marquee!.x + this.marquee!.w && b.y + b.h <= this.marquee!.y + this.marquee!.h;
        });
        this.selection = new Set([...d.base, ...inside.map((e) => e.id)]);
        return this.emit();
      }
      case 'create': {
        const el = d.el;
        if (isLinear(el)) {
          let to = p;
          if (i.shift) {
            const a = Math.round(Math.atan2(p.y - d.from.y, p.x - d.from.x) / (Math.PI / 4)) * (Math.PI / 4);
            const len = dist(d.from, p);
            to = { x: d.from.x + Math.cos(a) * len, y: d.from.y + Math.sin(a) * len };
          }
          const end = bindTarget(this.elements, to, el.start);
          this.bindHint = end?.id ?? null;
          d.el = { ...el, ...fromWorld([d.from, to]), end: end?.id };
        } else {
          let dx = p.x - d.from.x, dy = p.y - d.from.y;
          if (i.shift) {
            const s = Math.max(Math.abs(dx), Math.abs(dy));
            dx = s * (Math.sign(dx) || 1); dy = s * (Math.sign(dy) || 1);
          }
          d.el = { ...el, ...boxFrom(d.from, { x: d.from.x + dx, y: d.from.y + dy }) };
        }
        return this.emit();
      }
      case 'free': {
        const last = d.pts[d.pts.length - 1];
        if (dist(last, p) * this.view.zoom < 1.5) return;
        d.pts.push({ x: p.x, y: p.y, p: i.pen ? i.pressure ?? 0.5 : 0.5 });
        d.el = { ...d.el, ...fromWorld(d.pts) };
        return this.emit();
      }
      case 'erase': return this.erase(p);
    }
  }

  private resize(d: Extract<Drag, { type: 'resize' }>, p: Point, keepRatio: boolean) {
    const h = d.handle;
    if (h === 'bend') {
      const el = d.orig[0], [a, b] = ends(el), dx = b.x - a.x, dy = b.y - a.y;
      const out = (dx * (p.y - (a.y + b.y) / 2) - dy * (p.x - (a.x + b.x) / 2)) / (Math.hypot(dx, dy) || 1);
      // Close to straight is straight again.
      const bend = Math.abs(out) < 8 / this.view.zoom ? undefined : Math.max(-2000, Math.min(2000, out));
      const next = { ...el, ...fromWorld(route(a, b, bend)), angle: 0, bend };
      this.elements = resolveBindings(d.before.map((e) => (e.id === el.id ? next : e)));
      return this.touch();
    }
    if (h === 'p0' || h === 'p1') {
      const el = d.orig[0];
      const pts = ends(el);
      const other = h === 'p0' ? el.end : el.start;
      const target = bindTarget(d.before, p, other);
      this.bindHint = target?.id ?? null;
      pts[h === 'p0' ? 0 : 1] = p;
      const next = { ...el, ...fromWorld(route(pts[0], pts[1], el.bend)), angle: 0, [h === 'p0' ? 'start' : 'end']: target?.id };
      this.elements = resolveBindings(d.before.map((e) => (e.id === el.id ? next : e)));
      return this.touch();
    }
    const { box } = d;
    const single = d.orig.length === 1 ? d.orig[0] : null;
    const angle = single?.angle ?? 0;
    const c = center(box);
    const q = rotate(p, c, -angle);
    const east = h.includes('e'), west = h.includes('w'), north = h.includes('n'), south = h.includes('s');
    const ax = west ? box.x + box.w : box.x, ay = north ? box.y + box.h : box.y;
    let sx = east || west ? (q.x - ax) / ((east ? 1 : -1) * (box.w || 1)) : 1;
    let sy = north || south ? (q.y - ay) / ((south ? 1 : -1) * (box.h || 1)) : 1;
    const corner = h.length === 2;
    if (corner && (keepRatio || single?.kind === 'text')) {
      const s = Math.max(Math.abs(sx), Math.abs(sy));
      sx = s * (Math.sign(sx) || 1); sy = s * (Math.sign(sy) || 1);
    }
    const scale = (e: El): El => {
      const nx0 = ax + (e.x - ax) * sx, nx1 = ax + (e.x + e.w - ax) * sx;
      const ny0 = ay + (e.y - ay) * sy, ny1 = ay + (e.y + e.h - ay) * sy;
      const out: El = { ...e, x: Math.min(nx0, nx1), y: Math.min(ny0, ny1), w: Math.abs(nx1 - nx0), h: Math.abs(ny1 - ny0) };
      if (e.points) out.points = e.points.map(([x, y, pr]) => [(sx < 0 ? e.w - x : x) * Math.abs(sx), (sy < 0 ? e.h - y : y) * Math.abs(sy), pr]);
      if (e.kind === 'text') {
        out.fontSize = Math.min(400, Math.max(6, (e.fontSize ?? TEXT_SIZE) * Math.abs(sy)));
        const m = measureText(e.text ?? '', out.fontSize, e.font);
        out.w = m.w; out.h = m.h;
      }
      if (single && e.angle) {
        // Keep the opposite side still on screen while a rotated shape changes size.
        const nc = center(out), world = rotate(nc, c, angle);
        out.x += world.x - nc.x; out.y += world.y - nc.y;
      }
      return out;
    };
    const ids = new Set(d.orig.map((e) => e.id));
    this.elements = resolveBindings(d.before.map((e) => (ids.has(e.id) ? scale(e) : e)));
    this.touch();
  }

  private erase(p: Point) {
    const el = this.hit(p);
    if (el) {
      this.elements = resolveBindings(this.elements.filter((e) => e.id !== el.id));
      this.touch();
    } else this.emit();
  }

  up() {
    this.sound?.stop();
    const d = this.drag;
    this.drag = null;
    this.marquee = null;
    this.bindHint = null;
    if (!d) return;
    this.cursor = this.tool === 'select' ? 'default' : this.tool === 'hand' ? 'grab' : this.tool === 'text' ? 'text' : 'crosshair';

    if (d.type === 'move' && d.moved) this.commit(this.elements, d.before);
    else if ((d.type === 'resize' || d.type === 'rotate' || d.type === 'erase') && this.elements !== d.before) this.commit(this.elements, d.before);
    else if (d.type === 'create') {
      const el = d.el;
      if (Math.max(el.w, el.h) * this.view.zoom < 4) return this.emit();
      // Return to Select so the new shape can be adjusted straight away.
      this.tool = 'select';
      this.cursor = 'default';
      this.selection = new Set([el.id]);
      this.commit([...this.elements, el]);
    } else if (d.type === 'free') this.finishStroke(d);
    else this.emit();
  }

  private finishStroke(d: Extract<Drag, { type: 'free' }>) {
    this.commit([...this.elements, d.el]);
    if (!this.recognition || d.raw) return;
    const stroke = d.pts.map(({ x, y }) => ({ x, y }));
    const found = recognize(stroke, this.elements.filter((e) => e.id !== d.el.id));
    if (found) this.snapTo(d.el, stroke, found);
  }

  /** A second history step, so one undo brings the hand-drawn stroke back. */
  private snapTo(stroke: El, raw: Point[], found: Recognized) {
    const base: El = { ...stroke, points: undefined };
    let el: El, label: string;
    if (found.kind === 'line' || found.kind === 'arrow') {
      el = { ...base, kind: found.kind, ...fromWorld([found.from, found.to]) };
      if (found.kind === 'arrow') { el.start = found.start; el.end = found.end; }
      label = found.kind === 'arrow' ? 'arrow' : 'line';
    } else {
      el = { ...base, kind: found.kind, ...found.box, angle: found.angle, fill: this.style.fill };
      const square = Math.abs(found.box.w - found.box.h) < 0.5;
      label = found.kind === 'rect' ? (square ? 'square' : 'rectangle') : found.kind === 'ellipse' ? (square ? 'circle' : 'oval') : 'diamond';
    }
    this.commit(this.elements.map((e) => (e.id === stroke.id ? el : e)));
    const final = this.elements.find((e) => e.id === el.id)!;
    this.morph = { id: el.id, ...morphPaths(raw, final), started: performance.now() };
    this.snapped = { id: el.id, label, at: Date.now() };
    this.emit();
  }

  cancel() {
    this.sound?.stop();
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.marquee = this.bindHint = null;
    if ('before' in d) { this.elements = d.before; this.touch(); }
    else this.emit();
  }

  // ---------------------------------------------------------------- text

  private startText(p: Point) {
    const size = TEXT_SIZE;
    const el = this.make('text', { x: p.x, y: p.y - (size * LINE) / 2, w: 4, h: size * LINE, text: '', fontSize: size, fill: 'none' });
    this.editBefore = this.elements;
    this.elements = [...this.elements, el];
    this.editing = el.id;
    this.selection = new Set([el.id]);
    this.emit();
  }

  doubleClick(x: number, y: number) {
    const p = this.toWorld(x, y);
    const el = this.hit(p) ?? [...this.elements].reverse().find((e) => canHoldText(e) && contains(e, p));
    this.cancel();
    if (el && (canLabel(el) || el.kind === 'text')) {
      this.editBefore = this.elements;
      this.editing = el.id;
      this.selection = new Set([el.id]);
      this.emit();
    } else if (!el) this.startText(p);
  }

  /** `wrote` is true only when a visible character went down, not on delete or space. */
  typeText(text: string, wrote = false) {
    if (wrote) this.sound?.scribble();
    this.elements = this.elements.map((e) => {
      if (e.id !== this.editing) return e;
      const next = { ...e, text: text.slice(0, 5000) };
      next.bold = follow(e.bold, e.text ?? '', next.text);
      next.underline = follow(e.underline, e.text ?? '', next.text);
      if (e.kind === 'text') Object.assign(next, measureText(next.text, e.fontSize ?? TEXT_SIZE, e.font));
      return next;
    });
    this.emit();
  }

  finishText() {
    if (!this.editing) return;
    const id = this.editing, before = this.editBefore!;
    this.editing = null;
    this.editBefore = null;
    let next = this.elements.map((e) => (e.id === id && !e.text?.trim() ? { ...e, text: undefined } : e));
    next = next.filter((e) => !(e.id === id && e.kind === 'text' && !e.text));
    this.selection = new Set([...this.selection].filter((s) => next.some((e) => e.id === s)));
    if (this.tool === 'text') { this.tool = 'select'; this.cursor = 'default'; }
    const changed = JSON.stringify(next) !== JSON.stringify(before);
    if (changed) this.commit(next, before);
    else { this.elements = before; this.emit(); }
  }
}

/** Matching point lists for the stroke and its shape, so one can flow into the other. */
function morphPaths(raw: Point[], el: El): { from: Point[]; to: Point[] } {
  const n = 80;
  const from = resample(raw, n);
  if (isLinear(el)) return { from, to: resample(worldPoints(el), n) };
  const ring = resample(outline(el.kind as 'rect', el, 72), n).map((p) => rotate(p, center(el), el.angle));
  // Line up starting point and direction with the stroke, so nothing twists on the way.
  let best = ring, score = Infinity;
  for (const dir of [ring, [...ring].reverse()]) {
    for (let k = 0; k < n; k += 2) {
      let s = 0;
      for (let i = 0; i < n; i += 5) s += dist(from[i], dir[(i + k) % n]);
      if (s < score) { score = s; best = Array.from({ length: n }, (_, i) => dir[(i + k) % n]); }
    }
  }
  return { from, to: best };
}
