import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { canSplit, handValue } from '../../lib/casino/blackjack.js';
import { canBet, stakeOf } from '../../lib/casino/stake.js';
import BetChips from './BetChips.jsx';
import PlayingCard from './PlayingCard.jsx';
import useRound from './useRound.js';
import DoubleOrNothing from './DoubleOrNothing.jsx';
import { winSize } from '../../lib/casino/wins.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

// Timing of the cards, in ms.
const FLY = 320; // one card reaching the table
const STEP = 260; // from one dealt card to the next
const FLIP = 450; // the hidden card turning over
const DRAW = 480; // from one dealer card to the next

// `moving`: cards are on their way, so the total stays at what is already on the table.
function Hand({ label, cards, faceDown = false, moving = false, active = false, outcome }) {
  const counted = faceDown ? cards.slice(0, 1) : cards;
  const total = counted.length > 0 ? handValue(counted).total : '–';
  const [shown, setShown] = useState('–');
  useEffect(() => {
    if (!moving) setShown(total);
  }, [moving, total]);
  return (
    <div className={active ? `${styles.seat} ${styles.activeHand}` : styles.seat}>
      <span className={styles.who}>
        {label} <span className={styles.total}>{shown}</span>
        {outcome}
      </span>
      <div className={styles.hand}>
        {cards.map((c, i) => (
          <PlayingCard key={c.hole ? 'hole' : `${c.rank}${c.suit}`} {...c} faceDown={faceDown && i === 1} />
        ))}
      </div>
    </div>
  );
}

const NO_ROUND = { phase: 'bet', hands: [], active: 0, dealer: [], split: false };
const HIDDEN = { hole: true }; // the dealer's second card: only the server knows it

const sameCard = (a, b) => a.rank === b.rank && a.suit === b.suit;

// The server's hands with the time each card needs to fly in. Cards already on the table keep theirs,
// new ones come one after another.
function withDelays(hands, before) {
  let fresh = 0;
  return hands.map(({ cards, stake }, i) => ({
    stake,
    cards: cards.map((card) => {
      const old = before[i]?.cards.find((c) => sameCard(c, card));
      if (old) return old;
      if (before.some((hand) => hand.cards.some((c) => sameCard(c, card)))) return { ...card, delay: 0 }; // moved by a split
      fresh += 1;
      return { ...card, delay: (fresh - 1) * STEP };
    }),
  }));
}

// One player against the dealer. The rules run on the server: the dealer stands on all 17s, blackjack
// pays 3:2 (rounded down), two ten-value cards (= 20) can be split into two hands, each with its own bet.
export default function Blackjack({ bet, setBet, chips, openRound, act, reveal, onWin, offer, onAcceptOffer, onDeclineOffer }) {
  const { t } = useLang();
  // phase: bet | play | reveal | done. hands: [{ cards, stake, outcome? }], active: index of the hand in play.
  // A round left open earlier goes on where it was.
  const [round, setRound] = useState(() =>
    openRound ? { ...openRound, hands: withDelays(openRound.hands, openRound.hands), dealer: [...openRound.dealer, HIDDEN] } : NO_ROUND,
  );
  const [message, setMessage] = useState(openRound ? { key: 'casino.blackjack.prompt' } : null);
  const [moving, setMoving] = useState(false); // waiting for the server or for flying cards: every button waits
  const reduceMotion = useReducedMotion();
  const { play, finish } = useRound(act, reveal);
  const timers = useRef([]);
  const roundId = useRef(0);
  const amount = stakeOf(bet, chips);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const after = (ms, fn) => {
    if (reduceMotion) fn();
    else timers.current.push(setTimeout(fn, ms));
  };

  // Puts the new cards on the table, which takes `wait` ms. Then the player goes on, or, when the
  // server says the round is over, the dealer plays.
  function show({ result, me }, hands, dealer, wait) {
    const over = result.round;
    const { active, split } = over ?? me.round;
    setRound({ phase: 'play', hands, active, dealer, split });
    if (over) {
      after(wait, () => showDealer(result, hands, dealer));
      return;
    }
    after(wait, () => {
      finish();
      setMoving(false);
      setMessage({ key: 'casino.blackjack.prompt' });
    });
  }

  // The outcome is known by now, but only shown after the dealer's last card.
  function showDealer({ round: over, returned, profit, natural }, hands, [first, hole]) {
    const drawn = over.dealer.slice(2);
    const dealer = [first, { ...hole, ...over.dealer[1] }, ...drawn.map((card, i) => ({ ...card, delay: FLIP + i * DRAW }))];
    setMessage(null);
    setRound({ phase: 'reveal', hands, active: -1, dealer, split: over.split });
    after(drawn.length > 0 ? FLIP + (drawn.length - 1) * DRAW + FLY : FLIP, () => {
      finish();
      setRound({ phase: 'done', hands: hands.map((hand, i) => ({ ...hand, outcome: over.hands[i].outcome })), active: -1, dealer, split: over.split });
      setMoving(false);
      setMessage(
        profit > 0
          ? { key: 'casino.blackjack.win', vars: { amount: profit }, win: true }
          : { key: profit === 0 ? 'casino.blackjack.push' : 'casino.blackjack.lose' },
      );
      onWin(profit, winSize({ returned, stake: returned - profit, natural }));
    });
  }

  // Asks the server; null means nothing happened and the player may try again.
  async function ask(path, body, stake) {
    setMoving(true);
    const answer = await play(path, body, stake);
    if (!answer) setMoving(false);
    return answer;
  }

  async function deal() {
    if (moving || !canBet(amount, chips)) return;
    const answer = await ask('/blackjack/deal', { bet: amount }, amount);
    if (!answer) return;
    roundId.current += 1;
    setMessage(null);
    // One card each, twice: player, dealer, player, dealer.
    const { hands, dealer } = answer.result.round ?? answer.me.round;
    const [first, second] = hands[0].cards;
    const mine = [{ stake: hands[0].stake, cards: [{ ...first, delay: 0 }, { ...second, delay: 2 * STEP }] }];
    show(answer, mine, [{ ...dealer[0], delay: STEP }, { ...HIDDEN, delay: 3 * STEP }], 3 * STEP + FLY);
  }

  async function move(name, stake, wait) {
    const answer = await ask(`/blackjack/${name}`, {}, stake);
    if (answer) show(answer, withDelays((answer.result.round ?? answer.me.round).hands, round.hands), round.dealer, wait);
  }

  const inRound = round.phase === 'play' || round.phase === 'reveal';
  const canSplitNow =
    round.phase === 'play' && round.hands.length === 1 && canSplit(round.hands[0].cards) && canBet(round.hands[0].stake, chips);
  const handLabel = (i) =>
    round.hands.length > 1 ? t('casino.blackjack.hand', { n: i + 1 }) : t('casino.blackjack.you');
  const hands = round.hands.length > 0 ? round.hands : [{ cards: [] }];

  return (
    <section className={styles.panel} aria-labelledby="bj-title">
      <h2 id="bj-title" className={styles.title}>
        {t('casino.blackjack.title')}
      </h2>
      <BetChips value={bet} onChange={setBet} balance={chips} disabled={inRound} />
      <Hand
        key={`dealer-${roundId.current}`}
        label={t('casino.blackjack.dealer')}
        cards={round.dealer}
        faceDown={round.phase === 'play'}
        moving={moving}
      />
      <svg className={styles.arc} viewBox="0 0 300 48">
        <path d="M8 12Q150 60 292 12" />
        <path id="bj-arc" d="M8 5Q150 51 292 5" />
        <text textAnchor="middle">
          <textPath href="#bj-arc" startOffset="50%">
            {t('casino.blackjack.intro')}
          </textPath>
        </text>
      </svg>
      <div className={styles.hands}>
        {hands.map((h, i) => (
          <Hand
            key={`${roundId.current}-${i}`}
            label={handLabel(i)}
            cards={h.cards}
            moving={moving && round.phase === 'play'}
            active={round.phase === 'play' && hands.length > 1 && i === round.active}
            outcome={hands.length > 1 && h.outcome ? `· ${t(`casino.blackjack.${h.outcome}`)}` : undefined}
          />
        ))}
      </div>
      <p className={message?.win ? `${styles.message} ${styles.win}` : styles.message} aria-live="polite">
        {message && t(message.key, message.vars)}
      </p>
      {offer && <DoubleOrNothing onAccept={onAcceptOffer} onDecline={onDeclineOffer} />}
      <div className={styles.controls}>
        {inRound ? (
          <>
            <button type="button" className={styles.button} onClick={() => move('hit', 0, FLY)} disabled={moving}>
              {t('casino.blackjack.hit')}
            </button>
            <button type="button" className={`${styles.button} ${styles.alt}`} onClick={() => move('stand', 0, 0)} disabled={moving}>
              {t('casino.blackjack.stand')}
            </button>
            {canSplitNow && (
              <button type="button" className={`${styles.button} ${styles.alt}`} onClick={() => move('split', round.hands[0].stake, STEP + FLY)} disabled={moving}>
                {t('casino.blackjack.split')}
              </button>
            )}
          </>
        ) : (
          <button type="button" className={styles.button} onClick={deal} disabled={moving || !canBet(amount, chips)}>
            {t('casino.blackjack.deal')}
          </button>
        )}
      </div>
    </section>
  );
}
