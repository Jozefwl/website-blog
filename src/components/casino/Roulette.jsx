import { useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { colorOf, roulettePayout, spinWheel } from '../../lib/casino/roulette.js';
import { stakeOf } from '../../lib/casino/stake.js';
import BetChips from './BetChips.jsx';
import RouletteWheel from './RouletteWheel.jsx';
import DoubleOrNothing from './DoubleOrNothing.jsx';
import usePendingWin from './usePendingWin.js';
import { winSize } from '../../lib/casino/wins.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

const WHEEL_MS = 5000;

const BET_TYPES = ['red', 'black', 'odd', 'even', 'low', 'high', 'number'];

// European wheel: a number pays 35:1, outside bets pay 1:1, zero loses every outside bet.
export default function Roulette({ chips, rng, onChange, onWin = () => {}, onRoundStart = () => {}, offer, onAcceptOffer, onDeclineOffer }) {
  const reduceMotion = useReducedMotion();
  const { t } = useLang();
  const [bet, setBet] = useState(10);
  const [spin, setSpin] = useState(null);
  const [settled, setSettled] = useState(true);
  const pending = usePendingWin(chips, onChange);
  const [type, setType] = useState('red');
  const [number, setNumber] = useState('17');
  const [last, setLast] = useState(null);
  const [message, setMessage] = useState({ key: 'casino.roulette.intro' });
  const amount = stakeOf(bet, chips.get());
  const pick = number.trim() === '' ? NaN : Number(number); // an empty field is not "0"
  const numberOk = type !== 'number' || (Number.isInteger(pick) && pick >= 0 && pick <= 36);

  function settle(result, won, stake) {
    pending.current = null;
    chips.give(won);
    setLast(result);
    setSettled(true);
    setMessage(won > 0 ? { key: 'casino.plusChips', vars: { count: won }, win: true } : { key: 'casino.roulette.lose' });
    onChange();
    onWin(won - stake, winSize({ returned: won, stake }));
  }

  function play() {
    if (!settled || !numberOk || !chips.take(amount)) return;
    onRoundStart();
    const result = spinWheel(rng);
    const won = roulettePayout({ type, value: pick }, result, amount);
    onChange();
    setSpin({ result, durationMs: reduceMotion ? 0 : WHEEL_MS });
    if (reduceMotion) {
      settle(result, won, amount);
      return;
    }
    setSettled(false);
    setMessage({ key: 'casino.roulette.noMoreBets' });
    pending.current = { won, timer: setTimeout(() => settle(result, won, amount), WHEEL_MS) };
  }

  return (
    <section className={styles.panel} aria-labelledby="roulette-title">
      <h2 id="roulette-title" className={styles.title}>
        {t('casino.roulette.title')}
      </h2>
      <RouletteWheel spin={spin} settled={settled} label={t('casino.roulette.wheel')} />
      <p aria-live="polite">
        {t('casino.roulette.lastSpin')}{' '}
        {last == null ? (
          '—'
        ) : (
          <span className={styles.ball} data-color={colorOf(last)}>
            {last}
          </span>
        )}
      </p>
      <BetChips value={bet} onChange={setBet} balance={chips.get()} disabled={!settled} />
      <div className={styles.controls}>
        <label className={styles.field}>
          {t('casino.roulette.betOn')}
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {BET_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`casino.roulette.types.${type}`)}
              </option>
            ))}
          </select>
        </label>
        {type === 'number' && (
          <label className={styles.field}>
            {t('casino.roulette.number')}
            <input type="number" min="0" max="36" step="1" value={number} onChange={(e) => setNumber(e.target.value)} />
          </label>
        )}
        <button type="button" className={styles.button} onClick={play} disabled={!settled || !numberOk || !chips.canBet(amount)}>
          {t(settled ? 'casino.slots.spin' : 'casino.slots.spinning')}
        </button>
      </div>
      <p className={message.win ? `${styles.message} ${styles.win}` : styles.message} aria-live="polite">{t(message.key, message.vars)}</p>
      {offer && <DoubleOrNothing onAccept={onAcceptOffer} onDecline={onDeclineOffer} />}
    </section>
  );
}
