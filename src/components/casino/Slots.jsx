import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { SLOT_PAYTABLE, SLOT_SYMBOLS, slotPayout, spinReels } from '../../lib/casino/slots.js';
import { stakeOf } from '../../lib/casino/stake.js';
import BetChips from './BetChips.jsx';
import DoubleOrNothing from './DoubleOrNothing.jsx';
import usePendingWin from './usePendingWin.js';
import { winSize } from '../../lib/casino/wins.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

export const SYMBOL_LOOK = {
  cpu: { glyph: '▣', color: '#4f7cff' },
  ram: { glyph: '▤', color: '#22c55e' },
  drive: { glyph: '◫', color: '#f59e0b' },
  led: { glyph: '●', color: '#ef4444' },
  fan: { glyph: '✻', color: '#22d3ee' },
  screw: { glyph: '⊕', color: '#facc15' },
};

// Reel i stops after REEL_BASE_S + i * REEL_STAGGER_S; the win is paid when the last one stops.
const REEL_BASE_S = 1.1;
const REEL_STAGGER_S = 0.4;
const STRIP_LENGTH = 14;
const SPIN_MS = (REEL_BASE_S + 2 * REEL_STAGGER_S) * 1000 + 100;
// Autospin: a short breather between spins; a win switches it off.
const AUTO_GAP_MS = 400;

function Symbol({ symbol }) {
  const { t } = useLang();
  const look = SYMBOL_LOOK[symbol];
  return (
    <span className={styles.cell} style={{ '--sym': look.color }}>
      <span className={styles.glyph} aria-hidden="true">
        {look.glyph}
      </span>
      <span className={styles.symLabel}>{t(`casino.slots.symbols.${symbol}`)}</span>
    </span>
  );
}

// A visual strip that scrolls from the old symbol to the new one. Filler is decoration only,
// so it uses Math.random and never touches the game's RNG.
const makeStrip = (from, to) => [
  from,
  ...Array.from({ length: STRIP_LENGTH - 2 }, () => SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)]),
  to,
];

export default function Slots({ chips, rng, onChange, onWin = () => {}, onRoundStart = () => {}, offer, onAcceptOffer, onDeclineOffer }) {
  const reduceMotion = useReducedMotion();
  const { t } = useLang();
  const [bet, setBet] = useState(10);
  const [reels, setReels] = useState(['cpu', 'ram', 'drive']);
  const [strips, setStrips] = useState(null);
  const [message, setMessage] = useState({ key: 'casino.slots.intro' });
  const pending = usePendingWin(chips, onChange);
  const amount = stakeOf(bet, chips.get());
  const [auto, setAuto] = useState(false);
  const autoRef = useRef(false);
  const autoTimer = useRef(null);
  const spinRef = useRef(null);

  const stopAuto = () => {
    autoRef.current = false;
    clearTimeout(autoTimer.current);
    setAuto(false);
  };

  useEffect(() => () => clearTimeout(autoTimer.current), []);

  function settle(result, won, stake) {
    pending.current = null;
    chips.give(won);
    setReels(result);
    setStrips(null);
    setMessage(won > 0 ? { key: 'casino.plusChips', vars: { count: won }, win: true } : { key: 'casino.slots.lose' });
    onChange();
    onWin(won - stake, winSize({ returned: won, stake, jackpot: result[0] === 'screw' }));
    if (autoRef.current && won > 0) stopAuto(); // a win ends autospin
    else if (autoRef.current) {
      autoTimer.current = setTimeout(() => {
        if (!autoRef.current) return;
        if (!spinRef.current()) stopAuto(); // can't afford the next spin
      }, AUTO_GAP_MS);
    }
  }

  // Returns false when the spin could not start (not enough chips, or reels still turning).
  function spin() {
    if (pending.current || !chips.take(amount)) return false;
    onRoundStart();
    const result = spinReels(rng);
    const won = slotPayout(result, amount);
    onChange();
    if (reduceMotion) {
      settle(result, won, amount);
      return true;
    }
    setStrips(result.map((symbol, i) => makeStrip(reels[i], symbol)));
    setMessage({ key: 'casino.slots.spinning' });
    pending.current = { won, timer: setTimeout(() => settle(result, won, amount), SPIN_MS) };
    return true;
  }
  spinRef.current = spin;

  function toggleAuto() {
    if (autoRef.current) {
      stopAuto();
      return;
    }
    autoRef.current = true;
    setAuto(true);
    if (!pending.current && !spin()) stopAuto();
  }

  const spinning = strips !== null;

  return (
    <section className={styles.panel} aria-labelledby="slots-title">
      <h2 id="slots-title" className={styles.title}>
        {t('casino.slots.title')}
      </h2>
      <div className={styles.reels} aria-busy={spinning}>
        {reels.map((symbol, i) => (
          <span key={i} className={styles.reel}>
            {spinning ? (
              <span
                className={styles.strip}
                style={{
                  '--steps': STRIP_LENGTH - 1,
                  animationDuration: `${REEL_BASE_S + i * REEL_STAGGER_S}s`,
                }}
              >
                {strips[i].map((s, j) => (
                  <Symbol key={j} symbol={s} />
                ))}
              </span>
            ) : (
              <Symbol symbol={symbol} />
            )}
          </span>
        ))}
      </div>
      <BetChips value={bet} onChange={setBet} balance={chips.get()} disabled={auto || spinning} />
      <div className={styles.controls}>
        <button type="button" className={styles.button} onClick={spin} disabled={auto || spinning || !chips.canBet(amount)}>
          {t(spinning ? 'casino.slots.spinning' : 'casino.slots.spin')}
        </button>
        <button
          type="button"
          className={`${styles.button} ${auto ? styles.on : ''}`}
          aria-pressed={auto}
          onClick={toggleAuto}
          disabled={!auto && !chips.canBet(amount)}
        >
          {t('casino.slots.auto')}
        </button>
      </div>
      <p className={message.win ? `${styles.message} ${styles.win}` : styles.message} aria-live="polite">{t(message.key, message.vars)}</p>
      {offer && (
        <DoubleOrNothing
          onAccept={() => {
            stopAuto(); // gambling the win stops autospin
            onAcceptOffer();
          }}
          onDecline={onDeclineOffer}
        />
      )}

      <table className={styles.paytable} aria-label={t('casino.slots.payouts')}>
        <tbody>
          {SLOT_PAYTABLE.map(({ symbol, multiplier, jackpot }) => (
            <tr key={symbol} className={jackpot ? styles.jackpotRow : undefined}>
              <td className={styles.payGlyphs} style={{ '--sym': SYMBOL_LOOK[symbol].color }} aria-label={t('casino.slots.threeOf', { symbol: t(`casino.slots.symbols.${symbol}`) })}>
                {SYMBOL_LOOK[symbol].glyph.repeat(3)}
              </td>
              <td>{t(`casino.slots.symbols.${symbol}`)}</td>
              <td className={styles.payX}>
                {multiplier}x{jackpot && <span className={styles.jackpotTag}> {t('casino.slots.jackpot')}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
