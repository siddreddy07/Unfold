import { FONTS } from '../canvas/text';
import type { El, Kind, Pt } from '../shapes/types';
import { uid } from '../shapes/types';
import type { BoardRecord, View } from './db';
import { cleanName } from './naming';

export function serializeBoard(b: BoardRecord): string {
  const { name, schemaVersion, elements, view, sketch } = b;
  return JSON.stringify({ type: 'handboard', schemaVersion, name, elements, view, sketch }, null, 1);
}

const marks = (raw: unknown): [number, number][] | undefined => (Array.isArray(raw)
  ? raw.slice(0, 200).filter((r): r is [number, number] => Array.isArray(r) && r.length === 2 && r.every((n) => Number.isInteger(n) && n >= 0 && n <= 5000))
  : undefined);
const KINDS: Kind[] = ['rect', 'ellipse', 'diamond', 'line', 'arrow', 'free', 'text'];
const num = (v: unknown, fallback: number, min = -1e7, max = 1e7) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
// Colours end up inside exported SVG markup, so only plain hex gets through.
const colour = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

function readElement(raw: any): El | null {
  if (!raw || !KINDS.includes(raw.kind)) return null;
  const points: Pt[] | undefined = Array.isArray(raw.points)
    ? raw.points.slice(0, 20000).filter(Array.isArray).map((p: unknown[]) => [num(p[0], 0), num(p[1], 0), num(p[2], 0.5, 0, 1)] as Pt)
    : undefined;
  const bend = raw.kind === 'arrow' && raw.bend ? num(raw.bend, 0, -2000, 2000) : undefined;
  // A straight line has its two ends; a curved arrow the points along it.
  if ((raw.kind === 'line' || raw.kind === 'arrow') && !(points?.length === 2 || (bend && points && points.length > 2 && points.length <= 40))) return null;
  if (raw.kind === 'free' && !points?.length) return null;
  return {
    id: str(raw.id, 64) || uid(), kind: raw.kind,
    x: num(raw.x, 0), y: num(raw.y, 0), w: num(raw.w, 0, 0), h: num(raw.h, 0, 0),
    angle: num(raw.angle, 0, -7, 7), seed: num(raw.seed, 1, 0, 2 ** 31) | 0,
    stroke: colour(raw.stroke, '#e6e6e3'), fill: raw.fill === 'none' ? 'none' : colour(raw.fill, 'none'),
    strokeWidth: num(raw.strokeWidth, 2, 0.5, 40), opacity: num(raw.opacity, 1, 0.05, 1),
    points, text: str(raw.text, 5000),
    fontSize: raw.fontSize === undefined ? undefined : num(raw.fontSize, 20, 6, 400),
    bold: marks(raw.bold), underline: marks(raw.underline),
    start: str(raw.start, 64), end: str(raw.end, 64), ...(bend && { bend }), ...(raw.bare === true && { bare: true }),
    font: Object.hasOwn(FONTS, raw.font) ? raw.font : undefined,
  };
}

/** Parse an imported file into a new board. Never reuses an existing board id. */
export function parseBoard(json: string): BoardRecord {
  let data: any;
  try { data = JSON.parse(json); } catch { throw new Error('That file is not valid JSON.'); }
  if (data?.type !== 'handboard' || !Array.isArray(data.elements)) throw new Error('That file is not an Unfold board.');
  if (data.schemaVersion !== 1) throw new Error('That board was made by a newer version of Unfold.');
  const seen = new Set<string>();
  const elements: El[] = [];
  for (const raw of data.elements.slice(0, 20000)) {
    const el = readElement(raw);
    if (el && !seen.has(el.id)) { seen.add(el.id); elements.push(el); }
  }
  const v = data.view ?? {};
  const view: View = { x: num(v.x, 0), y: num(v.y, 0), zoom: num(v.zoom, 1, 0.1, 8), grid: v.grid !== false };
  const now = Date.now();
  return {
    id: uid(), name: cleanName(str(data.name, 200) ?? '') || 'Imported board',
    createdAt: now, updatedAt: now, schemaVersion: 1, elements, view, sketch: data.sketch !== false,
  };
}
