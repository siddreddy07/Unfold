import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { take, waitFor, YOUTUBE } from '../../src/persona/limits';
import { learn, readReply } from '../../src/persona/pipeline';
import { checkFacts, lookUp, playerFacts } from '../../src/persona/youtube';
import { setSetting } from '../../src/storage/db';

const signal = () => new AbortController().signal;

describe('limits', () => {
  const now = 10_000_000_000;
  it('holds to a minute, an hour and a day, and remembers', async () => {
    expect(waitFor([], now, YOUTUBE)).toBe(0);
    expect(waitFor(Array.from({ length: 6 }, (_, i) => now - 50_000 + i), now, YOUTUBE)).toBe(10_000);
    expect(waitFor(Array.from({ length: 40 }, (_, i) => now - 600_000 - i), now, YOUTUBE)).toBeGreaterThan(2_900_000);
    for (let i = 0; i < 6; i++) expect(await take(now)).toBe(0);
    expect(await take(now)).toBe(60_000);
  });
});

describe('the video check', () => {
  it('reads what the player says', () => {
    expect(playerFacts({ videoData: { isPlayable: true } }, false)).toBeNull();
    expect(playerFacts({ duration: 18.4, videoData: {} }, false)).toEqual({ seconds: 19, live: false, playable: true });
    expect(playerFacts({ duration: 0 }, true)?.playable).toBe(false);
  });
  it('refuses long, live and unseen videos', () => {
    expect(() => checkFacts({ seconds: 901, live: false, playable: true })).toThrow('longer than 15 minutes');
    expect(() => checkFacts({ seconds: 60, live: true, playable: true })).toThrow('live');
    expect(() => checkFacts({ seconds: 60, live: false, playable: false })).toThrow('private');
    expect(() => checkFacts({ seconds: 900, live: false, playable: true })).not.toThrow();
  });
  it('takes title and channel from oEmbed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ title: 'T', author_name: 'C' })));
    await expect(lookUp('jNQXAC9IVRw', 'u', signal(), async () => ({ seconds: 19, live: false, playable: true }))).resolves.toEqual({ id: 'jNQXAC9IVRw', url: 'u', title: 'T', channel: 'C', seconds: 19 });
    vi.unstubAllGlobals();
  });
});

describe('captions', () => {
  const text = 'Okay so, um, here is the thing, you know? '.repeat(3);
  it('says where the words came from and refuses almost none', () => {
    expect(readReply({ text, language: 'en', auto: true })).toEqual({ text: text.trim(), language: 'en', how: 'auto' });
    expect(readReply({ text, auto: false }).how).toBe('captions');
    expect(() => readReply({ text: 'um' })).toThrow('hardly any');
  });
});

describe('learn', () => {
  beforeEach(async () => { await setSetting('teacherYoutubeUsed', []); });
  afterEach(() => vi.unstubAllGlobals());

  it('stops at once when told to', async () => {
    const control = new AbortController();
    control.abort();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(learn('https://youtu.be/jNQXAC9IVRw', { signal: control.signal, onStep: () => {} })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
