import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { colorOf } from '../../lib/casino/roulette.js';
import { MAX_BET, canBet, stakeOf } from '../../lib/casino/stake.js';
import BetChips from './BetChips.jsx';
import BettingTable from './BettingTable.jsx';
import RouletteWheel from './RouletteWheel.jsx';
import DoubleOrNothing from './DoubleOrNothing.jsx';
import useRound from './useRound.js';
import { winSize } from '../../lib/casino/wins.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

const WHEEL_MS = 5000;

// European wheel: a number pays 35:1, outside bets pay 1:1, zero loses every outside bet.
// Bets are only placed on the table; the chips are taken on Spin. They stay for the next spin.
export default function Roulette({ bet, setBet, chips, act, reveal, onWin, offer, onAcceptOffer, onDeclineOffer }) {
  const reduceMotion = useReducedMotion();
  const { t } = useLang();
  const [bets, setBets] = useState({}); // { [field]: { type, value, amount } }
  const [spin, setSpin] = useState(null);
  const [settled, setSettled] = useState(true);
  const wheelRef = useRef(null);
  const round = useRound(act, reveal);
  const wheelTimer = useRef(null);
  const [last, setLast] = useState(null);
  const [message, setMessage] = useState({ key: 'casino.roulette.intro' });
  const placed = Object.values(bets);
  const total = placed.reduce((sum, { amount }) => sum + amount, 0);
  const left = Math.max(0, Math.min(chips, MAX_BET) - total); // chips that are not on the table yet

  useEffect(() => () => clearTimeout(wheelTimer.current), []);

  function place({ key, type, value }) {
    const amount = stakeOf(bet, left);
    if (amount === 0 || amount > left) return;
    setBets({ ...bets, [key]: { type, value, amount: (bets[key]?.amount ?? 0) + amount } });
  }

  function settle({ number, returned: won }, stake) {
    round.finish();
    setLast(number);
    setSettled(true);
    setMessage(won > 0 ? { key: 'casino.plusChips', vars: { count: won }, win: won > stake } : { key: 'casino.roulette.lose' });
    onWin(won - stake, winSize({ returned: won, stake }));
  }

  async function play() {
    if (!settled || !canBet(total, chips)) return;
    setSettled(false);
    setMessage({ key: 'casino.roulette.noMoreBets' });
    const answer = await round.play('/roulette', { bets: placed }, total);
    if (!answer) {
      setSettled(true);
      setMessage({ key: 'casino.roulette.intro' });
      return;
    }
    setSpin({ result: answer.result.number, durationMs: reduceMotion ? 0 : WHEEL_MS });
    if (reduceMotion) {
      settle(answer.result, total);
      return;
    }
    // On a phone the wheel is above the table: bring it back into view.
    wheelRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    wheelTimer.current = setTimeout(() => settle(answer.result, total), WHEEL_MS);
  }

  return (
    <section className={styles.panel} aria-labelledby="roulette-title">
      <h2 id="roulette-title" className={styles.title}>
        {t('casino.roulette.title')}
      </h2>
      <BetChips value={bet} onChange={setBet} balance={left} disabled={!settled} />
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
      <p className={styles.atStake} aria-live="polite">
        {total > 0 && t('casino.double.stake', { amount: total })}
      </p>
      <div className={styles.controls}>
        <button type="button" className={styles.button} onClick={play} disabled={!settled || !canBet(total, chips)}>
          {t(settled ? 'casino.slots.spin' : 'casino.slots.spinning')}
        </button>
        <button type="button" className={`${styles.button} ${styles.alt}`} onClick={() => setBets({})} disabled={!settled || total === 0}>
          {t('casino.roulette.clear')}
        </button>
      </div>
    </section>
  );
}
