import { describe, expect, it } from 'vitest';
import { parse } from '../../src/ai/explain';
import { choiceOf, keptName, usableVoice, plain, refusal, wordsOf } from '../../src/ai/tts';
import { auraSample } from '../../src/ai/aura';
import { usableKey, withTyped } from '../../src/ai/providers';
import type { El } from '../../src/shapes/types';

describe('directions in a script', () => {
  const known = new Map([['n1', { id: 'a' } as El]]);
  it('keeps the mood and pause, and never shows the tags', () => {
    expect(parse('n1: [curious] Why do we need this? [pause]', known)).toEqual([{ targets: ['a'], text: 'Why do we need this?', mood: 'curious', pause: 0.9 }]);
    expect(parse('= [shouting] Hello there.', known)).toEqual([{ targets: [], text: 'Hello there.' }]);
  });
  it('drops the mood for a voice that cannot act it', () => {
    expect(plain('[calm] Slow down.')).toBe('Slow down.');
  });
});

describe('word timings', () => {
  it('builds words from letters, leaving tags out', () => {
    const characters = [...'[calm] Hi you.'];
    expect(wordsOf({ characters, character_start_times_seconds: characters.map((_, i) => i) })).toEqual([[7, 'Hi'], [10, 'you.']]);
  });
  it('turns each refusal into one short line, by its status code', () => {
    const paid = '{"detail":{"type":"payment_required","code":"paid_plan_required","status":"payment_required","message":"Free users cannot use library voices via the API."}}';
    expect(refusal('ElevenLabs', 402, paid)).toBe('This voice needs a paid ElevenLabs plan');
    expect(refusal('ElevenLabs', 401, '{"detail":{"status":"quota_exceeded","message":"x"}}')).toBe('No ElevenLabs credit left');
    expect(refusal('Deepgram', 402, '{"err_code":"ASR_PAYMENT_REQUIRED","err_msg":"Not enough credits."}')).toBe('No Deepgram credit left');
    expect(refusal('ElevenLabs', 401, '{"detail":{"message":"The API key is missing the permission voices_read."}}')).toBe('The ElevenLabs key lacks voices_read');
    expect(refusal('Deepgram', 401, '{"err_code":"INVALID_AUTH","err_msg":"Invalid credentials."}')).toBe('Deepgram did not accept the key');
    expect(refusal('ElevenLabs', 400, '{"detail":{"status":"voice_not_found"}}')).toBe('ElevenLabs has no such voice');
    expect(refusal('ElevenLabs', 500, 'oops')).toBe('ElevenLabs error 500');
  });

  it('has a free sample for Deepgram\'s English voices', () => {
    expect(auraSample('aura-2-zeus-en')).toMatch(/^https:\/\/cdn\.sanity\.io\/.+\.wav$/);
    expect(auraSample('aura-2-nobody-en')).toBeUndefined();
    expect(auraSample('aura-2-constructor-en')).toBeUndefined();
  });

  it('takes only a whole key', () => {
    for (const junk of ['', '   ', 'a', 'gsk_', 'half a key that was pasted']) expect(usableKey('groq', junk)).toBe(false);
    expect(usableKey('groq', '  gsk_0123456789abcdef  ')).toBe(true);
    expect(usableKey('opencode', 'pw-for-it')).toBe(true);
    expect(withTyped({ groq: 'gsk_saved_0123456789' }, { groq: 'x', gemini: ' AIza-0123456789abcdef ' }))
      .toEqual({ groq: 'gsk_saved_0123456789', gemini: 'AIza-0123456789abcdef' });
  });
});

describe('kept voice ids', () => {
  it('takes a whole id only, and names it from what it says', () => {
    for (const junk of ['', ' ', 'a', 'ab', 'half an id', 'aura-2']) expect(usableVoice(junk)).toBe(false);
    expect(usableVoice('aura-2-zeus-en')).toBe(true);
    expect(usableVoice('21m00Tcm4TlvDq8ikWAM')).toBe(true);
    expect(keptName('aura-2-zeus-en')).toBe('Zeus');
    expect(keptName('21m00Tcm4TlvDq8ikWAM')).toBe('Voice kWAM');
  });
});

describe('ElevenLabs', () => {
  it('speaks with v4 only, whatever model was saved before', () => {
    const before = { provider: 'eleven' as const, keys: { eleven: 'k' }, voices: {}, models: { eleven: 'eleven_flash_v2_5' } };
    expect(choiceOf(before, 'eleven').model).toBe('eleven_v4');
  });
});
