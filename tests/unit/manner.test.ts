import { describe, expect, it } from 'vitest';
import { short } from '../../src/ai/explain';
import { timed } from '../../src/ai/log';
import { manner } from '../../src/persona/manner';
import { teachingOnly } from '../../src/persona/style';
import { habits, type Teacher } from '../../src/persona/types';

const teacher = (card: Teacher['card'], text = 'word '.repeat(3000)) => ({ card, transcript: { text, language: 'en', how: 'auto' }, rules: ['Never say guys'] }) as unknown as Teacher;
const long = 'They keep going on and on about it. '.repeat(20);

describe('what a teacher adds to the request', () => {
  it('stays small however much was learned', () => {
    const sent = manner(teacher({
      opening: long, address: long, explaining: long, rhythm: long, closing: long,
      phrases: ['uh', 'definitely', 'and all of that', 'a b', 'c d', 'e f', 'g h'].map((text) => ({ text, count: 9 })),
      samples: [long, 'This one is short enough to send.', 'And here is another short line of theirs.', long],
    }));
    expect(sent.length).toBeLessThan(2000);
    expect(sent).not.toContain('"uh"');
    expect(sent).not.toContain('"g h"');
    expect(sent).toContain('This one is short enough to send.');
    expect(sent).toContain('- Never say guys');
  });
  it('sends only a little of the transcript before there is a card', () => {
    expect(manner(teacher(undefined)).length).toBeLessThan(1500);
  });
});

describe('copied captions', () => {
  it('are a time and the words, nothing else', () => {
    expect(timed(['First line here.', 'Second one.'])).toMatch(/^00:00 First line here\.\n00:0[1-9] Second one\.$/);
  });
});

describe('video housekeeping', () => {
  it('is not part of how anyone teaches', () => {
    expect(teachingOnly('Look at the door first. Let me know in the comment section. Then we open it! Do hit that subscribe.')).toBe('Look at the door first. Then we open it!');
    const sent = manner(teacher({
      opening: 'Starts with a question. Asks you to answer in the comments.', address: '', explaining: '', rhythm: '', closing: 'Asks for a subscribe.',
      phrases: [{ text: 'let me know in the comment section', count: 2 }, { text: 'if you look at', count: 3 }],
      samples: ['All right, I hope you have enjoyed that.', 'So always look from the other side of it.'],
    }));
    expect(sent).toContain('Starts with a question.');
    expect(sent).toContain('"if you look at"');
    expect(sent).toContain('So always look from the other side');
    for (const gone of ['answer in the comments', 'How they wrap up', 'let me know', 'enjoyed']) expect(sent).not.toContain(gone);
  });
});

describe('long lines', () => {
  it('become short captions with every word kept', () => {
    const said = 'This is the guard that runs before any private page, and so should it just trust whatever token shows up? Absolutely not, because the browser can lie, so the server checks every request.';
    const parts = short(said);
    expect(parts.length).toBe(2);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(130);
    expect(parts.join(' ')).toBe(said);
    expect(short('Short one.')).toEqual(['Short one.']);
    expect(short('word '.repeat(100).trim()).join(' ')).toBe('word '.repeat(100).trim());
  });
});

describe('habits counted from the transcript', () => {
  it('are openings and checks, never the subject', () => {
    const text = 'So what is auth? Now let me show you, right? '.repeat(3) + 'Passwords are hashed. Passwords are stored. Passwords are checked.';
    const found = habits({ transcript: { text } } as unknown as Teacher);
    expect(found.starts).toEqual(['so what', 'now let me']);
    expect(found.checks).toEqual(['right?']);
  });
});
