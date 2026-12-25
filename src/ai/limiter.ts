import { getSetting, setSetting } from '../storage/db';

/** How often a new script may be asked for. Replaying a saved one is free and never counted. */
export const LIMITS = { gap: 8_000, perMinute: 5, perHour: 30 };

/** Milliseconds until another request is allowed, given when the earlier ones were made. */
export function waitFor(times: number[], now: number): number {
  const since = (ms: number) => times.filter((t) => now - t < ms).sort((a, b) => a - b);
  const minute = since(60_000), hour = since(3_600_000), last = hour.at(-1);
  return Math.max(
    0,
    last === undefined ? 0 : last + LIMITS.gap - now,
    minute.length >= LIMITS.perMinute ? minute[minute.length - LIMITS.perMinute] + 60_000 - now : 0,
    hour.length >= LIMITS.perHour ? hour[hour.length - LIMITS.perHour] + 3_600_000 - now : 0,
  );
}

/** Counts one request, or says how long to wait. Saved, so reloading the page does not reset it. */
export async function take(now = Date.now()): Promise<number> {
  const times = (await getSetting<number[]>('explainUsed', [])).filter((t) => now - t < 3_600_000);
  const wait = waitFor(times, now);
  if (!wait) await setSetting('explainUsed', [...times, now]);
  return wait;
}
