import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { SLOT_PAYTABLE, pickSymbol } from '../../lib/casino/slots.js';
import { canBet, stakeOf } from '../../lib/casino/stake.js';
import BetChips from './BetChips.jsx';
import SlotSymbol, { SymbolDefs } from './SlotSymbols.jsx';
import DoubleOrNothing from './DoubleOrNothing.jsx';
import useRound from './useRound.js';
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

export default function Slots({ bet, setBet, chips, act, reveal, onWin, offer, onAcceptOffer, onDeclineOffer }) {
  const reduceMotion = useReducedMotion();
  const { t } = useLang();
  const [columns, setColumns] = useState(() => ['cpu', 'ram', 'drive'].map(columnFor));
  const [waiting, setWaiting] = useState(false); // for the server
  const [strips, setStrips] = useState(null); // while spinning: new column, filler, old column
  const [suspense, setSuspense] = useState(false);
  const [message, setMessage] = useState({ key: 'casino.slots.intro' });
  const round = useRound(act, reveal);
  const busy = useRef(false); // from the press until the reels stand still
  const reelTimer = useRef(null);
  const amount = stakeOf(bet, chips);
  const [auto, setAuto] = useState(false);
  const autoRef = useRef(false);
  const autoTimer = useRef(null);
  const spinRef = useRef(null);

  const stopAuto = () => {
    autoRef.current = false;
    clearTimeout(autoTimer.current);
    setAuto(false);
  };

  useEffect(
    () => () => {
      autoRef.current = false;
      clearTimeout(autoTimer.current);
      clearTimeout(reelTimer.current);
    },
    [],
  );

  function settle({ symbols, returned: won }, next, stake) {
    busy.current = false;
    round.finish();
    setColumns(next);
    setStrips(null);
    setMessage(won > 0 ? { key: 'casino.plusChips', vars: { count: won }, win: true } : { key: 'casino.slots.lose' });
    onWin(won - stake, winSize({ returned: won, stake, jackpot: symbols[0] === 'screw' }));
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
    if (busy.current || !canBet(amount, chips)) return false;
    busy.current = true;
    setWaiting(true);
    setMessage({ key: 'casino.slots.spinning' });
    round.play('/slots', { bet: amount }, amount).then((answer) => {
      setWaiting(false);
      if (answer) roll(answer.result, amount);
      else {
        busy.current = false;
        setMessage({ key: 'casino.slots.intro' });
        stopAuto();
      }
    });
    return true;
  }

  function roll(result, stake) {
    const { symbols } = result;
    const next = symbols.map(columnFor);
    const tense = symbols[0] === symbols[1];
    if (reduceMotion) {
      settle(result, next, stake);
      return;
    }
    setSuspense(tense);
    setStrips(next.map((column, i) => [...column, ...filler(14 + i * 6 + (tense && i === 2 ? 14 : 0)), ...columns[i]]));
    reelTimer.current = setTimeout(() => settle(result, next, stake), reelMs(2, tense) + SETTLE_MS);
  }
  spinRef.current = spin;

  function toggleAuto() {
    if (autoRef.current) {
      stopAuto();
      return;
    }
    autoRef.current = true;
    setAuto(true);
    if (!busy.current && !spin()) stopAuto();
  }

  const rolling = strips !== null;
  const spinning = waiting || rolling;
  const symbolName = (symbol) => t(`casino.slots.symbols.${symbol}`);

  return (
    <section className={styles.panel} aria-labelledby="slots-title">
      <h2 id="slots-title" className={styles.title}>
        {t('casino.slots.title')}
      </h2>
      <BetChips value={bet} onChange={setBet} balance={chips} disabled={auto || spinning} />
      <SymbolDefs />
      <div className={`${styles.window} ${message.win ? styles.won : ''} ${rolling && suspense ? styles.suspense : ''}`} aria-busy={spinning}>
        {columns.map((column, i) => (
          <div key={i} className={styles.reel}>
            <div
              key={rolling ? 'rolling' : 'still'}
              className={rolling ? `${styles.strip} ${styles.rolling}` : styles.strip}
              style={rolling ? { '--steps': strips[i].length - 3, animationDuration: `${reelMs(i, suspense)}ms` } : undefined}
            >
              {(rolling ? strips[i] : column).map((symbol, row) => (
                <span key={row} className={styles.cell}>
                  <SlotSymbol id={symbol} label={!rolling && row === 1 ? symbolName(symbol) : undefined} />
                </span>
              ))}
            </div>
          </div>
        ))}
        <span className={styles.payline} aria-hidden="true" />
      </div>
      <div className={styles.controls}>
        <button type="button" className={styles.button} onClick={spin} disabled={auto || spinning || !canBet(amount, chips)}>
          {t(spinning ? 'casino.slots.spinning' : 'casino.slots.spin')}
        </button>
        <button
          type="button"
          className={`${styles.button} ${auto ? styles.on : styles.alt}`}
          aria-pressed={auto}
          onClick={toggleAuto}
          disabled={!auto && !canBet(amount, chips)}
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
