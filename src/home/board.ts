/**
 * The homepage boards: Unfold's own layout and pencil, played from one clock. Everything drawn is a
 * function of the time, so pausing, looping and reduced motion need no extra state.
 */
import { diagramBuilder, order } from '../ai/diagram';
import { speakingSeconds, wordAt } from '../ai/narrator';
import { rng } from '../canvas/random';
import { drawElement } from '../canvas/render';
import { fontFor, labelBox } from '../canvas/text';
import { outline } from '../shapes/geometry';
import { isLinear, type El, type Point } from '../shapes/types';

/** A sentence someone says, and the reply an AI gives for it. */
export interface Scene { said: string; reply: string }
export interface Line { text: string; on: string[] }
export interface Built { els: El[]; ids: Map<string, El> }

const STYLE = { stroke: '#e6e6e3', fill: 'none', strokeWidth: 2.2, opacity: 1 } as const;

export async function fonts() {
  await Promise.all([document.fonts.load(fontFor(22)), document.fonts.load(fontFor(18))]);
}

/** `narrow` makes the layout wrap into short rows, so a phone gets large text instead of a tiny strip. */
export function build(reply: string, narrow: boolean, row = narrow ? 340 : 1100): Built {
  const els = order([], diagramBuilder([], { els: new Map(), text: '' }, { ...STYLE }, { x: 0, y: 0 }, row)(reply));
  const ids = new Map<string, El>();
  for (const line of reply.split('\n')) {
    const m = /^(\w+)[[({](.*)[\])}]$/.exec(line);
    const el = m && els.find((e) => !isLinear(e) && e.text === m[2]);
    if (m && el) ids.set(m[1], el);
  }
  return { els, ids };
}

/** Where a drawing lands on a canvas of this size: its scale, and the offset of its origin. */
export function view(w: number, h: number, els: El[], most = 1.35) {
  const x0 = Math.min(...els.map((e) => e.x)), y0 = Math.min(...els.map((e) => e.y));
  const x1 = Math.max(...els.map((e) => e.x + e.w)), y1 = Math.max(...els.map((e) => e.y + e.h));
  const k = Math.min((w - 32) / (x1 - x0), (h - 32) / (y1 - y0), most);
  return { k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k };
}

/** Sizes the canvas for the screen and centres the drawing in it. */
function frame(canvas: HTMLCanvasElement, els: El[], most = 1.35) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const { k, x, y } = view(w, h, els, most);
  ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
  return { ctx, k };
}

/** One element, wiped on from where its stroke would start. */
function stroke(ctx: CanvasRenderingContext2D, el: El, done: number) {
  if (done >= 1) return drawElement(ctx, el, true);
  const label = el.text && isLinear(el) ? labelBox(el) : el;
  const x = Math.min(el.x, label.x) - 8, y = Math.min(el.y, label.y) - 8;
  const w = Math.max(el.x + el.w, label.x + label.w) - x + 8, h = Math.max(el.y + el.h, label.y + label.h) - y + 8;
  const a = el.points?.[0] ?? [0, 0], b = el.points?.at(-1) ?? [1, 0];
  const down = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
  const back = down ? b[1] < a[1] : b[0] < a[0];
  ctx.save();
  ctx.beginPath();
  if (down) ctx.rect(x, back ? y + h * (1 - done) : y, w, h * done);
  else ctx.rect(back ? x + w * (1 - done) : x, y, w * done, h);
  ctx.clip();
  drawElement(ctx, el, true);
  ctx.restore();
}

export const WORD = 0.2, THINK = 0.5, PER = 0.34;
const REST = 3.2;
const words = (s: string) => s.split(' ');

/** Seconds one scene takes: said, drawn, then left to be read. */
export const sceneSeconds = (scene: Scene, b: Built) => words(scene.said).length * WORD + THINK + b.els.length * PER + REST;

/** Draws the scene at time `t` and returns the words said so far. */
export function drawScene(canvas: HTMLCanvasElement, scene: Scene, b: Built, t: number, most?: number): { said: string; drawing: boolean } {
  const all = words(scene.said), spoken = all.length * WORD;
  const { ctx } = frame(canvas, b.els, most);
  // The finished board fades out before the next one starts, so nothing vanishes at once.
  ctx.globalAlpha = Math.max(0, Math.min(1, (sceneSeconds(scene, b) - t) / 0.5));
  b.els.forEach((el, i) => {
    const done = (t - spoken - THINK - i * PER) / PER;
    if (done > 0) stroke(ctx, el, Math.min(1, done));
  });
  return { said: all.slice(0, Math.floor(t / WORD) + 1).join(' '), drawing: t > spoken };
}

const BREATH = 0.5;
export const lessonSeconds = (lines: Line[]) => lines.reduce((sum, l) => sum + speakingSeconds(l.text) + BREATH, 0) + 1.5;

/** Draws the finished board with the shapes being talked about lit, and returns where the words are. */
export function drawLesson(canvas: HTMLCanvasElement, lines: Line[], b: Built, t: number): { line: number; at: number } {
  let line = 0, left = t;
  while (line < lines.length - 1 && left > speakingSeconds(lines[line].text) + BREATH) left -= speakingSeconds(lines[line++].text) + BREATH;
  const { text, on } = lines[line];
  const { ctx, k } = frame(canvas, b.els);
  // The light passes from the last shapes to the new ones over a third of a second.
  const k2 = Math.min(1, left / 0.35), before = lines[line - 1]?.on ?? [];
  for (const id of new Set([...before, ...on])) {
    const el = b.ids.get(id);
    if (!el) continue;
    ctx.save();
    ctx.globalAlpha = on.includes(id) ? (before.includes(id) ? 1 : k2) : 1 - k2;
    ctx.shadowColor = '#5a84f2';
    ctx.shadowBlur = 36;
    ctx.fillStyle = 'rgba(45, 88, 204, 0.34)';
    ctx.strokeStyle = '#5a84f2';
    ctx.lineWidth = 1.5 / k;
    ctx.beginPath();
    ctx.roundRect(el.x - 10, el.y - 10, el.w + 20, el.h + 20, 14);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  for (const el of b.els) drawElement(ctx, el, true);
  const spoken = left / speakingSeconds(text);
  return { line, at: spoken >= 1 ? text.length : wordAt(text, spoken) };
}

/** Evenly spaced points along a closed outline, so a rough one and a clean one match point for point. */
function spread(path: Point[], n: number): Point[] {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p.x - path[i].x, p.y - path[i].y));
  const total = lengths.reduce((a, b) => a + b, 0);
  return Array.from({ length: n + 1 }, (_, i) => {
    let left = (i / n) * total, s = 0;
    while (s < lengths.length - 1 && left > lengths[s]) left -= lengths[s++];
    const k = left / lengths[s], a = path[s], b = path[s + 1];
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  });
}

const POINTS = 96;
const SHAPES = (['rect', 'ellipse', 'diamond'] as const).map((kind, i) => {
  const clean = spread(outline(kind, { x: 0, y: i * 150, w: 220, h: 110 }), POINTS);
  // A shaky hand: a slow drift plus a small tremor, the same every time.
  const rand = rng(31 + i), a = rand() * 6, b = rand() * 6;
  const shake = clean.map((_, j) => {
    const t = (j / POINTS) * Math.PI * 2;
    return { x: Math.sin(t * 3 + a) * 9 + (rand() - 0.5) * 5, y: Math.cos(t * 4 + b) * 8 + (rand() - 0.5) * 5 };
  });
  return { clean, shake };
});

export const TIDY_SECONDS = 9;
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const clamp = (k: number) => Math.max(0, Math.min(1, k));

/** Three rough strokes, each straightening into a clean shape after the hand lifts. */
export function drawTidy(canvas: HTMLCanvasElement, t: number) {
  const { ctx } = frame(canvas, [{ x: -20, y: -20, w: 260, h: 450 } as El]);
  ctx.globalAlpha = clamp((TIDY_SECONDS - t) / 0.6);
  ctx.strokeStyle = STYLE.stroke;
  ctx.lineWidth = 3;
  ctx.lineCap = ctx.lineJoin = 'round';
  SHAPES.forEach(({ clean, shake }, i) => {
    const start = i * 1.8, drawn = clamp((t - start) / 1.1), tidy = ease(clamp((t - start - 1.4) / 0.7));
    if (!drawn) return;
    ctx.beginPath();
    for (let j = 0; j <= Math.round(drawn * POINTS); j++) ctx.lineTo(clean[j].x + shake[j].x * (1 - tidy), clean[j].y + shake[j].y * (1 - tidy));
    ctx.stroke();
  });
}
