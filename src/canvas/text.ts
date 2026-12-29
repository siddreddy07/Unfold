import type { FontId } from '../shapes/types';
import { rng } from './random';

/**
 * The hands you can write in. `scale` evens out their sizes, `nib` thickens the fine ones to
 * match the drawn lines, and `loose` is how far letters stray: little for neat writing.
 */
export const FONTS: Record<FontId, { name: string; family: string; scale: number; nib: number; loose: number }> = {
  hand: { name: 'Neat', family: 'Patrick Hand', scale: 1, nib: 0.006, loose: 0.35 },
  marker: { name: 'Marker', family: 'Gloria Hallelujah', scale: 0.86, nib: 0, loose: 0.5 },
  scrawl: { name: 'Scrawl', family: 'Reenie Beanie', scale: 1.18, nib: 0.03, loose: 0.9 },
  slant: { name: 'Slanted', family: 'Nothing You Could Do', scale: 0.95, nib: 0.024, loose: 0.9 },
};
export const DEFAULT_FONT: FontId = 'marker';
export const LINE = 1.3;
/** The handwriting fonts come in one weight, so bold is the letter drawn again with a wider edge. */
export const BOLD = 0.05;
export const TEXT_SIZE = 26;
export const familyFor = (font: FontId = DEFAULT_FONT) => `"${FONTS[font].family}", "Segoe Print", cursive`;
export const fontFor = (size: number, font: FontId = DEFAULT_FONT) => `400 ${size * FONTS[font].scale}px ${familyFor(font)}`;

let ctx: CanvasRenderingContext2D | null = null;
export function measureText(text: string, size: number, font: FontId = DEFAULT_FONT): { w: number; h: number } {
  const lines = text.split('\n');
  ctx ??= typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  let w = 0;
  for (const line of lines) {
    if (ctx) { ctx.font = fontFor(size, font); w = Math.max(w, ctx.measureText(line).width); }
    else w = Math.max(w, line.length * size * 0.55);
  }
  return { w: Math.ceil(w), h: Math.ceil(lines.length * size * LINE) };
}

/** Where the words on an arrow or line sit: centred on its middle. */
export function labelBox(el: { x: number; y: number; w: number; h: number; text?: string; fontSize?: number; font?: FontId; points?: [number, number, number][] }) {
  const m = measureText(el.text ?? '', el.fontSize ?? TEXT_SIZE, el.font);
  const w = m.w + 14, h = m.h + 2;
  // On a curved arrow the middle of the line is not the middle of its box.
  const curve = el.points && el.points.length > 2 ? el.points[el.points.length >> 1] : null;
  const x = el.x + (curve ? curve[0] : el.w / 2), y = el.y + (curve ? curve[1] : el.h / 2);
  return { x: x - w / 2, y: y - h / 2, w, h };
}

/**
 * An underline as a hand draws it: two quick passes that wander, lean a little and overshoot the ends.
 * Seeded, so it is the same every time. An SVG path, which the canvas and the export both take.
 */
export function underlinePath(x0: number, x1: number, y: number, size: number, seed: number): string {
  const rand = rng(seed), n = (v: number) => Math.round(v * 100) / 100;
  return [0, 1].map((pass) => {
    const from = x0 - rand() * size * 0.12 + pass * size * 0.08, to = x1 + rand() * size * 0.16 - pass * size * 0.14;
    const steps = Math.max(3, Math.round((to - from) / (size * 0.7))), lean = (rand() - 0.7) * size * 0.1;
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const k = i / steps;
      return [from + (to - from) * k, y + pass * size * 0.075 + lean * k + (rand() - 0.5) * size * 0.11];
    });
    // Curves through the midpoints, so it bends and never zigzags.
    const bends = points.slice(1, -1).map(([px, py], i) => `Q${n(px)} ${n(py)} ${n((px + points[i + 2][0]) / 2)} ${n((py + points[i + 2][1]) / 2)}`).join('');
    const last = points[points.length - 1];
    return `M${n(points[0][0])} ${n(points[0][1])}${bends}L${n(last[0])} ${n(last[1])}`;
  }).join('');
}
export const underlineWidth = (size: number) => Math.max(1, size * 0.052);

export interface Glyph { ch: string; x: number; y: number; angle: number }
// Joined and right-to-left scripts, and emoji, must stay whole; only Latin is loosened.
const LOOSE = /^[\x20-\x7e\u00a0-\u024f\u2018-\u201d]*$/;

/**
 * Place each letter with its own small tilt and drop, so two of the same never match. Seeded, so
 * a word looks the same every time and typing on does not reshuffle it. Null means draw the line whole.
 */
export function scribble(line: string, size: number, seed: number, font: FontId = DEFAULT_FONT): Glyph[] | null {
  if (!LOOSE.test(line)) return null;
  const rand = rng(seed), { loose } = FONTS[font];
  let before = '';
  return [...line].map((ch) => {
    const x = before ? measureText(before, size, font).w : 0;
    before += ch;
    return { ch, x, y: (rand() - 0.5) * size * 0.09 * loose, angle: (rand() - 0.5) * 0.13 * loose };
  });
}
