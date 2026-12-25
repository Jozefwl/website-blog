import { CHIP_VALUES, stakeOf } from '../../lib/casino/stake.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

// The bet, on top of every game: tap a chip. Chips worth more than `balance` stay tappable but look faded, and the game
// keeps its play button off while one of them is picked.
export default function BetChips({ value, onChange, balance, disabled = false }) {
  const { t } = useLang();
  return (
    <div className={styles.bet}>
      <p className={styles.betNow} aria-live="polite">
        {t('casino.bet')} <strong>{value === 'all' ? t('casino.allIn') : value}</strong>
      </p>
      <div className={styles.chips} role="group" aria-label={t('casino.bet')}>
        {CHIP_VALUES.map((chip) => {
          const stake = stakeOf(chip, balance);
          return (
            <button
              key={chip}
              type="button"
              className={styles.chip}
              data-chip={chip}
              data-short={stake === 0 || stake > balance || undefined}
              aria-pressed={chip === value}
              disabled={disabled}
              onClick={() => onChange(chip)}
            >
              {chip === 'all' ? t('casino.allIn') : chip}
            </button>
          );
        })}
      </div>
    </div>
  );
}
