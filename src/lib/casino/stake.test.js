import { expect, test } from 'vitest';
import { stakeOf } from './stake.js';

test('a chip is worth what it says, All in is whatever is left', () => {
  expect(stakeOf(10, 7)).toBe(10); // more than you have: the game refuses it
  expect(stakeOf(500, 1000)).toBe(500);
  expect(stakeOf('all', 7)).toBe(7);
  expect(stakeOf('all', 0)).toBe(0);
});
