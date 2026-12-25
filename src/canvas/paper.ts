// The sheet itself: fibres under the drawing, and "tooth" over it so lines break up like graphite.
import { rng } from './sketch';

import { theme } from './theme';

function tile(paint: (g: CanvasRenderingContext2D, rand: () => number, size: number) => void, seed: number): HTMLCanvasElement {
  const size = 256, c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d')!, rng(seed), size);
  return c;
}

export function makePaper(ctx: CanvasRenderingContext2D) {
  const grain = tile((g, r, n) => {
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = r() > 0.5 ? `rgba(0,0,0,${0.15 + r() * 0.25})` : `rgba(255,255,255,${0.012 + r() * 0.03})`;
      g.fillRect(r() * n, r() * n, 1 + r(), 1 + r());
    }
    g.lineCap = 'round';
    for (let i = 0; i < 180; i++) {
      const x = r() * n, y = r() * n, a = r() * 6.3, len = 3 + r() * 9;
      g.strokeStyle = `rgba(255,255,255,${0.015 + r() * 0.025})`;
      g.lineWidth = 0.6;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + r() * 3, y + Math.sin(a) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
  }, 11);
  const tooth = tile((g, r, n) => {
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = `${theme.paper}${Math.round((0.25 + r() * 0.55) * 255).toString(16).padStart(2, '0')}`;
      g.fillRect(r() * n, r() * n, 1, 1);
    }
  }, 23);
  const over = ctx.createPattern(tooth, 'repeat')!;
  // The grain is a CSS background: the browser composites it, so it costs nothing per frame.
  ctx.canvas instanceof HTMLCanvasElement && Object.assign(ctx.canvas.style, { backgroundColor: theme.paper, backgroundImage: `url(${grain.toDataURL()})` });
  /** Fill the whole device-pixel canvas, offset so the sheet moves with the drawing. */
  const fill = (pattern: CanvasPattern, dx: number, dy: number, w: number, h: number) => {
    pattern.setTransform(new DOMMatrix([1, 0, 0, 1, dx % 256, dy % 256]));
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, w, h);
  };
  return {
    /** Keep the grain moving with the drawing. Offsets are CSS pixels. */
    move: (x: number, y: number) => { (ctx.canvas as HTMLCanvasElement).style.backgroundPosition = `${x % 256}px ${y % 256}px`; },
    over: (dx: number, dy: number, w: number, h: number) => fill(over, dx, dy, w, h),
  };
}
