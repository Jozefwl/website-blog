const BIG_WIN = 30; // times the bet

// Which confetti a win gets. `returned` is everything credited back, `stake` everything bet.
export function winSize({ returned, stake, jackpot = false, natural = false }) {
  if (jackpot) return 'jackpot';
  return natural || returned >= stake * BIG_WIN ? 'big' : 'small';
}
