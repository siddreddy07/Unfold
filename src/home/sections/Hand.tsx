import { useRef, useState } from 'react';
import { fontFor } from '../../canvas/text';
import { Pause, useFonts } from '../common';
import { useClock } from '../useClock';
import './hand.css';

type P = [number, number];
/** The 21 points the hand tracker sees, in three poses. */
const POSES: Record<'point' | 'pinch' | 'palm', P[]> = {
  point: [[50, 100], [36, 88], [32, 76], [40, 70], [50, 68], [38, 62], [34, 44], [32, 32], [30, 20], [50, 60], [52, 48], [53, 60], [52, 70], [61, 62], [64, 52], [63, 64], [62, 72], [71, 68], [74, 60], [72, 70], [70, 76]],
  pinch: [[50, 100], [34, 88], [24, 74], [20, 54], [24, 36], [38, 62], [28, 50], [24, 42], [25, 34], [50, 60], [50, 40], [50, 27], [50, 16], [61, 62], [64, 44], [66, 32], [68, 23], [71, 68], [77, 54], [80, 45], [83, 37]],
  palm: [[50, 100], [34, 88], [24, 76], [16, 66], [10, 57], [38, 62], [34, 44], [32, 32], [30, 20], [50, 60], [50, 40], [50, 27], [50, 14], [61, 62], [64, 44], [66, 32], [68, 21], [71, 68], [77, 54], [80, 45], [83, 36]],
};
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]];
const STEPS = [
  { name: 'Raise a finger', does: 'to draw', at: 0 },
  { name: 'Pinch', does: 'to move a shape', at: 5.4 },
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

function paint(canvas: HTMLCanvasElement, t: number) {
  const ctx = canvas.getContext('2d')!, dpr = Math.min(devicePixelRatio || 1, 2);
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  // A narrow canvas gives the drawing more of its width, so it can still be read.
  const w = Math.min(W * (W < 600 ? 0.48 : 0.4), 360), h = w * 0.52, size = Math.max(130, Math.min(H * 0.62, W * 0.42, 280));
  const x0 = W * 0.5 - w * 0.9, y0 = H * 0.16;
  const drag = seg(t, 6.4, 8.4) * w * 0.8, pan = -seg(t, 10.2, 12.2) * w * 0.45;
  const bx = x0 + drag + pan;
  const drawn = seg(t, 0.6, 4.2), tidy = seg(t, 4.4, 5);
  ctx.globalAlpha = clamp((LOOP - t) / 0.5);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ececea';
  ctx.lineWidth = 3;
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

  // The pose blends from one gesture to the next, and the hand travels between them.
  const toPinch = seg(t, 5, 5.8), toPalm = seg(t, 8.8, 9.8);
  const pose = POSES.point.map((p, i): P => [mix(mix(p[0], POSES.pinch[i][0], toPinch), POSES.palm[i][0], toPalm), mix(mix(p[1], POSES.pinch[i][1], toPinch), POSES.palm[i][1], toPalm)]);
  const tip = (): P => { const [px, py] = round(drawn, w, h); return [x0 + px, y0 + py]; };
  let [ax, ay] = tip();
  ax = mix(ax, x0 + drag + w, toPinch);
  ay = mix(ay, y0 + h * 0.6, toPinch);
  ax = mix(ax, x0 + w * 1.9 + pan, toPalm);
  ay = mix(ay, y0 + h * 0.9, toPalm);
  const lead: P = toPalm > 0.5 ? pose[9] : toPinch > 0.5 ? [(pose[4][0] + pose[8][0]) / 2, (pose[4][1] + pose[8][1]) / 2] : pose[8];
  const at = (p: P): P => [ax + ((p[0] - lead[0]) * size) / 100, ay + ((p[1] - lead[1]) * size) / 100];

  ctx.save();
  ctx.shadowColor = '#3b6ae8';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = 'rgb(108 147 245 / 0.75)';
  ctx.lineWidth = 2;
  for (const bone of BONES) { ctx.beginPath(); for (const i of bone) ctx.lineTo(...at(pose[i])); ctx.stroke(); }
  pose.forEach((p, i) => {
    const hot = (i === 8 && toPalm < 0.5) || (i === 4 && toPinch > 0.5 && toPalm < 0.5);
    ctx.fillStyle = hot ? '#fff' : '#a9c0ff';
    ctx.beginPath();
    ctx.arc(...at(p), hot ? 7 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  });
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
      <canvas ref={canvas} role="img" aria-label="A tracked hand draws a box, moves it, then moves the board" />
      <div className="h-gestures">
        {STEPS.map((s, i) => (
          <button key={s.name} type="button" aria-pressed={i === step} onClick={() => jump(i)}><b>{s.name}</b><i>{s.does}</i></button>
        ))}
        <Pause {...clock} />
      </div>
    </section>
  );
}
