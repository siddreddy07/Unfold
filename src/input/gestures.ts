// Hand landmarks in, editor actions out. No camera or DOM here, so it is testable.
import type { Editor, HandCursor } from '../editor/editor';

export interface Landmark { x: number; y: number; z?: number }
export type Gesture = HandCursor['mode'];

const d = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));

/** Cosine of the bend at a finger's middle joint: 1 is straight, -1 is folded back. */
function straightness(h: Landmark[], mcp: number): number {
  const a = h[mcp], b = h[mcp + 1], c = h[mcp + 3];
  const u = [b.x - a.x, b.y - a.y, (b.z ?? 0) - (a.z ?? 0)], v = [c.x - b.x, c.y - b.y, (c.z ?? 0) - (b.z ?? 0)];
  return (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1);
}

/**
 * 21 MediaPipe points: 0 wrist, 4 thumb tip, 8/12/16/20 finger tips. Pass 3D world points when
 * there are any: joint angles then hold up when a finger points at the camera. `was` makes the
 * current gesture easier to keep than to enter, so borderline poses do not flicker.
 */
export function classify(hand: Landmark[], was: Gesture = 'none'): Gesture {
  const palm = d(hand[0], hand[9]) || 1e-6;
  const keeps = { draw: [true, false, false, false], hover: [true, true, false, false], palm: [true, true, true, true] } as Partial<Record<Gesture, boolean[]>>;
  const up = [5, 9, 13, 17].map((mcp, i) => straightness(hand, mcp) > (keeps[was]?.[i] ? 0.25 : 0.65));
  const [index, middle, ring, little] = up;
  // A pinch needs the index reaching out, otherwise a fist reads as one.
  if (d(hand[4], hand[8]) < palm * (was === 'pinch' ? 0.5 : 0.3) && d(hand[8], hand[0]) > palm * 1.15) return 'pinch';
  if (index && middle && ring && little) return 'palm';
  if (index && middle && !ring) return 'hover';
  // The little finger is ignored: many people cannot fold it on its own.
  if (index && !middle && !ring) return 'draw';
  if (!index && !middle && !ring && !little) return 'fist';
  return 'none';
}

/** One Euro filter: steady when the hand is still, quick when it moves. */
export class OneEuro {
  private x?: number;
  private dx = 0;
  private t = 0;
  constructor(private minCutoff = 1.2, private beta = 0.012) {}
  next(value: number, t: number): number {
    if (this.x === undefined) { this.x = value; this.t = t; return value; }
    const dt = Math.max(0.001, (t - this.t) / 1000);
    this.t = t;
    const alpha = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    this.dx += alpha(1) * ((value - this.x) / dt - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx)) * (value - this.x);
    return this.x;
  }
}

const ENTER_MS = 100;
const LEAVE_MS = 220;
const FIST_MS = 60;
const PALM_MS = 500;
/** How fast a lifted pinch zooms, for each screen pixel. */
const ZOOM = 0.005;
/** How long the hand may vanish before the stroke is ended. */
const LOST_MS = 300;
const REACH = 0.7;
/** Accidental dabs shorter than this, in screen pixels, are thrown away. */
const MIN_STROKE = 18;

/**
 * The part of the camera picture that covers the whole board. It has the board's own shape,
 * so a circle drawn in the air stays a circle.
 */
export function reachArea(cameraAspect: number, boardAspect: number): { w: number; h: number } {
  let w = REACH, h = (REACH * cameraAspect) / boardAspect;
  if (h > 0.8) { w *= 0.8 / h; h = 0.8; }
  return { w, h };
}

const filter = () => new OneEuro(0.6, 0.004);

/** The pen trails the hand by up to this many screen pixels, so tremble leaves no mark. */
export const LEASH = 9;
/** A resting open hand pans only once it has been held this still, as a share of board width. */
const STILL = 0.025;

export class GestureDriver {
  mode: Gesture = 'none';
  cameraAspect = 4 / 3;
  private tip = { x: 0, y: 0 };
  private rest = { x: 0, y: 0, t: 0 };
  private candidate: Gesture = 'none';
  private candidateSince = 0;
  private since = 0;
  private lostAt: number | null = null;
  private active: 'draw' | 'pinch' | 'zoom' | 'palm' | null = null;
  private fx = filter();
  private fy = filter();
  private last = { x: 0, y: 0 };

  constructor(private editor: Editor) {}

  /** `hand` is in picture coordinates (0 to 1); `world` is the same hand in 3D, used for its pose. */
  frame(hand: Landmark[] | null, t: number, world: Landmark[] | null = null) {
    if (!hand) {
      // Ride out a short dropout instead of chopping the stroke in two.
      this.lostAt ??= t;
      if (t - this.lostAt >= LOST_MS) this.stop();
      return;
    }
    const returned = this.lostAt !== null;
    this.lostAt = null;

    let raw = classify(world ?? hand, this.mode);
    if (raw !== this.candidate) { this.candidate = raw; this.candidateSince = t; }
    if (raw !== this.mode) {
      const holding = this.active === 'draw' || this.active === 'pinch' || this.active === 'zoom';
      const wait = raw === 'fist' ? FIST_MS
        : holding ? LEAVE_MS : ENTER_MS;
      if (t - this.candidateSince >= wait) {
        this.release();
        this.mode = raw;
        this.since = t;
        this.fx = filter(); this.fy = filter();
      }
    }

    const { w, h } = this.editor.size;
    const area = reachArea(this.cameraAspect, w / h);
    const map = (v: number, span: number) => Math.min(1, Math.max(0, (v - (1 - span) / 2) / span));
    const anchor = this.mode === 'palm' ? hand[9]
      : this.mode === 'pinch' ? { x: (hand[4].x + hand[8].x) / 2, y: (hand[4].y + hand[8].y) / 2 }
      : hand[8];
    // Mirrored, so your right is the board's right.
    const x = this.fx.next(map(1 - anchor.x, area.w) * w, t), y = this.fy.next(map(anchor.y, area.h) * h, t);

    // The hand came back somewhere else: do not draw a line across the gap.
    if (returned && Math.hypot(x - this.last.x, y - this.last.y) > w * 0.15) this.release();

    if (Math.hypot(x - this.rest.x, y - this.rest.y) > w * STILL || this.mode !== 'palm') this.rest = { x, y, t };

    // While the pose is changing, hold still: that is when stray tails get drawn.
    const settled = raw === this.mode;

    // Never cut into a drag the mouse has in progress.
    if (this.active || !this.editor.busy) {
      if (this.mode === 'draw' || this.mode === 'pinch') {
        if (!this.active) { if (settled) this.press(x, y); }
        else if (settled && this.active === 'zoom') this.editor.zoomAt(Math.exp((this.last.y - y) * ZOOM), this.tip.x, this.tip.y);
        else if (settled) this.drag(x, y);
      } else if (this.mode === 'palm' && t - this.since >= PALM_MS) {
        if (!this.active) this.active = 'palm';
        else if (settled && this.active === 'palm') this.editor.panBy(this.last.x - x, this.last.y - y);
      }
    }

    this.last = { x, y };
    const down = this.active === 'draw' || this.active === 'pinch' || this.active === 'zoom';
    const at = down ? this.tip : { x, y };
    this.editor.hand = {
      x: at.x, y: at.y, mode: this.mode,
      hold: this.mode === 'palm' ? (t - this.since) / PALM_MS : 0,
    };
    this.editor.emit();
  }

  private press(x: number, y: number) {
    const { editor } = this;
    // A pinch on empty board takes hold of the view: up zooms in, down zooms out.
    if (this.mode === 'pinch' && !editor.hit(editor.toWorld(x, y))) {
      this.active = 'zoom';
      this.tip = { x, y };
      return;
    }
    let tool = editor.tool;
    // A pinch on a shape picks it up; the raised finger draws.
    if (this.mode === 'pinch') tool = 'select';
    else if (tool === 'select' || tool === 'hand') tool = 'free';
    if (tool === 'text') return;
    this.active = tool === 'select' ? 'pinch' : 'draw';
    this.tip = { x, y };
    editor.down({ x, y, tool });
  }

  private drag(x: number, y: number) {
    const dx = x - this.tip.x, dy = y - this.tip.y, gap = Math.hypot(dx, dy);
    if (gap <= LEASH) return;
    const k = (gap - LEASH) / gap;
    this.tip = { x: this.tip.x + dx * k, y: this.tip.y + dy * k };
    this.editor.move(this.tip);
  }

  private release() {
    if (this.active === 'draw') {
      const dab = this.editor.draft;
      if (dab && Math.hypot(dab.w, dab.h) * this.editor.view.zoom < MIN_STROKE) this.editor.cancel();
      else this.editor.up();
    } else if (this.active === 'pinch') this.editor.up();
    this.active = null;
  }

  stop() {
    this.release();
    this.mode = this.candidate = 'none';
    this.lostAt = null;
    this.fx = filter();
    this.fy = filter();
    if (this.editor.hand) { this.editor.hand = null; this.editor.emit(); }
  }
}
