import { useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { colorOf, spinWheel, tablePayout } from '../../lib/casino/roulette.js';
import { stakeOf } from '../../lib/casino/stake.js';
import BetChips from './BetChips.jsx';
import BettingTable from './BettingTable.jsx';
import RouletteWheel from './RouletteWheel.jsx';
import DoubleOrNothing from './DoubleOrNothing.jsx';
import usePendingWin from './usePendingWin.js';
import { winSize } from '../../lib/casino/wins.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

const WHEEL_MS = 5000;

// European wheel: a number pays 35:1, outside bets pay 1:1, zero loses every outside bet.
// Bets are only placed on the table; the chips are taken on Spin. They stay for the next spin.
export default function Roulette({ chips, rng, onChange, onWin = () => {}, onRoundStart = () => {}, offer, onAcceptOffer, onDeclineOffer }) {
  const reduceMotion = useReducedMotion();
  const { t } = useLang();
  const [chip, setChip] = useState(10);
  const [bets, setBets] = useState({}); // { [field]: { type, value, amount } }
  const [spin, setSpin] = useState(null);
  const [settled, setSettled] = useState(true);
  const wheelRef = useRef(null);
  const pending = usePendingWin(chips, onChange);
  const [last, setLast] = useState(null);
  const [message, setMessage] = useState({ key: 'casino.roulette.intro' });
  const placed = Object.values(bets);
  const total = placed.reduce((sum, bet) => sum + bet.amount, 0);
  const left = Math.max(0, chips.get() - total); // chips that are not on the table yet

  function place({ key, type, value }) {
    const amount = stakeOf(chip, left);
    if (amount === 0 || amount > left) return;
    setBets({ ...bets, [key]: { type, value, amount: (bets[key]?.amount ?? 0) + amount } });
  }

  function settle(result, won, stake) {
    pending.current = null;
    chips.give(won);
    setLast(result);
    setSettled(true);
    setMessage(won > 0 ? { key: 'casino.plusChips', vars: { count: won }, win: won > stake } : { key: 'casino.roulette.lose' });
    onChange();
    onWin(won - stake, winSize({ returned: won, stake }));
  }

  function play() {
    if (!settled || !chips.take(total)) return;
    onRoundStart();
    const result = spinWheel(rng);
    const won = tablePayout(placed, result);
    onChange();
    setSpin({ result, durationMs: reduceMotion ? 0 : WHEEL_MS });
    if (reduceMotion) {
      settle(result, won, total);
      return;
    }
    setSettled(false);
    // On a phone the wheel is above the table: bring it back into view.
    wheelRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    setMessage({ key: 'casino.roulette.noMoreBets' });
    pending.current = { won, timer: setTimeout(() => settle(result, won, total), WHEEL_MS) };
  }

  return (
    <section className={styles.panel} aria-labelledby="roulette-title">
      <h2 id="roulette-title" className={styles.title}>
        {t('casino.roulette.title')}
      </h2>
      <div className={styles.roulette}>
        <div ref={wheelRef} className={styles.wheelSide}>
          <RouletteWheel spin={spin} settled={settled} label={t('casino.roulette.wheel')} />
          <p className={styles.lastSpin} aria-live="polite">
            {t('casino.roulette.lastSpin')}{' '}
            {last == null ? (
              '—'
            ) : (
              <span className={styles.result} data-color={colorOf(last)}>
                {last}
              </span>
            )}
          </p>
        </div>
        <BettingTable bets={bets} result={settled ? last : null} onPlace={place} disabled={!settled} />
      </div>
      <p className={message.win ? `${styles.message} ${styles.win}` : styles.message} aria-live="polite">
        {t(message.key, message.vars)}
      </p>
      {offer && <DoubleOrNothing onAccept={onAcceptOffer} onDecline={onDeclineOffer} />}
      <BetChips value={chip} onChange={setChip} balance={left} disabled={!settled} />
      <p className={styles.atStake} aria-live="polite">
        {total > 0 && t('casino.double.stake', { amount: total })}
      </p>
      <div className={styles.controls}>
        <button type="button" className={styles.button} onClick={play} disabled={!settled || !chips.canBet(total)}>
          {t(settled ? 'casino.slots.spin' : 'casino.slots.spinning')}
        </button>
        <button type="button" className={`${styles.button} ${styles.alt}`} onClick={() => setBets({})} disabled={!settled || total === 0}>
          {t('casino.roulette.clear')}
        </button>
      </div>
    </section>
  );
}
