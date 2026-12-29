import markerUrl from '@fontsource/gloria-hallelujah/files/gloria-hallelujah-latin-400-normal.woff2?url';
import slantUrl from '@fontsource/nothing-you-could-do/files/nothing-you-could-do-latin-400-normal.woff2?url';
import handUrl from '@fontsource/patrick-hand/files/patrick-hand-latin-400-normal.woff2?url';
import scrawlUrl from '@fontsource/reenie-beanie/files/reenie-beanie-latin-400-normal.woff2?url';
import { center, unionBounds } from '../shapes/geometry';
import type { El, FontId } from '../shapes/types';
import { drawElement } from './render';
import { buildDrawing } from './sketch';
import { BOLD, DEFAULT_FONT, familyFor, FONTS, labelBox, LINE, measureText, scribble, TEXT_SIZE, underlinePath, underlineWidth } from './text';
import { paint } from './theme';

const PAD = 32;

export function renderToCanvas(els: El[], sketch: boolean, paper: string, scale: number, maxWidth?: number): HTMLCanvasElement {
  const b = unionBounds(els) ?? { x: 0, y: 0, w: 640, h: 400 };
  const w = b.w + PAD * 2, h = b.h + PAD * 2;
  // Keep huge boards inside what a canvas can allocate.
  let s = Math.min(scale, 8192 / w, 8192 / h);
  if (maxWidth) s = Math.min(maxWidth / w, 1);
  const canvas = document.createElement('canvas');
  canvas.width = maxWidth ?? Math.max(1, Math.round(w * s));
  canvas.height = maxWidth ? Math.round(maxWidth * 0.625) : Math.max(1, Math.round(h * s));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (maxWidth) {
    s = Math.min(canvas.width / w, canvas.height / h, 1);
    ctx.translate((canvas.width - w * s) / 2, (canvas.height - h * s) / 2);
  }
  ctx.scale(s, s);
  ctx.translate(PAD - b.x, PAD - b.y);
  for (const el of els) drawElement(ctx, el, sketch);
  return canvas;
}

export const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('Could not make the image'))), 'image/png'));

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function svgString(els: El[], sketch: boolean, paper: string, fontData: Partial<Record<FontId, string>> = {}): string {
  const b = unionBounds(els) ?? { x: 0, y: 0, w: 640, h: 400 };
  const vb = [b.x - PAD, b.y - PAD, b.w + PAD * 2, b.h + PAD * 2].map((n) => Math.round(n * 100) / 100);
  const body = els.map((el) => {
    const c = center(el);
    const d = buildDrawing(el, sketch);
    let out = '';
    if (d.fill) out += `<path d="${d.fill}" fill="${paint(el.fill)}" transform="translate(${d.fillShift} ${d.fillShift})"/>`;
    if (d.ink) out += `<path d="${d.ink}" fill="${paint(el.stroke)}"/>`;
    else if (d.guide) out += `<path d="${d.guide}" fill="none" stroke="${paint(el.stroke)}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (el.text) {
      const size = el.fontSize ?? TEXT_SIZE, lines = el.text.split('\n'), inside = el.kind !== 'text';
      const on = el.kind === 'arrow' || el.kind === 'line' ? labelBox(el) : null;
      const x = on ? on.x + on.w / 2 : inside ? c.x : el.x, top = inside ? (on ? on.y + on.h / 2 : c.y) - (lines.length * size * LINE) / 2 : el.y;
      if (el.kind === 'arrow' || el.kind === 'line') {
        const l = labelBox(el);
        out += `<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" fill="${paper}"/>`;
      }
      const n = (v: number) => Math.round(v * 100) / 100;
      let from = 0;
      out += lines.map((line, i) => {
        const start = from, end = from + line.length;
        from = end + 1;
        const left = inside ? x - measureText(line, size, el.font).w / 2 : x, y = top + (i + 0.5) * size * LINE;
        const glyphs = scribble(line, size, el.seed + i * 31, el.font);
        const ink = paint(el.stroke);
        const at = glyphs
          ? `x="${glyphs.map((g) => n(left + g.x)).join(' ')}" y="${glyphs.map((g) => n(y + g.y)).join(' ')}" rotate="${glyphs.map((g) => n((g.angle * 180) / Math.PI)).join(' ')}"`
          : `x="${n(left)}" y="${n(y)}"`;
        const nib = size * FONTS[el.font ?? DEFAULT_FONT].nib;
        const text = (place: string, what: string, edge: number) => `<text ${place} fill="${ink}" stroke="${ink}" stroke-width="${n(edge)}" font-size="${n(size * FONTS[el.font ?? DEFAULT_FONT].scale)}" font-family='${familyFor(el.font)}' dominant-baseline="central" xml:space="preserve">${escape(what)}</text>`;
        let marks = '';
        const width = (to: number) => measureText(line.slice(0, to), size, el.font).w;
        for (const [a, b] of el.underline ?? []) {
          const x0 = Math.max(a, start) - start, x1 = Math.min(b, end) - start;
          if (x1 > x0) marks += `<path d="${underlinePath(left + width(x0), left + width(x1), y + size * 0.48, size, el.seed + i * 31 + x0)}" fill="none" stroke="${ink}" stroke-width="${n(underlineWidth(size))}" stroke-linecap="round" stroke-linejoin="round"/>`;
        }
        // Bold letters are written once more over the line, with the wider edge.
        for (const [a, b] of el.bold ?? []) {
          const x0 = Math.max(a, start) - start, x1 = Math.min(b, end) - start;
          if (x1 <= x0) continue;
          const part = glyphs?.slice(x0, x1);
          const place = part
            ? `x="${part.map((g) => n(left + g.x)).join(' ')}" y="${part.map((g) => n(y + g.y)).join(' ')}" rotate="${part.map((g) => n((g.angle * 180) / Math.PI)).join(' ')}"`
            : `x="${n(left + width(x0))}" y="${n(y)}"`;
          marks += text(place, line.slice(x0, x1), nib + size * BOLD);
        }
        return text(at, line, nib) + marks;
      }).join('');
    }
    const rot = el.angle ? ` transform="rotate(${(el.angle * 180) / Math.PI} ${c.x} ${c.y})"` : '';
    return `<g opacity="${el.opacity}"${rot}>${out}</g>`;
  }).join('\n');
  const faces = Object.entries(fontData).map(([id, data]) => `@font-face{font-family:'${FONTS[id as FontId].family}';src:url(${data}) format('woff2')}`).join('');
  const font = faces ? `<style>${faces}</style>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" width="${vb[2]}" height="${vb[3]}">${font}<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="${paper}"/>\n${body}</svg>`;
}

const FILES: Record<FontId, string> = { hand: handUrl, marker: markerUrl, scrawl: scrawlUrl, slant: slantUrl };

const dataUrl = async (url: string) => {
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.readAsDataURL(blob);
  });
};

export async function svgBlob(els: El[], sketch: boolean, paper: string): Promise<Blob> {
  // Carry only the hands this drawing uses.
  const fonts: Partial<Record<FontId, string>> = {};
  for (const id of new Set(els.filter((e) => e.text).map((e) => e.font ?? DEFAULT_FONT))) fonts[id] = await dataUrl(FILES[id]);
  return new Blob([svgString(els, sketch, paper, fonts)], { type: 'image/svg+xml' });
}

export function download(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
