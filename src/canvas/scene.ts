// One requestAnimationFrame loop. It draws only when something changed or a morph is running.
import type { Editor } from '../editor/editor';
import { bounds, center, ends, rotate, unionBounds } from '../shapes/geometry';
import { isLinear, type El, type Point } from '../shapes/types';
import { drawElement } from './render';
import { drawSprite, dropSprites } from './sprites';

import { makePaper } from './paper';
import { paint, theme } from './theme';
/** Selection wears the buttons' gradient. The top is lighter, so a thin line still shows on dark paper. */
const MARK = ['#6a92f5', '#2449b8'], HANDLE = ['#2d58cc', '#14318a'];
const MORPH_MS = 260;
export const RULER = 22;

export function startScene(editor: Editor, canvas: HTMLCanvasElement, top: HTMLCanvasElement, left: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  let sheet = makePaper(ctx), sheetTheme = theme.id;
  let dirty = true, frame = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let tile: HTMLCanvasElement | null = null, pattern: CanvasPattern | null = null;
  const invalidate = () => { dirty = true; };
  const unsubscribe = editor.subscribe(invalidate);

  const fit = (c: HTMLCanvasElement) => {
    const dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      dirty = true;
    }
    return { dpr, w, h };
  };

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const { dpr, w, h } = fit(canvas);
    editor.size = { w, h };
    if (!dirty && !editor.morph) return;
    dirty = false;
    // Read layout before drawing writes any style, to avoid a forced recalculation mid-frame.
    const rulers = top.clientWidth > 0;
    const started = performance.now();
    draw(dpr, w, h, now);
    // Rulers are optional; hidden ones have no size.
    if (rulers) { drawRuler(top, false); drawRuler(left, true); }
    canvas.dataset.frameMs = (performance.now() - started).toFixed(2);
  };

  function draw(dpr: number, w: number, h: number, now: number) {
    const { view } = editor;
    if (sheetTheme !== theme.id) {
      sheet = makePaper(ctx);
      sheetTheme = theme.id;
      tile = null;
      dropSprites();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const ox = -view.x * view.zoom * dpr, oy = -view.y * view.zoom * dpr;
    sheet.move(ox / dpr, oy / dpr);
    if (view.grid) drawGrid(w, h);

    ctx.setTransform(dpr * view.zoom, 0, 0, dpr * view.zoom, -view.x * view.zoom * dpr, -view.y * view.zoom * dpr);
    const visible = { x: view.x - 40, y: view.y - 40, w: w / view.zoom + 80, h: h / view.zoom + 80 };
    let morph = editor.morph;
    const t = morph ? Math.min(1, (now - morph.started) / MORPH_MS) : 1;
    if (morph && (t >= 1 || reduced.matches)) { editor.morph = morph = null; dirty = true; }

    const shown = editor.elements.filter((el) => {
      const b = bounds(el);
      return !(b.x > visible.x + visible.w || b.y > visible.y + visible.h || b.x + b.w < visible.x || b.y + b.h < visible.y);
    });
    const crowded = shown.length > 80;
    const budget = { until: performance.now() + 4 };
    for (const el of shown) {
      if (morph?.id === el.id) drawMorph(el, morph.from, morph.to, t);
      else if (crowded && el.id !== editor.editing) {
        if (!drawSprite(ctx, el, editor.sketch, view.zoom * dpr, budget)) dirty = true;
      } else drawElement(ctx, el, editor.sketch, 1, el.id === editor.editing);
    }
    if (editor.draft) drawElement(ctx, editor.draft, editor.sketch);

    // Graphite texture, left off crowded boards to keep them quick.
    if (editor.sketch && !crowded) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      sheet.over(ox, oy, canvas.width, canvas.height);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSelection();
    drawHand();
  }

  function drawGrid(w: number, h: number) {
    const { view } = editor;
    let step = 24 * view.zoom;
    while (step < 16) step *= 4;
    while (step > 64) step /= 2;
    // One dot tile, repeated by the browser, instead of a call per dot.
    const dpr = devicePixelRatio || 1;
    const size = Math.max(1, Math.round(step * dpr));
    if (tile?.width !== size) {
      tile = document.createElement('canvas');
      tile.width = tile.height = size;
      const g = tile.getContext('2d')!;
      g.fillStyle = theme.dot;
      g.fillRect(0, 0, Math.round(1.5 * dpr), Math.round(1.5 * dpr));
      pattern = ctx.createPattern(tile, 'repeat');
    }
    const k = step / size;
    pattern!.setTransform(new DOMMatrix([k, 0, 0, k, -((view.x * view.zoom) % step) - 0.75, -((view.y * view.zoom) % step) - 0.75]));
    ctx.fillStyle = pattern!;
    ctx.fillRect(0, 0, w, h);
  }

  function drawMorph(el: El, from: Point[], to: Point[], t: number) {
    const e = 1 - Math.pow(1 - t, 4);
    ctx.save();
    ctx.globalAlpha = el.opacity;
    ctx.strokeStyle = paint(el.stroke);
    ctx.lineWidth = el.strokeWidth * 1.15;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    from.forEach((p, i) => {
      const x = p.x + (to[i].x - p.x) * e, y = p.y + (to[i].y - p.y) * e;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  }

  /** A top to bottom gradient over one stretch of the screen. */
  function blend(top: number, bottom: number, [from, to]: string[]) {
    const fill = ctx.createLinearGradient(0, top, 0, Math.max(bottom, top + 1));
    fill.addColorStop(0, from);
    fill.addColorStop(1, to);
    return fill;
  }

  function drawSelection() {
    ctx.lineWidth = 1.75;
    const ring = (el: El, pad: number) => {
      const c = center(el);
      const pts = [[el.x - pad, el.y - pad], [el.x + el.w + pad, el.y - pad], [el.x + el.w + pad, el.y + el.h + pad], [el.x - pad, el.y + el.h + pad]]
        .map(([x, y]) => editor.toScreen(rotate({ x, y }, c, el.angle)));
      ctx.strokeStyle = blend(Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y)), MARK);
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.stroke();
    };
    const target = editor.bindHint && editor.elements.find((e) => e.id === editor.bindHint);
    if (target) { ctx.lineWidth = 2; ring(target, 6 / editor.view.zoom); ctx.lineWidth = 1.75; }

    const sel = editor.selected;
    if (sel.length && !editor.editing) {
      for (const el of sel) {
        if (isLinear(el)) {
          if (sel.length > 1) ring(el, 4 / editor.view.zoom);
          else {
            const [a, b] = ends(el).map((p) => editor.toScreen(p));
            ctx.strokeStyle = blend(Math.min(a.y, b.y), Math.max(a.y, b.y), MARK);
            ctx.setLineDash([3, 4]);
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            ctx.setLineDash([]);
          }
        } else ring(el, 0);
      }
      if (sel.length > 1) {
        const b = unionBounds(sel)!;
        const a = editor.toScreen(b);
        ctx.strokeStyle = blend(a.y, a.y + b.h * editor.view.zoom, MARK);
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(a.x, a.y, b.w * editor.view.zoom, b.h * editor.view.zoom);
        ctx.setLineDash([]);
      }
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = MARK[0];
      for (const h of editor.handles()) {
        ctx.fillStyle = blend(h.y - 5, h.y + 5, HANDLE);
        ctx.beginPath();
        if (h.id === 'rotate' || h.id === 'p0' || h.id === 'p1' || h.id === 'bend') ctx.arc(h.x, h.y, 5, 0, Math.PI * 2);
        else ctx.roundRect(h.x - 4.5, h.y - 4.5, 9, 9, 2.5);
        ctx.fill();
        ctx.stroke();
      }
    }
    if (editor.marquee) {
      const a = editor.toScreen(editor.marquee);
      const w = editor.marquee.w * editor.view.zoom, h = editor.marquee.h * editor.view.zoom;
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = blend(a.y, a.y + h, MARK);
      ctx.fillStyle = blend(a.y, a.y + h, ['rgba(45,88,204,0.2)', 'rgba(20,49,138,0.2)']);
      ctx.fillRect(a.x, a.y, w, h);
      ctx.strokeRect(a.x, a.y, w, h);
    }
  }

  function drawHand() {
    const hand = editor.hand;
    if (!hand) return;
    const { x, y, mode, hold } = hand;
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ededed';
    ctx.fillStyle = mode === 'draw' || mode === 'pinch' ? '#ededed' : 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(x, y, mode === 'draw' ? 6 : mode === 'pinch' ? 8 : 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (mode === 'palm' && hold > 0) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, hold));
      ctx.stroke();
    }
  }

  /** Rulers read in board units and shade the selection, so they are worth their space. */
  function drawRuler(c: HTMLCanvasElement, vertical: boolean) {
    const { dpr, w, h } = fit(c);
    const g = c.getContext('2d')!;
    const { view } = editor;
    const length = vertical ? h : w;
    const origin = vertical ? view.y : view.x;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const sel = editor.draft ? [editor.draft] : editor.selected;
    const b = unionBounds(sel);
    if (b) {
      const a = ((vertical ? b.y : b.x) - origin) * view.zoom;
      const span = (vertical ? b.h : b.w) * view.zoom;
      g.fillStyle = 'rgba(45,88,204,0.35)';
      vertical ? g.fillRect(0, a, w, span) : g.fillRect(a, 0, span, h);
    }
    let major = 100;
    while (major * view.zoom < 64) major *= 2;
    while (major * view.zoom > 160) major /= 2;
    const minor = major / 10;
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.fillStyle = '#8c8c8c';
    g.font = '500 9.5px "Bricolage Grotesque Variable", system-ui, sans-serif';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = Math.floor(origin / minor); i * minor <= origin + length / view.zoom; i++) {
      const s = Math.round((i * minor - origin) * view.zoom) + 0.5;
      const size = i % 10 === 0 ? 10 : i % 5 === 0 ? 7 : 4;
      if (vertical) { g.moveTo(w - size, s); g.lineTo(w, s); }
      else { g.moveTo(s, h - size); g.lineTo(s, h); }
      if (i % 10 === 0) {
        const label = String(Math.round(i * minor));
        if (vertical) { g.save(); g.translate(9, s - 3); g.rotate(-Math.PI / 2); g.fillText(label, 0, 0); g.restore(); }
        else g.fillText(label, s + 3, 10);
      }
    }
    g.stroke();
  }

  tick(performance.now());
  const fontsIn = () => { dropSprites(); invalidate(); };
  document.fonts.addEventListener('loadingdone', fontsIn);
  return { invalidate, stop() { cancelAnimationFrame(frame); unsubscribe(); document.fonts.removeEventListener('loadingdone', fontsIn); } };
}
