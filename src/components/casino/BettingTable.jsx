import { colorOf } from '../../lib/casino/roulette.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

const NUMBERS = Array.from({ length: 37 }, (_, n) => ({ key: `n${n}`, type: 'number', value: n }));
const OUTSIDE = ['red', 'black', 'even', 'odd', 'low', 'high'].map((type) => ({ key: type, type }));

// 1500 -> 1.5k, so the amount fits on a chip lying on the table.
const short = (n) => (n < 1000 ? n : `${Math.floor(n / 100) / 10}k`);

// Tap a field to put the picked chip on it. `bets` is { [key]: { type, value, amount } }.
export default function BettingTable({ bets, result, onPlace, disabled }) {
  const { t } = useLang();
  const field = (spot, label, className, color) => {
    const amount = bets[spot.key]?.amount;
    return (
      <button
        key={spot.key}
        type="button"
        className={`${styles.spot} ${className}`}
        data-color={color}
        data-hit={(spot.type === 'number' && spot.value === result) || undefined}
        aria-label={amount ? `${label}, ${t('casino.bet')} ${amount}` : label}
        disabled={disabled}
        onClick={() => onPlace(spot)}
      >
        {label}
        {amount && <span className={styles.placed}>{short(amount)}</span>}
      </button>
    );
  };

  return (
    <div className={styles.table} role="group" aria-label={t('casino.roulette.betOn')}>
      {NUMBERS.map((spot) => field(spot, String(spot.value), spot.value === 0 ? styles.zero : '', colorOf(spot.value)))}
      {OUTSIDE.map((spot) =>
        field(spot, t(`casino.roulette.types.${spot.type}`), styles.outside, spot.type === 'red' || spot.type === 'black' ? spot.type : undefined),
      )}
    </div>
  );
}
