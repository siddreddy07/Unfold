/** What went wrong, where. Kept in this browser only, and shown under History. */
import { count } from '../pulse';
import { getSetting, setSetting } from '../storage/db';

export type Feature = 'Explain' | 'Hold to talk' | 'Creases' | 'App';
export interface Problem { at: number; feature: Feature; step: string; message: string }

/**
 * Why it failed, as one of a few fixed words. Only the word is counted, never the message.
 * The first that fits wins, so the narrower ones come first. api/_lib.ts accepts the same words.
 */
const REASONS: [string, RegExp][] = [
  ['offline', /you are offline/i],
  ['not-running', /is not running|helper did not answer/i],
  ['wrong-password', /refused the password/i],
  ['bad-key', /refused the api key|did not accept the key|key lacks/i],
  ['limit', /limit (is )?reached|free.?limit|\b429\b/i],
  ['no-credit', /no credit|credit left/i],
  ['paid-voice', /needs a paid/i],
  ['no-voice', /no such voice|offered no voice/i],
  ['no-model', /does not offer/i],
  ['too-slow', /too slow|took too long/i],
  ['no-answer', /did not answer in time|timed? ?out|did not finish/i],
  ['unreachable', /could not (be )?reach|failed to fetch|\(network\)/i],
  ['mic-blocked', /microphone access was blocked|not-allowed|permission denied/i],
  ['no-mic', /audio-capture|device not found/i],
  ['no-words', /no words were heard|no-speech/i],
  ['skipped-lines', /^ignored \d+ line/i],
  ['empty-reply', /did not write a script/i],
  ['bad-audio', /cannot be played|no supported source|unable to decode/i],
  ['too-long', /too much to send/i],
  ['server-error', /having trouble|voice server could not|helper answered 5|error 5\d\d/i],
  ['refused', /refused|returned an error|helper answered|could not (speak|answer)|error \d{3}/i],
];
export function reason(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const known = REASONS.find(([, says]) => says.test(message))?.[0];
  if (known) return known;
  // A crash says what kind it was: TypeError becomes type-error.
  const kind = error instanceof Error && error.name !== 'Error' ? error.name : '';
  return /^(Type|Range|Reference|Syntax|Security|QuotaExceeded|InvalidState|NotSupported|Abort)Error$/.test(kind) ? slug(kind.replace(/([a-z])([A-Z])/g, '$1-$2')) : 'other';
}

const KEPT = 50;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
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
  // Which step failed and one fixed word for why are counted; the message stays in this browser.
  const where = `${slug(feature)}:${slug(step).slice(0, 60)}`;
  count(`failed:${where}`);
  count(`why:${where}:${reason(error)}`);
  line = line
    .then(async () => setSetting('problems', [{ at: Date.now(), feature, step, message }, ...(await readProblems())].slice(0, KEPT)))
    .catch(() => {});
}
