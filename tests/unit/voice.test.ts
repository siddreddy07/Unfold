import { afterEach, describe, expect, it, vi } from 'vitest';
import { voiceFor } from '../../src/ai/voice';

const listed = { voices: [
  { voice_id: 'man-voice-id', name: 'George - warm', category: 'premade', labels: { gender: 'male' } },
  { voice_id: 'woman-voice-id', name: 'Sarah - soft', category: 'premade', labels: { gender: 'female' } },
] };
afterEach(() => vi.unstubAllGlobals());

describe('the voice that speaks', () => {
  it('is the chosen one, and nothing is asked', async () => {
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    expect(await voiceFor('eleven', 'key-a', 'my-own-voice')).toBe('my-own-voice');
    expect(await voiceFor('deepgram', 'key-a', '')).toBe('aura-2-thalia-en');
    expect(fetched).not.toHaveBeenCalled();
  });

  it('is the first one offered by the service in use when none is chosen, asked for once', async () => {
    const fetched = vi.fn(async () => Response.json(listed));
    vi.stubGlobal('fetch', fetched);
    expect(await voiceFor('eleven', 'key-b', '')).toBe('woman-voice-id');
    expect(await voiceFor('eleven', 'key-b', '')).toBe('woman-voice-id');
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('says what to do when the key may not list voices, and asks again next time', async () => {
    const fetched = vi.fn(async () => new Response('', { status: 401 }));
    vi.stubGlobal('fetch', fetched);
    await expect(voiceFor('eleven', 'key-c', '')).rejects.toThrow('Paste a voice ID in Settings');
    await expect(voiceFor('eleven', 'key-c', '')).rejects.toThrow();
    expect(fetched).toHaveBeenCalledTimes(2);
  });
});
