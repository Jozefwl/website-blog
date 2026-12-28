import { describe, expect, test } from 'vitest';
import { createRng } from './rng.js';
import { SLOT_CHANCES, SLOT_PAYTABLE, SLOT_SYMBOLS, SLOT_WEIGHTS, expectedSlotReturn, slotPayout, spinReels } from './slots.js';
import { canSplit, createDeck, dealerPlay, handValue, isBlackjack, settle, shuffle } from './blackjack.js';
import { flipCoin } from './coin.js';
import { WHEEL_ORDER, colorOf, pocketAngle, roulettePayout, spinWheel, tablePayout } from './roulette.js';
import { ballPosition, planBallPath } from './wheelMotion.js';
import { connectDelay, formatMoney, parseAmount } from './gateway.js';

const card = (rank, suit = '♠') => ({ rank, suit });
const hand = (...ranks) => ranks.map((r) => card(r));

describe('rng', () => {
  test('same seed, same sequence, all in [0, 1)', () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 5 }, a);
    expect(seqA).toEqual(Array.from({ length: 5 }, b));
    for (const v of seqA) expect(v >= 0 && v < 1).toBe(true);
  });
});

describe('slots', () => {
  test.each([
    [['screw', 'screw', 'screw'], 3500], // jackpot 350x
    [['cpu', 'cpu', 'cpu'], 500], // 50x
    [['ram', 'ram', 'ram'], 200], // 20x
    [['drive', 'drive', 'drive'], 100], // 10x
    [['fan', 'fan', 'fan'], 50], // 5x
    [['led', 'led', 'led'], 50], // 5x
    [['cpu', 'cpu', 'fan'], 0], // pairs pay nothing
    [['cpu', 'ram', 'fan'], 0],
  ])('%j with bet 10 pays %d', (reels, expected) => {
    expect(slotPayout(reels, 10)).toBe(expected);
  });

  test('the legend lists every winning line with its multiplier', () => {
    expect(SLOT_PAYTABLE.map(({ symbol, multiplier }) => [symbol, multiplier])).toEqual([
      ['screw', 350],
      ['cpu', 50],
      ['ram', 20],
      ['drive', 10],
      ['fan', 5],
      ['led', 5],
    ]);
  });

  test('spin returns three known symbols', () => {
    const reels = spinReels(createRng(1));
    expect(reels).toHaveLength(3);
    for (const s of reels) expect(SLOT_SYMBOLS).toContain(s);
  });

  test('chances of a win: 5x and 10x 5% together, 20x and 50x 1% together, jackpot 0.2%', () => {
    const chance = (...symbols) => symbols.reduce((sum, s) => sum + SLOT_CHANCES[s], 0);
    expect(chance('led', 'fan', 'drive')).toBeCloseTo(0.05, 10);
    expect(chance('ram', 'cpu')).toBeCloseTo(0.01, 10);
    expect(chance('screw')).toBe(0.002);
  });

  test('spins really come out like that', () => {
    const SPINS = 200_000;
    const rng = createRng(99);
    const wins = Object.fromEntries(SLOT_SYMBOLS.map((s) => [s, 0]));
    for (let i = 0; i < SPINS; i += 1) {
      const [a, b, c] = spinReels(rng);
      if (a === b && b === c) wins[a] += 1;
    }
    const share = (...symbols) => symbols.reduce((sum, s) => sum + wins[s], 0) / SPINS;
    expect(share('led', 'fan', 'drive')).toBeCloseTo(0.05, 2);
    expect(Math.abs(share('ram', 'cpu') - 0.01)).toBeLessThan(0.001);
    expect(Math.abs(share('screw') - 0.002)).toBeLessThan(0.0005);
  });

  test('a loss is never staged: matching pairs come up as often as the parts themselves allow', () => {
    const SPINS = 200_000;
    const rng = createRng(7);
    const share = (s) => SLOT_WEIGHTS[s] / 100;
    const sum = (power) => SLOT_SYMBOLS.reduce((total, s) => total + share(s) ** power, 0);
    const expected = (sum(2) - sum(3)) / (1 - sum(3)); // the first two match, given that all three do not
    let losses = 0;
    let pairs = 0;
    for (let i = 0; i < SPINS; i += 1) {
      const [a, b, c] = spinReels(rng);
      if (a === b && b === c) continue;
      losses += 1;
      if (a === b) pairs += 1;
    }
    expect(Math.abs(pairs / losses - expected)).toBeLessThan(0.005);
  });

  test('the average payback of a bet', () => {
    expect(expectedSlotReturn()).toBeCloseTo(1.25, 10);
  });
});

describe('blackjack', () => {
  test('a deck has 52 unique cards', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((c) => c.rank + c.suit)).size).toBe(52);
  });

  test('shuffle is deterministic per seed and keeps every card', () => {
    const deck = createDeck();
    const a = shuffle(deck, createRng(7));
    expect(a).toEqual(shuffle(deck, createRng(7)));
    expect(a).not.toEqual(deck);
    expect(deck).toEqual(createDeck()); // input untouched
    expect(new Set(a.map((c) => c.rank + c.suit)).size).toBe(52);
  });

  test('hand values', () => {
    expect(handValue(hand('A', 'K'))).toEqual({ total: 21, soft: true });
    expect(handValue(hand('A', 'A', '9')).total).toBe(21);
    expect(handValue(hand('K', 'Q', '5')).total).toBe(25);
    expect(handValue(hand('A', '9', 'K'))).toEqual({ total: 20, soft: false });
    expect(isBlackjack(hand('A', 'Q'))).toBe(true);
    expect(isBlackjack(hand('7', '7', '7'))).toBe(false);
  });

  test('dealer stands on soft 17 and draws below 17', () => {
    const deck = hand('5', '9');
    expect(dealerPlay(hand('A', '6'), deck).hand).toHaveLength(2);
    const drawn = dealerPlay(hand('10', '2'), deck);
    expect(drawn.hand.map((c) => c.rank)).toEqual(['10', '2', '5']);
    expect(drawn.deck.map((c) => c.rank)).toEqual(['9']);
  });

  test.each([
    ['bust', hand('K', 'Q', '5'), hand('10', '7'), 0],
    ['blackjack vs 20', hand('A', 'K'), hand('10', 'Q'), 25],
    ['both blackjack', hand('A', 'K'), hand('A', 'Q'), 10],
    ['20 vs dealer bust', hand('10', 'Q'), hand('10', '6', '9'), 20],
    ['push 18', hand('10', '8'), hand('9', '9'), 10],
    ['17 vs 19', hand('10', '7'), hand('10', '9'), 0],
    ['dealer blackjack vs 21 in three', hand('7', '7', '7'), hand('A', 'K'), 0],
  ])('settle: %s', (_name, player, dealer, expected) => {
    expect(settle(player, dealer, 10)).toBe(expected);
  });
});

describe('roulette', () => {
  test('colours', () => {
    expect(colorOf(0)).toBe('green');
    expect(colorOf(1)).toBe('red');
    expect(colorOf(2)).toBe('black');
    expect(colorOf(36)).toBe('red');
  });

  test.each([
    [{ type: 'number', value: 7 }, 7, 360],
    [{ type: 'number', value: 7 }, 8, 0],
    [{ type: 'red' }, 1, 20],
    [{ type: 'red' }, 0, 0],
    [{ type: 'black' }, 2, 20],
    [{ type: 'odd' }, 0, 0],
    [{ type: 'even' }, 0, 0],
    [{ type: 'even' }, 4, 20],
    [{ type: 'low' }, 18, 20],
    [{ type: 'high' }, 18, 0],
    [{ type: 'high' }, 19, 20],
  ])('%j on %d with 10 pays %d', (bet, result, expected) => {
    expect(roulettePayout(bet, result, 10)).toBe(expected);
  });

  test('a table of bets pays the sum of its bets', () => {
    const table = [
      { type: 'red', amount: 10 },
      { type: 'black', amount: 50 },
      { type: 'number', value: 7, amount: 5 },
      { type: 'number', value: 8, amount: 5 },
    ];
    expect(tablePayout(table, 7)).toBe(20 + 180); // 7 is red
    expect(tablePayout(table, 0)).toBe(0);
    expect(tablePayout([], 7)).toBe(0);
  });

  test('wheel lands on 0..36', () => {
    const rng = createRng(3);
    for (let i = 0; i < 50; i += 1) {
      const n = spinWheel(rng);
      expect(Number.isInteger(n) && n >= 0 && n <= 36).toBe(true);
    }
  });
});

describe('roulette wheel layout', () => {
  test('the European wheel holds every number once, starting at 0', () => {
    expect(WHEEL_ORDER).toHaveLength(37);
    expect(new Set(WHEEL_ORDER).size).toBe(37);
    expect([...WHEEL_ORDER].sort((a, b) => a - b)).toEqual(Array.from({ length: 37 }, (_, i) => i));
    expect(WHEEL_ORDER.slice(0, 4)).toEqual([0, 32, 15, 19]);
  });

  test('each number has its pocket angle on the wheel', () => {
    expect(pocketAngle(0)).toBe(0);
    expect(pocketAngle(32)).toBeCloseTo(360 / 37);
    expect(pocketAngle(26)).toBeCloseTo((36 * 360) / 37);
  });
});

describe('roulette ball path', () => {
  const geometry = { track: 86, rest: 64 };
  const relative = (pos) => (((pos.ball - pos.wheel) % 360) + 360) % 360;

  test.each([0, 19, 26, 32])('the ball rolls into pocket %d by itself (no teleport needed)', (result) => {
    const plan = planBallPath({ result, start: { wheel: 40, ball: 300 }, rng: createRng(result + 1), ...geometry });
    const end = ballPosition(plan, 1);
    expect(relative(end)).toBeCloseTo(pocketAngle(result), 6);
    expect(end.r).toBeCloseTo(geometry.rest, 6);
  });

  test('it starts on the outer track where the last spin left it', () => {
    const plan = planBallPath({ result: 7, start: { wheel: 40, ball: 300 }, rng: createRng(2), ...geometry });
    const start = ballPosition(plan, 0);
    expect(start.wheel).toBeCloseTo(40);
    expect(start.ball).toBeCloseTo(300);
    expect(start.r).toBeCloseTo(geometry.track);
  });

  test('once caught it rides with the wheel: the last 15% keeps the pocket', () => {
    const plan = planBallPath({ result: 7, start: { wheel: 0, ball: 0 }, rng: createRng(3), ...geometry });
    for (const t of [0.86, 0.9, 0.95]) expect(relative(ballPosition(plan, t))).toBeCloseTo(pocketAngle(7), 6);
  });

  test('the ball never leaves the wheel, even mid-bounce', () => {
    const plan = planBallPath({ result: 12, start: { wheel: 0, ball: 0 }, rng: createRng(4), ...geometry });
    for (let i = 0; i <= 100; i += 1) {
      const { r } = ballPosition(plan, i / 100);
      expect(r).toBeGreaterThanOrEqual(geometry.rest - 0.001);
      expect(r).toBeLessThanOrEqual(geometry.track + 0.001);
    }
  });
});

describe('JozefPay gateway', () => {
  test('connecting takes a random 5 to 15 seconds', () => {
    expect(connectDelay(() => 0)).toBe(5000);
    expect(connectDelay(() => 0.999999)).toBe(15000);
    const rng = createRng(8);
    for (let i = 0; i < 50; i += 1) {
      const ms = connectDelay(rng);
      expect(ms >= 5000 && ms <= 15000).toBe(true);
    }
  });

  test.each([
    ['5000', 5000],
    [' 42 ', 42],
    ['', NaN],
    ['0', NaN],
    ['-5', NaN],
    ['1.5', NaN],
    ['abc', NaN],
  ])('parseAmount(%j) is %s', (raw, expected) => {
    expect(parseAmount(raw)).toBe(expected);
  });

  test('money is shown with thousands separators and cents', () => {
    expect(formatMoney(100000)).toBe('€100,000.00');
    expect(formatMoney(5)).toBe('€5.00');
  });
});

describe('money format per language', () => {
  test('Slovak puts the euro sign after, with a space and decimal comma', () => {
    expect(formatMoney(100000, 'sk')).toBe('100 000,00 €'); // no-break spaces
    expect(formatMoney(5, 'sk')).toBe('5,00 €');
    expect(formatMoney(100000)).toBe('€100,000.00'); // English stays the default
  });
});

describe('blackjack split', () => {
  test('a 20 made of two ten-value cards can be split', () => {
    expect(canSplit(hand('K', 'Q'))).toBe(true);
    expect(canSplit(hand('10', 'J'))).toBe(true);
    expect(canSplit(hand('A', '9'))).toBe(false); // 20, but not two tens
    expect(canSplit(hand('9', '9'))).toBe(false);
    expect(canSplit(hand('K', 'Q', 'A'))).toBe(false);
  });

  test('21 on a split hand pays like a normal win, not 3:2', () => {
    expect(settle(hand('K', 'A'), hand('10', '7'), 10, { split: true })).toBe(20);
    expect(settle(hand('K', 'A'), hand('10', '7'), 10)).toBe(25);
  });
});

describe('coin flip', () => {
  test('heads below 0.5, tails from 0.5', () => {
    expect(flipCoin(() => 0)).toBe('heads');
    expect(flipCoin(() => 0.4999)).toBe('heads');
    expect(flipCoin(() => 0.5)).toBe('tails');
  });

  test('a fair coin over many flips', () => {
    const rng = createRng(77);
    let heads = 0;
    for (let i = 0; i < 10000; i += 1) if (flipCoin(rng) === 'heads') heads += 1;
    expect(heads / 10000).toBeGreaterThan(0.47);
    expect(heads / 10000).toBeLessThan(0.53);
  });
});
