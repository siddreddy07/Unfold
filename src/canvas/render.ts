import { center } from '../shapes/geometry';
import type { El } from '../shapes/types';
import { buildDrawing } from './sketch';
import { covers } from '../shapes/marks';
import { BOLD, DEFAULT_FONT, fontFor, FONTS, labelBox, LINE, measureText, scribble, TEXT_SIZE, underlinePath, underlineWidth } from './text';
import { paint } from './theme';

interface Cached { sketch: boolean; fill: Path2D | null; ink: Path2D | null; guide: Path2D; shift: number }
const cache = new WeakMap<El, Cached>();

function paths(el: El, sketch: boolean): Cached {
  let c = cache.get(el);
  if (!c || c.sketch !== sketch) {
    const d = buildDrawing(el, sketch);
    c = {
      sketch,
      fill: d.fill ? new Path2D(d.fill) : null,
      ink: d.ink ? new Path2D(d.ink) : null,
      guide: new Path2D(d.guide),
      shift: d.fillShift,
    };
    cache.set(el, c);
  }
  return c;
}

export function drawElement(ctx: CanvasRenderingContext2D, el: El, sketch: boolean, alpha = 1, hideText = false) {
  ctx.save();
  ctx.globalAlpha = el.opacity * alpha;
  if (el.angle) {
    const c = center(el);
    ctx.translate(c.x, c.y);
    ctx.rotate(el.angle);
    ctx.translate(-c.x, -c.y);
  }
  if (el.kind !== 'text') {
    const p = paths(el, sketch);
    ctx.save();
    if (el.text && (el.kind === 'arrow' || el.kind === 'line')) {
      // Part the line around its label.
      const l = labelBox(el);
      const gap = new Path2D();
      gap.rect(-1e7, -1e7, 2e7, 2e7);
      gap.rect(l.x, l.y, l.w, l.h);
      ctx.clip(gap, 'evenodd');
    }
    if (p.fill) {
      ctx.save();
      ctx.translate(p.shift, p.shift);
      ctx.fillStyle = paint(el.fill);
      ctx.fill(p.fill);
      ctx.restore();
    }
    if (p.ink) {
      ctx.fillStyle = paint(el.stroke);
      ctx.fill(p.ink, 'nonzero');
    } else {
      ctx.strokeStyle = paint(el.stroke);
      ctx.lineWidth = el.strokeWidth;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.stroke(p.guide);
    }
    ctx.restore();
  }
  if (el.text && !hideText) {
    const size = el.fontSize ?? TEXT_SIZE;
    ctx.fillStyle = paint(el.stroke);
    ctx.font = fontFor(size, el.font);
    ctx.textBaseline = 'middle';
    const lines = el.text.split('\n');
    const inside = el.kind !== 'text';
    ctx.textAlign = 'left';
    ctx.strokeStyle = ctx.fillStyle;
    const nib = size * FONTS[el.font ?? DEFAULT_FONT].nib;
    ctx.lineWidth = nib;
    ctx.lineJoin = 'round';
    const write = (s: string, x: number, y: number, bold = false) => {
      ctx.lineWidth = bold ? nib + size * BOLD : nib;
      if (nib || bold) ctx.strokeText(s, x, y);
      ctx.fillText(s, x, y);
    };
    // Where each line starts in the whole text, so marks can be found on it.
    let from = 0;
    // Words on an arrow sit where its label box is: on a curve, not the middle of its bounds.
    const on = el.kind === 'arrow' || el.kind === 'line' ? labelBox(el) : el;
    const x = inside ? on.x + on.w / 2 : el.x;
    const top = inside ? on.y + on.h / 2 - (lines.length * size * LINE) / 2 : el.y;
    lines.forEach((line, i) => {
      const left = inside ? x - measureText(line, size, el.font).w / 2 : x;
      const y = top + (i + 0.5) * size * LINE;
      const glyphs = scribble(line, size, el.seed + i * 31, el.font);
      const start = from, end = from + line.length;
      from = end + 1;
      const width = (to: number) => measureText(line.slice(0, to), size, el.font).w;
      for (const [a, b] of el.underline ?? []) {
        const x0 = Math.max(a, start) - start, x1 = Math.min(b, end) - start;
        if (x1 <= x0) continue;
        ctx.lineWidth = underlineWidth(size);
        ctx.lineCap = 'round';
        ctx.stroke(new Path2D(underlinePath(left + width(x0), left + width(x1), y + size * 0.48, size, el.seed + i * 31 + x0)));
      }
      // Joined scripts are written whole; they are bold only when all of the line is.
      if (!glyphs) return write(line, left, y, covers(el.bold, start, end));
      let at = start;
      for (const g of glyphs) {
        ctx.save();
        ctx.translate(left + g.x, y + g.y);
        ctx.rotate(g.angle);
        write(g.ch, 0, 0, covers(el.bold, at, at + g.ch.length));
        ctx.restore();
        at += g.ch.length;
      }
    });
  }
  ctx.restore();
}
