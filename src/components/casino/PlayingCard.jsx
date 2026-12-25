import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

const isRed = (suit) => suit === '♥' || suit === '♦';

// Flies in when it first appears, `delay` ms late. The dealer's hidden card (`hole`) also has a
// back and turns over once `faceDown` goes away; until then its face is not in the page at all.
export default function PlayingCard({ rank, suit, delay = 0, hole = false, faceDown = false }) {
  const { t } = useLang();
  return (
    <span className={styles.slot}>
      <span
        className={styles.card}
        style={{ animationDelay: `${delay}ms` }}
        role="img"
        aria-label={faceDown ? t('casino.blackjack.hiddenCard') : `${rank}${suit}`}
      >
        <span className={faceDown ? `${styles.flip} ${styles.faceDown}` : styles.flip}>
          {!faceDown && (
            <span className={isRed(suit) ? `${styles.front} ${styles.red}` : styles.front}>
              <b>{rank}</b>
              <i>{suit}</i>
              <span className={styles.pip}>{suit}</span>
            </span>
          )}
          {hole && <span className={styles.rear} />}
        </span>
      </span>
    </span>
  );
}
