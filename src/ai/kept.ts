/** Sound that cost credits is kept in this browser, so hearing a lesson again costs nothing. */
import { getSetting, removeSetting, setSetting } from '../storage/db';
import type { Speech } from './tts';

/** Sentences kept. The oldest go first. */
const MOST = 2000;

export async function kept(key: string, make: () => Promise<Speech>): Promise<Speech> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const name = `spoken:${[...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  const saved = await getSetting<Speech | null>(name, null).catch(() => null);
  if (saved) return saved;
  const speech = await make();
  // A full disk must not stop the lesson.
  void (async () => {
    await setSetting(name, speech);
    const all = [...(await getSetting<string[]>('spoken', [])).filter((n) => n !== name), name];
    for (const old of all.splice(0, all.length - MOST)) await removeSetting(old);
    await setSetting('spoken', all);
  })().catch(() => {});
  // Marked on the copy handed back, never on the saved one.
  return { ...speech, fresh: true };
}
