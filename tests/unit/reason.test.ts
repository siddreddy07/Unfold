import { describe, expect, it } from 'vitest';
import { reason } from '../../src/ai/trace';

describe('why something failed, in one fixed word', () => {
  it('names the usual failures', () => {
    const says: [string, string][] = [
      ['OpenCode is not running. Start it with the command in settings', 'not-running'],
      ['OpenCode refused the password', 'wrong-password'],
      ['OpenCode free limit reached', 'limit'],
      ['OpenCode did not answer in time', 'no-answer'],
      ['The voice helper is not running. Set it up in Settings, Explanation voice', 'not-running'],
      ['The voice service limit is reached', 'limit'],
      ['The voice server could not speak that (500)', 'server-error'],
      ['this computer is too slow for it', 'too-slow'],
      ['No words were heard', 'no-words'],
      ['Ignored 2 lines: a | b', 'skipped-lines'],
      ['Speech recognition failed (network).', 'unreachable'],
    ];
    for (const [message, word] of says) expect(reason(new Error(message)), message).toBe(word);
  });
  it('never sends the message itself', () => {
    expect(reason(new TypeError("Cannot read 'my secret board'"))).toBe('type-error');
    expect(reason('something private')).toBe('other');
  });
});
