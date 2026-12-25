/** What went wrong, where. Kept in this browser only, and shown under History. */
import { getSetting, setSetting } from '../storage/db';

export type Feature = 'Explain' | 'Hold to talk' | 'Teachers' | 'App';
export interface Problem { at: number; feature: Feature; step: string; message: string }

const KEPT = 50;
/** Anything that looks like a key never gets written down. */
const hide = (s: string) => s.replace(/\b(sk-|gsk_|AIza)[\w-]{6,}|(?<=Bearer |Basic )[\w.+/=-]{8,}/g, '[hidden]');
let last = '', line: Promise<unknown> = Promise.resolve();

export const readProblems = () => getSetting<Problem[]>('problems', []);
export const clearProblems = () => setSetting('problems', []);

/** Call from every catch. Never throws. */
export function report(feature: Feature, step: string, error: unknown): void {
  const message = hide(error instanceof Error ? error.message : String(error)).slice(0, 400);
  // A warning, not an error: it has been handled. Filter the browser console by "[Unfold]".
  console.warn(`[Unfold] ${feature} › ${step}: ${message}`, error instanceof Error ? hide(error.stack ?? '') : '');
  // The same failure for every sentence of a lesson is written once.
  const mark = `${feature}|${step}|${message}|${Math.floor(Date.now() / 60_000)}`;
  if (mark === last) return;
  last = mark;
  line = line
    .then(async () => setSetting('problems', [{ at: Date.now(), feature, step, message }, ...(await readProblems())].slice(0, KEPT)))
    .catch(() => {});
}
