const UNITS = [
  [1e12, 'T'],
  [1e9, 'G'],
  [1e6, 'M'],
  [1e3, 'k'],
];

// +9 999, −98k, +1.5M: short enough for two lists side by side on a phone.
export function formatScore(score, lang = 'en') {
  const size = Math.abs(score);
  const sign = score > 0 ? '+' : score < 0 ? '−' : '';
  const [value, unit] = size < 10_000 ? [1, ''] : UNITS.find(([limit]) => size >= limit);
  const digits = String(Math.floor((size / value) * 10) / 10).replace('.', lang === 'sk' ? ',' : '.');
  return sign + digits.replace(/\B(?=(\d{3})+$)/g, '\u00a0') + unit;
}
