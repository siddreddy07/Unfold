// Crowded boards only: paint each element once into a small bitmap and reuse it while it is unchanged.
import { bounds } from '../shapes/geometry';
import type { El } from '../shapes/types';
import { drawElement } from './render';

interface Sprite { canvas: HTMLCanvasElement; scale: number; sketch: boolean; gen: number; x: number; y: number }
const cache = new WeakMap<El, Sprite>();
let generation = 0;
/** Call when something outside the element changes how it looks, such as a font arriving. */
export const dropSprites = () => { generation++; };

const MAX_PIXELS = 300_000;

/**
 * Draw from the cache. `budget.until` limits repainting per frame; a slightly soft stale bitmap
 * is used past it. Returns false when a sharper frame is still owed.
 */
export function drawSprite(ctx: CanvasRenderingContext2D, el: El, sketch: boolean, scale: number, budget: { until: number }): boolean {
  let s = cache.get(el);
  const usable = s && s.sketch === sketch && s.gen === generation;
  const exact = usable && Math.abs(s!.scale - scale) < 1e-6;
  if (!usable || (!exact && performance.now() < budget.until)) {
    const b = bounds(el), pad = el.strokeWidth * 2 + 8;
    const w = Math.ceil((b.w + pad * 2) * scale), h = Math.ceil((b.h + pad * 2) * scale);
    if (w * h > MAX_PIXELS) { drawElement(ctx, el, sketch); return true; }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, w);
    canvas.height = Math.max(1, h);
    const g = canvas.getContext('2d')!;
    g.setTransform(scale, 0, 0, scale, (pad - b.x) * scale, (pad - b.y) * scale);
    drawElement(g, el, sketch);
    s = { canvas, scale, sketch, gen: generation, x: b.x - pad, y: b.y - pad };
    cache.set(el, s);
  }
  ctx.drawImage(s!.canvas, s!.x, s!.y, s!.canvas.width / s!.scale, s!.canvas.height / s!.scale);
  return Math.abs(s!.scale - scale) < 1e-6;
}
