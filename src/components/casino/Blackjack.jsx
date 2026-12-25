import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { canSplit, createDeck, dealerPlay, handValue, isBlackjack, settle, shuffle } from '../../lib/casino/blackjack.js';
import { stakeOf } from '../../lib/casino/stake.js';
import BetChips from './BetChips.jsx';
import PlayingCard from './PlayingCard.jsx';
import usePendingWin from './usePendingWin.js';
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
          <PlayingCard key={`${c.rank}${c.suit}`} {...c} faceDown={faceDown && i === 1} />
        ))}
      </div>
    </div>
  );
}

const done = (cards) => handValue(cards).total >= 21; // bust or 21 stands by itself

// One player against the dealer. Dealer stands on all 17s, blackjack pays 3:2 (rounded down).
// Two ten-value cards (= 20) can be split into two hands, each with its own bet; a 21 on a
// split hand is not a blackjack. `deckFactory` lets tests stack the deck.
export default function Blackjack({
  chips,
  rng,
  onChange,
  onWin = () => {},
  onRoundStart = () => {},
  offer,
  onAcceptOffer,
  onDeclineOffer,
  deckFactory,
}) {
  const { t } = useLang();
  const [bet, setBet] = useState(10);
  // phase: bet | play | reveal | done. hands: [{ cards, stake, outcome? }], active: index of the hand in play.
  const [round, setRound] = useState({ phase: 'bet', hands: [], active: 0, dealer: [], deck: [], split: false });
  const [message, setMessage] = useState(null);
  const [moving, setMoving] = useState(false); // cards are flying: every button waits
  const reduceMotion = useReducedMotion();
  const pending = usePendingWin(chips, onChange);
  const timers = useRef([]);
  const roundId = useRef(0);
  const amount = stakeOf(bet, chips.get());

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const after = (ms, fn) => {
    if (reduceMotion) fn();
    else timers.current.push(setTimeout(fn, ms));
  };

  // The outcome is known at once, but only shown (and paid) after the dealer's last card.
  // `wait` is how long the cards already in the air still need.
  function finish(hands, dealerStart, deck, split, wait) {
    // The dealer only draws if at least one hand is still alive.
    const alive = hands.some((h) => handValue(h.cards).total <= 21);
    const natural = !split && isBlackjack(hands[0].cards);
    const drawn = alive && !natural ? dealerPlay(dealerStart, deck).hand : dealerStart;
    const dealer = drawn.map((c, i) => (i < dealerStart.length ? c : { ...c, delay: FLIP + (i - dealerStart.length) * DRAW }));
    let back = 0;
    let staked = 0;
    const settled = hands.map((h) => {
      const credit = Math.floor(settle(h.cards, dealer, h.stake, { split }));
      back += credit;
      staked += h.stake;
      const outcome = credit > h.stake ? 'handWon' : credit === h.stake ? 'handPush' : 'handLost';
      return { ...h, outcome };
    });
    const profit = back - staked;
    const extra = dealer.length - dealerStart.length;
    const revealMs = extra > 0 ? FLIP + (extra - 1) * DRAW + FLY : FLIP;

    pending.current = { won: back };
    setMoving(true);
    setMessage(null);
    after(wait, () => setRound({ phase: 'reveal', hands, active: -1, dealer, deck, split }));
    after(wait + revealMs, () => {
      pending.current = null;
      chips.give(back);
      setRound({ phase: 'done', hands: settled, active: -1, dealer, deck, split });
      setMoving(false);
      setMessage(
        profit > 0
          ? { key: 'casino.blackjack.win', vars: { amount: profit }, win: true }
          : { key: profit === 0 ? 'casino.blackjack.push' : 'casino.blackjack.lose' },
      );
      onChange();
      onWin(profit, winSize({ returned: back, stake: staked, natural }));
    });
  }

  // Put new cards on the table (they need `wait` ms to land), then go on with the next hand that
  // still needs a decision, or let the dealer play.
  function advance(hands, from, dealer, deck, split, wait) {
    const next = hands.findIndex((h, i) => i > from && !done(h.cards));
    setRound({ phase: 'play', hands, active: next, dealer, deck, split });
    if (next === -1) {
      finish(hands, dealer, deck, split, wait);
      return;
    }
    if (wait === 0) return;
    setMoving(true);
    after(wait, () => {
      setMoving(false);
      setMessage({ key: 'casino.blackjack.prompt' });
    });
  }

  function deal() {
    if (moving || !chips.take(amount)) return;
    onRoundStart();
    roundId.current += 1;
    const deck = deckFactory ? deckFactory() : shuffle(createDeck(), rng);
    const dealt = deck.slice(0, 4).map((c, i) => ({ ...c, delay: i * STEP }));
    const player = [dealt[0], dealt[2]];
    const dealer = [dealt[1], { ...dealt[3], hole: true }];
    onChange();
    setMessage(null);
    // A blackjack on either side ends the round straight away.
    const over = isBlackjack(player) || isBlackjack(dealer);
    advance([{ cards: player, stake: amount }], over ? 0 : -1, dealer, deck.slice(4), false, 3 * STEP + FLY);
  }

  function hit() {
    const { hands, active, deck, dealer, split } = round;
    const updated = hands.map((h, i) => (i === active ? { ...h, cards: [...h.cards, deck[0]] } : h));
    const from = done(updated[active].cards) ? active : active - 1;
    advance(updated, from, dealer, deck.slice(1), split, FLY);
  }

  function stand() {
    advance(round.hands, round.active, round.dealer, round.deck, round.split, 0);
  }

  function split() {
    const [{ cards, stake }] = round.hands;
    if (!chips.take(stake)) return;
    const { deck } = round;
    const hands = [
      { cards: [cards[0], deck[0]], stake },
      { cards: [{ ...cards[1], delay: 0 }, { ...deck[1], delay: STEP }], stake },
    ];
    onChange();
    // A hand that hits 21 straight away stands by itself.
    advance(hands, -1, round.dealer, deck.slice(2), true, STEP + FLY);
  }

  const inRound = round.phase === 'play' || round.phase === 'reveal';
  const canSplitNow =
    round.phase === 'play' && round.hands.length === 1 && canSplit(round.hands[0].cards) && chips.canBet(round.hands[0].stake);
  const handLabel = (i) =>
    round.hands.length > 1 ? t('casino.blackjack.hand', { n: i + 1 }) : t('casino.blackjack.you');
  const hands = round.hands.length > 0 ? round.hands : [{ cards: [] }];

  return (
    <section className={styles.panel} aria-labelledby="bj-title">
      <h2 id="bj-title" className={styles.title}>
        {t('casino.blackjack.title')}
      </h2>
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
      {!inRound && <BetChips value={bet} onChange={setBet} balance={chips.get()} />}
      <div className={styles.controls}>
        {inRound ? (
          <>
            <button type="button" className={styles.button} onClick={hit} disabled={moving}>
              {t('casino.blackjack.hit')}
            </button>
            <button type="button" className={`${styles.button} ${styles.alt}`} onClick={stand} disabled={moving}>
              {t('casino.blackjack.stand')}
            </button>
            {canSplitNow && (
              <button type="button" className={`${styles.button} ${styles.alt}`} onClick={split} disabled={moving}>
                {t('casino.blackjack.split')}
              </button>
            )}
          </>
        ) : (
          <button type="button" className={styles.button} onClick={deal} disabled={!chips.canBet(amount)}>
            {t('casino.blackjack.deal')}
          </button>
        )}
      </div>
    </section>
  );
}
