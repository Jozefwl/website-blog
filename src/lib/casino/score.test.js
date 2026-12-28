import { describe, expect, test } from 'vitest';
import { formatScore } from './score.js';
import { MAX_BET, canBet, stakeOf } from './stake.js';

test.each([
  [90, '+90', '+90'],
  [-9999, '−9\u00a0999', '−9\u00a0999'],
  [10_000, '+10k', '+10k'],
  [-98_765, '−98.7k', '−98,7k'],
  [999_999, '+999.9k', '+999,9k'],
  [1_500_000, '+1.5M', '+1,5M'],
  [-2e9, '−2G', '−2G'],
  [5e12, '+5T', '+5T'],
  [3e15, '+3\u00a0000T', '+3\u00a0000T'],
])('%d is %s, in Slovak %s', (score, en, sk) => {
  expect(formatScore(score)).toBe(en);
  expect(formatScore(score, 'sk')).toBe(sk);
});

describe('the largest bet', () => {
  test('All in stops at it, and nothing above it can be bet', () => {
    expect(stakeOf('all', 5e9)).toBe(MAX_BET);
    expect(canBet(MAX_BET, 5e9)).toBe(true);
    expect(canBet(MAX_BET + 1, 5e9)).toBe(false);
  });

  test.each([0, -5, 1.5, NaN, 11])('%s is not a bet with 10 chips', (bet) => expect(canBet(bet, 10)).toBe(false));
});
