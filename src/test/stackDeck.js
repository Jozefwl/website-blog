import { createDeck } from '../lib/casino/blackjack.js';

// Random numbers that make shuffle() put exactly these cards on top, e.g. ['K♠', '2♥'].
export function stackedRandoms(...top) {
  const wanted = top.map((text) => ({ rank: text.slice(0, -1), suit: text.slice(-1) }));
  const same = (a, b) => a.rank === b.rank && a.suit === b.suit;
  const target = [...wanted, ...createDeck().filter((c) => !wanted.some((w) => same(w, c)))];
  const deck = createDeck();
  const values = [];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = deck.findIndex((c) => same(c, target[i]));
    values.push((j + 0.5) / (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return values;
}
