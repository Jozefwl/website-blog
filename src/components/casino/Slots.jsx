import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { SLOT_PAYTABLE, pickSymbol, slotPayout, spinReels } from '../../lib/casino/slots.js';
import { stakeOf } from '../../lib/casino/stake.js';
import BetChips from './BetChips.jsx';
import SlotSymbol, { SymbolDefs } from './SlotSymbols.jsx';
import DoubleOrNothing from './DoubleOrNothing.jsx';
import usePendingWin from './usePendingWin.js';
import { winSize } from '../../lib/casino/wins.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

// Reel i stops after REEL_BASE_MS + i * REEL_STAGGER_MS; the win is paid when the last one stops.
// When the first two match, the third keeps you waiting. That says nothing about how it ends.
const REEL_BASE_MS = 1000;
const REEL_STAGGER_MS = 420;
const SUSPENSE_MS = 1500;
const SETTLE_MS = 100;
// Autospin: a short breather between spins; a win switches it off.
const AUTO_GAP_MS = 400;

const reelMs = (i, suspense) => REEL_BASE_MS + i * REEL_STAGGER_MS + (suspense && i === 2 ? SUSPENSE_MS : 0);

// Everything outside the middle row is decoration: it never touches the game's RNG, but it is drawn
// with the same odds, so screws don't show up next to the line more often than they should.
const filler = (count) => Array.from({ length: count }, () => pickSymbol(Math.random));
const columnFor = (symbol) => [...filler(1), symbol, ...filler(1)];

export default function Slots({ chips, rng, onChange, onWin = () => {}, onRoundStart = () => {}, offer, onAcceptOffer, onDeclineOffer }) {
  const reduceMotion = useReducedMotion();
  const { t } = useLang();
  const [bet, setBet] = useState(10);
  const [columns, setColumns] = useState(() => ['cpu', 'ram', 'drive'].map(columnFor));
  const [strips, setStrips] = useState(null); // while spinning: new column, filler, old column
  const [suspense, setSuspense] = useState(false);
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

  function settle(result, next, won, stake) {
    pending.current = null;
    chips.give(won);
    setColumns(next);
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
    const next = result.map(columnFor);
    const waiting = result[0] === result[1];
    onChange();
    if (reduceMotion) {
      settle(result, next, won, amount);
      return true;
    }
    setSuspense(waiting);
    setStrips(next.map((column, i) => [...column, ...filler(14 + i * 6 + (waiting && i === 2 ? 14 : 0)), ...columns[i]]));
    setMessage({ key: 'casino.slots.spinning' });
    pending.current = { won, timer: setTimeout(() => settle(result, next, won, amount), reelMs(2, waiting) + SETTLE_MS) };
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
  const symbolName = (symbol) => t(`casino.slots.symbols.${symbol}`);

  return (
    <section className={styles.panel} aria-labelledby="slots-title">
      <h2 id="slots-title" className={styles.title}>
        {t('casino.slots.title')}
      </h2>
      <SymbolDefs />
      <div className={`${styles.window} ${message.win ? styles.won : ''} ${spinning && suspense ? styles.suspense : ''}`} aria-busy={spinning}>
        {columns.map((column, i) => (
          <div key={i} className={styles.reel}>
            <div
              key={spinning ? 'spinning' : 'still'}
              className={spinning ? `${styles.strip} ${styles.rolling}` : styles.strip}
              style={spinning ? { '--steps': strips[i].length - 3, animationDuration: `${reelMs(i, suspense)}ms` } : undefined}
            >
              {(spinning ? strips[i] : column).map((symbol, row) => (
                <span key={row} className={styles.cell}>
                  <SlotSymbol id={symbol} label={!spinning && row === 1 ? symbolName(symbol) : undefined} />
                </span>
              ))}
            </div>
          </div>
        ))}
        <span className={styles.payline} aria-hidden="true" />
      </div>
      <BetChips value={bet} onChange={setBet} balance={chips.get()} disabled={auto || spinning} />
      <div className={styles.controls}>
        <button type="button" className={styles.button} onClick={spin} disabled={auto || spinning || !chips.canBet(amount)}>
          {t(spinning ? 'casino.slots.spinning' : 'casino.slots.spin')}
        </button>
        <button
          type="button"
          className={`${styles.button} ${auto ? styles.on : styles.alt}`}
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
              <td className={styles.payIcons} aria-label={t('casino.slots.threeOf', { symbol: symbolName(symbol) })}>
                <SlotSymbol id={symbol} />
                <SlotSymbol id={symbol} />
                <SlotSymbol id={symbol} />
              </td>
              <td>{symbolName(symbol)}</td>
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
