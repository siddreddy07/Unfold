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
export function labelBox(el: { x: number; y: number; w: number; h: number; text?: string; fontSize?: number; font?: FontId }) {
  const m = measureText(el.text ?? '', el.fontSize ?? TEXT_SIZE, el.font);
  const w = m.w + 14, h = m.h + 2;
  return { x: el.x + el.w / 2 - w / 2, y: el.y + el.h / 2 - h / 2, w, h };
}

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
