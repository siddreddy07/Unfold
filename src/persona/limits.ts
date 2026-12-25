/** Keeps requests to YouTube well spaced, so this computer is not blocked. */
import { getSetting, setSetting } from '../storage/db';

export interface Limit { perMinute: number; perHour: number; perDay: number }

/** Our own cautious numbers: YouTube publishes none. */
export const YOUTUBE: Limit = { perMinute: 6, perHour: 40, perDay: 200 };
const DAY = 86_400_000;

/** Milliseconds until another request is allowed, given when the earlier ones were made. */
export function waitFor(times: number[], now: number, limit: Limit): number {
  return Math.max(0, ...([[60_000, limit.perMinute], [3_600_000, limit.perHour], [DAY, limit.perDay]] as const).map(([span, most]) => {
    const recent = times.filter((t) => now - t < span).sort((a, b) => a - b);
    return recent.length >= most ? recent[recent.length - most] + span - now : 0;
  }));
}

/** Counts one request, or says how long to wait. Saved, so reloading the page does not reset it. */
export async function take(now = Date.now()): Promise<number> {
  const times = (await getSetting<number[]>('teacherYoutubeUsed', [])).filter((t) => now - t < DAY);
  const wait = waitFor(times, now, YOUTUBE);
  if (!wait) await setSetting('teacherYoutubeUsed', [...times, now]);
  return wait;
}
