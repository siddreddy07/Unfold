import { describe, expect, it } from 'vitest';
import { excerpts, parseCard, prune, tight } from '../../src/persona/style';

const transcript = "Okay so, here's the thing. You stand in a queue, right? Okay so the server is the barista. Right? Here is another one.";

describe('the style card', () => {
  it('keeps only what was really said, and counts the habits', () => {
    const reply = `Sure!\n\`\`\`json\n${JSON.stringify({
      opening: ' Starts with "okay so". ', address: 'Asks "right?"', explaining: 'Uses a shop.', rhythm: 'Short.', closing: 7,
      phrases: ['okay so', 'right', 'heres the thing', 'you guys', 'okay so'],
      samples: ['Okay so the server is the barista.', 'I love queues so much.'],
    })}\n\`\`\``;
    const card = parseCard(reply, transcript);
    expect(card.opening).toBe('Starts with "okay so".');
    expect(card.closing).toBe('');
    // "heres the thing" was said only once, "you guys" never.
    expect(card.phrases).toEqual([{ text: 'okay so', count: 2 }, { text: 'right', count: 2 }]);
    expect(card.samples).toEqual(['Okay so the server is the barista.']);
  });

  it('refuses a reply with no card in it', () => {
    expect(() => parseCard('I cannot do that.', transcript)).toThrow('unreadable');
    expect(() => parseCard('{}', transcript)).toThrow('empty');
  });
});

describe('several videos', () => {
  it('share the room, each giving its start, middle and end', () => {
    const sent = excerpts(['a'.repeat(50) + 'm'.repeat(20) + 'b'.repeat(50), 'short'], 60);
    expect(sent).toBe(`${'a'.repeat(10)}\n[...]\n${'m'.repeat(10)}\n[...]\n${'b'.repeat(10)}\n\n--- another video ---\n\nshort`);
  });
});

describe('a long card', () => {
  it('is trimmed to short notes and a few habits', () => {
    const long = 'He opens by naming the burning question the listener is already carrying, often as a direct one, and says straight out that the answer depends, then walks on. '.repeat(2);
    const card = tight({ opening: long, address: 'Says you a lot.', explaining: '', rhythm: '', closing: '', phrases: Array.from({ length: 9 }, (_, i) => ({ text: `p${i}`, count: 2 })), samples: Array(6).fill(long) });
    expect(card.opening.length).toBeLessThanOrEqual(141);
    expect(card.opening.endsWith('.')).toBe(true);
    expect(card.address).toBe('Says you a lot.');
    expect(card.phrases).toHaveLength(6);
    expect(card.samples).toHaveLength(4);
    expect(card.samples[0].endsWith('…')).toBe(true);
    expect(tight(card)).toEqual(card);
  });
});

describe('after a video is removed', () => {
  it('only its own phrases and lines go', () => {
    const card = { opening: 'a', address: '', explaining: '', rhythm: '', closing: '', phrases: [{ text: 'okay so', count: 5 }, { text: 'gone now', count: 3 }], samples: ['Okay so, here we…', 'This one is gone.'] };
    const left = prune(card, ['okay so, here we go. okay so.']);
    expect(left.phrases).toEqual([{ text: 'okay so', count: 2 }]);
    expect(left.samples).toEqual(['Okay so, here we…']);
    expect(left.opening).toBe('a');
  });
});
