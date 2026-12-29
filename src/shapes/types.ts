import type { Range } from './marks';

export type Kind = 'rect' | 'ellipse' | 'diamond' | 'line' | 'arrow' | 'free' | 'text';
export type Tool = 'select' | 'hand' | 'eraser' | Kind;
/** x, y relative to the element origin, plus pen pressure (0.5 for a mouse). */
export type Pt = [number, number, number];
export interface Point { x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number }

export type FontId = 'hand' | 'marker' | 'scrawl' | 'slant';

export interface Style {
  font?: FontId;
  stroke: string;
  /** '#rrggbb' or 'none' */
  fill: string;
  strokeWidth: number;
  opacity: number;
}

/** Elements are immutable: change one by replacing the object. Render caches and undo rely on it. */
export interface El extends Style, Box {
  id: string;
  kind: Kind;
  angle: number;
  seed: number;
  points?: Pt[];
  text?: string;
  fontSize?: number;
  /** Which letters of `text` are bold or underlined. */
  bold?: Range[];
  underline?: Range[];
  start?: string;
  end?: string;
  /** How far the middle of an arrow curves out, to the right of the way it points when positive. */
  bend?: number;
  /** A shape with no outline: only its words are seen, as a chemical formula is written. */
  bare?: boolean;
}

export const isLinear = (el: El) => el.kind === 'line' || el.kind === 'arrow';
export const canHoldText = (el: El) => el.kind === 'rect' || el.kind === 'ellipse' || el.kind === 'diamond';
/** Shapes hold words inside them; arrows and lines carry them on the middle. */
export const canLabel = (el: El) => canHoldText(el) || isLinear(el);
// randomUUID is missing on plain http away from localhost.
export const uid = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
export const newSeed = () => (Math.random() * 2 ** 31) | 0;
