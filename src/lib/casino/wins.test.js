import { describe, expect, test } from 'vitest';
import { winSize } from './wins.js';

describe('how big a win is', () => {
  test.each([
    ['three screws', { returned: 100000, stake: 10, jackpot: true }, 'jackpot'],
    ['a natural blackjack', { returned: 25, stake: 10, natural: true }, 'big'],
    ['exactly 30 times the bet', { returned: 300, stake: 10 }, 'big'],
    ['just under 30 times', { returned: 299, stake: 10 }, 'small'],
    ['an ordinary win', { returned: 20, stake: 10 }, 'small'],
  ])('%s', (_, win, size) => expect(winSize(win)).toBe(size));
});
