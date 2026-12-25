import { useEffect, useRef, useState } from 'react';
import type { El, Point } from '../../shapes/types';
import { Pause } from '../common';
import { useClock } from '../useClock';
import { paintItem, script, tidy, type Item } from './YoursInk';
import './yours.css';

/** One example stroke: this long to draw, a breath, then this long to straighten. */
const DRAW = 1, WAIT = 0.25, SNAP = 0.5, RUN = 0.9, STEP = 1.6, LOOP = 12;

/** The whole screen is a sheet: draw anywhere, and it straightens. Until then it shows you. */
export function Yours() {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLElement>(null), ground = useRef<HTMLDivElement>(null);
  const mine = useRef<Item[]>([]), stroke = useRef<Point[] | null>(null), shown = useRef<{ key: string; items: Item[] }>({ key: '', items: [] });
  const seed = useRef(3), seconds = useRef(0), frame = useRef(0);
  const [drawn, setDrawn] = useState(false);

  function paint(now = performance.now()) {
    const node = canvas.current;
    if (!node) return;
    const ctx = node.getContext('2d')!, dpr = Math.min(devicePixelRatio || 1, 2);
    const w = node.clientWidth, h = node.clientHeight;
    if (node.width !== Math.round(w * dpr) || node.height !== Math.round(h * dpr)) { node.width = Math.round(w * dpr); node.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    let moving = false;
    if (mine.current.length || stroke.current) {
      for (const item of mine.current) {
        const t = (now - item.at) / 1000;
        if (t < RUN) moving = true;
        paintItem(ctx, item, 1, t / SNAP, t / RUN);
      }
      if (stroke.current && stroke.current.length > 1) {
        ctx.strokeStyle = '#e6e6e3';
        ctx.lineWidth = 2.6;
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.beginPath();
        for (const p of stroke.current) ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    } else {
      // The example keeps to the open ground under the words.
      const g = ground.current!, key = `${g.offsetLeft} ${g.offsetTop} ${g.offsetWidth} ${g.offsetHeight}`;
      if (shown.current.key !== key) shown.current = { key, items: script({ x: g.offsetLeft, y: g.offsetTop, w: g.offsetWidth, h: g.offsetHeight }) };
      const t = seconds.current % LOOP;
      ctx.globalAlpha = Math.max(0, Math.min(1, (LOOP - t) / 0.6));
      shown.current.items.forEach((item, i) => {
        const s = t - i * STEP;
        paintItem(ctx, item, s / DRAW, (s - DRAW - WAIT) / SNAP, (s - DRAW - WAIT) / RUN);
      });
      ctx.globalAlpha = 1;
    }
    cancelAnimationFrame(frame.current);
    if (moving) frame.current = requestAnimationFrame(paint);
  }

  const clock = useClock((t) => { seconds.current = clock.moves ? t : LOOP - 1; paint(); }, LOOP, box);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const at = (e: React.PointerEvent): Point => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    stroke.current = [at(e)];
    setDrawn(true);
    paint();
  };
  const move = (e: React.PointerEvent) => { if (stroke.current) { stroke.current.push(at(e)); paint(); } };
  const up = () => {
    const points = stroke.current;
    stroke.current = null;
    if (points && points.length > 2) {
      const shapes: El[] = mine.current.map((i) => i.el);
      mine.current.push({ ...tidy(points, shapes, seed.current++), at: performance.now() });
    }
    if (!mine.current.length) setDrawn(false);
    paint();
  };
  const clear = () => { mine.current = []; setDrawn(false); paint(); };

  return (
    <section id="boards" className="h-screen h-yours" ref={box}>
      <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        role="img" aria-label="A drawing surface where rough shapes straighten into clean ones" />
      <h2>Your boards stay in this browser</h2>
      <p>Draw anywhere here. It straightens, even offline.</p>
      <div className="h-ground" ref={ground} />
      <div className="h-under">
        <ul>
          <li>Saved on your computer</li>
          <li>Export any time</li>
          <li>Your AI key gets only words and box labels</li>
        </ul>
        {drawn ? <button type="button" className="h-clear" onClick={clear}>Clear</button> : <Pause {...clock} />}
      </div>
    </section>
  );
}
