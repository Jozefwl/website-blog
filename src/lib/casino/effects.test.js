import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MAX_PIECES, createEffects } from './effects.js';

function fakeCanvas() {
  const ctx = new Proxy({}, { get: (target, key) => target[key] ?? vi.fn(), set: (target, key, value) => ((target[key] = value), true) });
  return { width: 0, height: 0, getContext: () => ctx };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('casino effects', () => {
  test('banknotes fall, then the drawing loop stops by itself', () => {
    const effects = createEffects(fakeCanvas());
    effects.notes(6);
    expect(effects.size()).toBe(6);
    vi.advanceTimersByTime(15000);
    expect(effects.size()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('never more than the limit, however fast you tap', () => {
    const effects = createEffects(fakeCanvas());
    for (let i = 0; i < 100; i += 1) effects.notes(6);
    expect(MAX_PIECES).toBe(200);
    expect(effects.size()).toBe(200);
    effects.stop();
    expect(effects.size()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a browser without canvas just shows nothing', () => {
    const effects = createEffects({ getContext: () => null });
    effects.notes(6);
    expect(effects.size()).toBe(0);
  });
});
