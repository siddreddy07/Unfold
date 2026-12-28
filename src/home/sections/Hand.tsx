import { useRef, useState } from 'react';
import { fontFor } from '../../canvas/text';
import { Pause, useFonts } from '../common';
import { useClock } from '../useClock';
import { handLayers, POSES, type Pose } from '../flatHand';
import './hand.css';

type P = [number, number];
const STEPS = [
  { name: 'Raise a finger', does: 'to draw', at: 0 },
  { name: 'Pinch empty space', does: 'and lift to zoom', at: 5.4 },
  { name: 'Open your palm', does: 'to move the board', at: 9.2 },
];
const LOOP = 13;

const clamp = (k: number) => Math.max(0, Math.min(1, k));
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const seg = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** A point `k` of the way round the box, starting top left, in box units. */
function round(k: number, w: number, h: number): P {
  let d = k * 2 * (w + h);
  if (d <= w) return [d, 0];
  d -= w;
  if (d <= h) return [w, d];
  d -= h;
  return d <= w ? [w - d, h] : [0, h - (d - w)];
}

function drawHand(ctx: CanvasRenderingContext2D, pose: Pose) {
  for (const layer of handLayers(pose)) {
    const path = new Path2D(layer.d);
    if (layer.fill) { ctx.fillStyle = layer.fill; if (layer.stroke === 'none') ctx.fill(path); }
    if (layer.stroke === 'none') continue;
    ctx.strokeStyle = layer.stroke;
    ctx.lineWidth = layer.width;
    ctx.stroke(path);
    if (layer.fill) ctx.fill(path);
  }
}

function paint(canvas: HTMLCanvasElement, t: number) {
  const ctx = canvas.getContext('2d')!, dpr = Math.min(devicePixelRatio || 1, 2);
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  // A narrow canvas gives the drawing more of its width, so it can still be read.
  const w = Math.min(W * (W < 600 ? 0.42 : 0.4), 340), h = w * 0.52;
  // The hand is a pointer beside the drawing, so it stays well under the box's width.
  const size = Math.max(84, Math.min(H * 0.34, W * 0.2, 140));
  // The box sits in the middle, with room under it for the hand.
  const x0 = (W - w) / 2, y0 = Math.max(h * 0.36, (H - h - size) / 2);
  const zoom = seg(t, 6.2, 8.4), big = 1 + zoom * 0.3;
  const spot: P = [x0 + w * (W < 600 ? 1.2 : 1.34), y0 + h * 1.1];
  // The board never slides off the canvas: it goes no further than the room left of the zoomed box.
  const pan = -seg(t, 10.2, 12.2) * Math.max(0, Math.min(w * 0.3, spot[0] - (spot[0] - x0) * 1.3 - 8));
  const bx = x0 + pan;
  const drawn = seg(t, 0.6, 4.2), tidy = seg(t, 4.4, 5);
  ctx.globalAlpha = clamp((LOOP - t) / 0.5);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ececea';
  ctx.lineWidth = 3;
  // As in the app, the board zooms about the spot that was pinched.
  ctx.save();
  ctx.translate(spot[0] + pan, spot[1]);
  ctx.scale(big, big);
  ctx.translate(-spot[0] - pan, -spot[1]);
  ctx.beginPath();
  for (let i = 0; i <= Math.round(drawn * 120); i++) {
    const k = i / 120, [px, py] = round(k, w, h), shake = (1 - tidy) * 7;
    ctx.lineTo(bx + px + Math.sin(k * 41) * shake, y0 + py + Math.cos(k * 29) * shake);
  }
  if (drawn > 0) ctx.stroke();
  if (tidy > 0) {
    ctx.save();
    ctx.globalAlpha *= tidy;
    ctx.fillStyle = '#ececea';
    ctx.font = fontFor(Math.max(18, w * 0.1));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('My idea', bx + w / 2, y0 + h / 2);
    ctx.restore();
  }
  ctx.restore();

  // The pose blends from one gesture to the next, and the hand travels between them.
  const toPinch = seg(t, 5, 5.8), toPalm = seg(t, 8.8, 9.8);
  const pose: Pose = POSES.point.map((p, i): P => [mix(mix(p[0], POSES.pinch[i][0], toPinch), POSES.palm[i][0], toPalm), mix(mix(p[1], POSES.pinch[i][1], toPinch), POSES.palm[i][1], toPalm)]);
  const tip = (): P => { const [px, py] = round(drawn, w, h); return [x0 + px, y0 + py]; };
  let [ax, ay] = tip();
  // The pinch happens on empty board, beside the drawing, and lifts to zoom in.
  ax = mix(ax, spot[0], toPinch);
  ay = mix(ay, spot[1] - h * 0.7 * zoom, toPinch);
  // The open hand goes under the middle of the board and takes it along.
  ax = mix(ax, x0 + w / 2 + pan, toPalm);
  ay = mix(ay, y0 + h + size * 0.55, toPalm);
  const lead = toPalm > 0.5 ? pose[9] : pose[8];

  ctx.save();
  ctx.translate(ax - (lead[0] * size) / 100, ay - (lead[1] * size) / 100);
  ctx.scale(size / 100, size / 100);
  drawHand(ctx, pose);
  ctx.restore();
  ctx.globalAlpha = 1;
}

export function Hand() {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLElement>(null), from = useRef(0), seconds = useRef(0);
  const [step, setStep] = useState(0);
  useFonts();
  const clock = useClock((s) => {
    seconds.current = s;
    const t = clock.moves ? (s + from.current) % LOOP : 5.2;
    paint(canvas.current!, t);
    setStep(t < STEPS[1].at ? 0 : t < STEPS[2].at ? 1 : 2);
  }, LOOP, box);
  const jump = (i: number) => {
    from.current = STEPS[i].at - seconds.current;
    paint(canvas.current!, STEPS[i].at + 2.4);
    setStep(i);
  };

  return (
    <section id="hand" className="h-screen h-hand" ref={box}>
      <h2>Draw with your hand</h2>
      <p className="h-sub">Turn on the camera. The video never leaves your computer.</p>
      <canvas ref={canvas} role="img" aria-label="A hand draws a box, zooms in, then moves the board" />
      <div className="h-gestures">
        {STEPS.map((s, i) => (
          <button key={s.name} type="button" aria-pressed={i === step} onClick={() => jump(i)}><b>{s.name}</b><i>{s.does}</i></button>
        ))}
        <Pause {...clock} />
      </div>
    </section>
  );
}
