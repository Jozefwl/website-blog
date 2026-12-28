// Chance that a spin shows three of a kind: 5x and 10x together 5%, 20x and 50x together 1%,
// the jackpot 0.2%. On average a spin pays back 1.25x the bet, more than half of that is the jackpot.
export const SLOT_CHANCES = { led: 0.027, fan: 0.018, drive: 0.005, ram: 0.0075, cpu: 0.0025, screw: 0.002 };

// How common each part is on a reel when the spin loses, out of 100.
export const SLOT_WEIGHTS = { led: 32, fan: 27, drive: 20, ram: 12, cpu: 7, screw: 2 };
export const SLOT_SYMBOLS = Object.keys(SLOT_WEIGHTS);

// Only three of a kind pays. Listed in legend order (best first).
export const SLOT_PAYTABLE = [
  { symbol: 'screw', multiplier: 350, jackpot: true },
  { symbol: 'cpu', multiplier: 50 },
  { symbol: 'ram', multiplier: 20 },
  { symbol: 'drive', multiplier: 10 },
  { symbol: 'fan', multiplier: 5 },
  { symbol: 'led', multiplier: 5 },
];
const MULTIPLIER = Object.fromEntries(SLOT_PAYTABLE.map((row) => [row.symbol, row.multiplier]));
const TOTAL_WEIGHT = SLOT_SYMBOLS.reduce((sum, s) => sum + SLOT_WEIGHTS[s], 0);

export function pickSymbol(rng) {
  let roll = rng() * TOTAL_WEIGHT;
  for (const symbol of SLOT_SYMBOLS) {
    roll -= SLOT_WEIGHTS[symbol];
    if (roll < 0) return symbol;
  }
  return SLOT_SYMBOLS[SLOT_SYMBOLS.length - 1];
}

// Every losing line with its share. They come up exactly as three independent reels would show them,
// so near misses are not more common than the parts themselves make them.
const LOSING_LINES = SLOT_SYMBOLS.flatMap((a) => SLOT_SYMBOLS.flatMap((b) => SLOT_SYMBOLS.map((c) => [a, b, c])))
  .filter(([a, b, c]) => !(a === b && b === c))
  .map((line) => ({ line, weight: line.reduce((product, s) => product * SLOT_WEIGHTS[s], 1) }));
const LOSING_WEIGHT = LOSING_LINES.reduce((sum, { weight }) => sum + weight, 0);

// First whether the spin wins and with what, then which losing line it shows.
export function spinReels(rng) {
  let roll = rng();
  for (const symbol of SLOT_SYMBOLS) {
    roll -= SLOT_CHANCES[symbol];
    if (roll < 0) return [symbol, symbol, symbol];
  }
  let rest = rng() * LOSING_WEIGHT;
  for (const { line, weight } of LOSING_LINES) {
    rest -= weight;
    if (rest < 0) return [...line];
  }
  return [...LOSING_LINES.at(-1).line];
}

// Total credited back for a spin (0 = lost the bet).
export function slotPayout([a, b, c], bet) {
  return a === b && b === c ? bet * (MULTIPLIER[a] ?? 0) : 0;
}

// Average amount paid back per chip bet.
export function expectedSlotReturn() {
  return SLOT_SYMBOLS.reduce((sum, s) => sum + SLOT_CHANCES[s] * MULTIPLIER[s], 0);
}
