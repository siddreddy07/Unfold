import { afterEach, describe, expect, it, vi } from 'vitest';
import { cached, forget } from '../../src/ai/cache';

afterEach(() => vi.useRealTimers());

describe('answers kept in memory', () => {
  it('asks once while the answer is young, and again when it has gone old', async () => {
    vi.useFakeTimers();
    let n = 0;
    const look = () => cached('A', 'left', 1000, async () => ++n);
    expect(await Promise.all([look(), look()])).toEqual([1, 1]);
    vi.advanceTimersByTime(999);
    expect(await look()).toBe(1);
    vi.advanceTimersByTime(2);
    expect(await look()).toBe(2);
  });

  it('puts one question at a time to a service, and another service need not wait', async () => {
    const order: string[] = [];
    let release!: () => void;
    const slow = cached('B', 'one', 1000, () => new Promise<void>((done) => { order.push('one'); release = done; }));
    const next = cached('B', 'two', 1000, async () => { order.push('two'); });
    await cached('C', 'other', 1000, async () => { order.push('other'); });
    expect(order).toEqual(['one', 'other']);
    release();
    await Promise.all([slow, next]);
    expect(order).toEqual(['one', 'other', 'two']);
  });

  it('keeps no refusal, and can be told to forget', async () => {
    let n = 0;
    await expect(cached('D', 'x', 1000, async () => { throw new Error('no'); })).rejects.toThrow('no');
    const look = () => cached('D', 'x', 1000, async () => ++n);
    expect(await look()).toBe(1);
    forget('D', 'x');
    expect(await look()).toBe(2);
  });
});
