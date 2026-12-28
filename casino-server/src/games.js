import { canSplit, createDeck, dealerPlay, handValue, isBlackjack, settle, shuffle } from '../../src/lib/casino/blackjack.js';
import { COIN_SIDES, flipCoin } from '../../src/lib/casino/coin.js';
import { CONTRACT_PAYOUT } from '../../src/lib/casino/gateway.js';
import { spinWheel, tablePayout } from '../../src/lib/casino/roulette.js';
import { slotPayout, spinReels } from '../../src/lib/casino/slots.js';
import { GameError } from './errors.js';

// Every action takes the player, the request and { rng, now }, and returns { state, result }: the
// fields of the player that change, and what the browser should show. It changes nothing by itself.
//
//   score  everything won minus everything bet. Only `book` changes it.
//   offer  the last win, while it can still be doubled.

const MAX_BET = 1_000_000_000; // 10,000 times this is still an exact number
const MAX_TABLE_BETS = 43; // every field of the roulette table
const CONTRACT_PAUSE_MS = 3000; // nobody taps 30 times faster
const OUTSIDE_BETS = ['red', 'black', 'odd', 'even', 'low', 'high'];

const isAmount = (n) => Number.isSafeInteger(n) && n > 0;
const badBet = () => new GameError(400, 'bad_bet');
const notNow = () => new GameError(409, 'not_now');

function checkStake(player, stake) {
  if (!isAmount(stake) || stake > MAX_BET) throw badBet();
  if (stake > player.chips) throw new GameError(400, 'not_enough_chips');
}

// A finished game: `chips` is what the player holds after getting `returned` back.
function book(player, { chips, stake, returned }, now) {
  const profit = returned - stake;
  return {
    chips,
    score: player.score + profit,
    scoreAt: profit === 0 ? player.scoreAt : now,
    offer: profit > 0 ? profit : null,
  };
}

function slots(player, { bet }, { rng, now }) {
  checkStake(player, bet);
  const symbols = spinReels(rng);
  const returned = slotPayout(symbols, bet);
  return {
    state: book(player, { chips: player.chips - bet + returned, stake: bet, returned }, now),
    result: { symbols, returned, profit: returned - bet },
  };
}

function isTableBet(bet) {
  if (!isAmount(bet?.amount)) return false;
  if (bet.type === 'number') return Number.isInteger(bet.value) && bet.value >= 0 && bet.value <= 36;
  return OUTSIDE_BETS.includes(bet.type);
}

function roulette(player, { bets }, { rng, now }) {
  if (!Array.isArray(bets) || bets.length === 0 || bets.length > MAX_TABLE_BETS || !bets.every(isTableBet)) throw badBet();
  const stake = bets.reduce((sum, bet) => sum + bet.amount, 0);
  checkStake(player, stake);
  const number = spinWheel(rng);
  const returned = tablePayout(bets, number);
  return {
    state: book(player, { chips: player.chips - stake + returned, stake, returned }, now),
    result: { number, returned, profit: returned - stake },
  };
}

/* ---- Blackjack. player.round = { hands: [{ cards, stake }], active, dealer, deck, split } ---- */

// What the player may see while the round is open: not the deck, and not the dealer's second card.
export const roundView = ({ hands, active, dealer, split }) => ({ phase: 'play', hands, active, split, dealer: dealer.slice(0, 1) });

const standsByItself = (cards) => handValue(cards).total >= 21;

// Goes on to the next hand that needs a decision after `from`, or lets the dealer play.
function advance(player, round, from, now) {
  const next = round.hands.findIndex((hand, i) => i > from && !standsByItself(hand.cards));
  return next === -1 ? finish(player, round, now) : { state: { round: { ...round, active: next }, offer: null }, result: {} };
}

function finish(player, { hands, dealer: dealt, deck, split }, now) {
  const natural = !split && isBlackjack(hands[0].cards);
  // The dealer only draws if at least one hand is still alive.
  const alive = hands.some((hand) => handValue(hand.cards).total <= 21);
  const dealer = alive && !natural ? dealerPlay(dealt, deck).hand : dealt;
  let stake = 0;
  let returned = 0;
  const settled = hands.map((hand) => {
    const credit = Math.floor(settle(hand.cards, dealer, hand.stake, { split }));
    stake += hand.stake;
    returned += credit;
    return { ...hand, outcome: credit > hand.stake ? 'handWon' : credit === hand.stake ? 'handPush' : 'handLost' };
  });
  return {
    // The stakes left the chips when they were bet.
    state: { ...book(player, { chips: player.chips + returned, stake, returned }, now), round: null },
    result: { round: { phase: 'done', hands: settled, active: -1, dealer, split }, returned, profit: returned - stake, natural },
  };
}

function openRound(player) {
  if (!player.round) throw notNow();
  return player.round;
}

// `player.chips` without the new stake, both for the result and for what gets stored.
function withStakeTaken(player, stake, play) {
  const chips = player.chips - stake;
  const { state, result } = play({ ...player, chips });
  return { state: { chips, ...state }, result };
}

function deal(player, { bet }, { rng, now }) {
  if (player.round) throw new GameError(409, 'round_open');
  checkStake(player, bet);
  const deck = shuffle(createDeck(), rng);
  const hands = [{ cards: [deck[0], deck[2]], stake: bet }];
  const dealer = [deck[1], deck[3]];
  const round = { hands, active: 0, dealer, deck: deck.slice(4), split: false };
  // A blackjack on either side ends the round straight away.
  const over = isBlackjack(hands[0].cards) || isBlackjack(dealer);
  return withStakeTaken(player, bet, (paid) => (over ? finish(paid, round, now) : advance(paid, round, -1, now)));
}

function hit(player, body, { now }) {
  const round = openRound(player);
  const hands = round.hands.map((hand, i) => (i === round.active ? { ...hand, cards: [...hand.cards, round.deck[0]] } : hand));
  const from = standsByItself(hands[round.active].cards) ? round.active : round.active - 1;
  return advance(player, { ...round, hands, deck: round.deck.slice(1) }, from, now);
}

function stand(player, body, { now }) {
  const round = openRound(player);
  return advance(player, round, round.active, now);
}

function split(player, body, { now }) {
  const round = openRound(player);
  const [{ cards, stake }] = round.hands;
  if (round.split || !canSplit(cards)) throw notNow();
  checkStake(player, stake);
  const hands = [
    { cards: [cards[0], round.deck[0]], stake },
    { cards: [cards[1], round.deck[1]], stake },
  ];
  return withStakeTaken(player, stake, (paid) => advance(paid, { ...round, hands, deck: round.deck.slice(2), split: true }, -1, now));
}

/* ---- Double or nothing, JozefPay ---- */

function double(player, { side: picked }, { rng, now }) {
  if (!COIN_SIDES.includes(picked)) throw badBet();
  if (!player.offer) throw notNow();
  const side = flipCoin(rng);
  const profit = side === picked ? player.offer : -player.offer;
  return {
    state: { chips: player.chips + profit, score: player.score + profit, scoreAt: now, offer: null }, // one flip per win
    result: { side, profit },
  };
}

function pay(player, { direction, amount }) {
  if (!isAmount(amount) || !['in', 'out'].includes(direction)) throw badBet();
  if (direction === 'in') {
    if (amount > player.bank) throw new GameError(400, 'not_enough_money');
    return { state: { bank: player.bank - amount, chips: player.chips + amount }, result: {} };
  }
  if (amount > player.chips) throw new GameError(400, 'not_enough_chips');
  // Cashing out ends the offer: with the chips gone, a lost flip would cost nothing.
  return { state: { bank: player.bank + amount, chips: player.chips - amount, offer: null }, result: {} };
}

function contract(player, body, { now }) {
  if (now - player.contractAt < CONTRACT_PAUSE_MS) throw new GameError(429, 'too_soon');
  return { state: { bank: player.bank + CONTRACT_PAYOUT, contractAt: now }, result: {} };
}

export const ACTIONS = {
  '/slots': slots,
  '/roulette': roulette,
  '/blackjack/deal': deal,
  '/blackjack/hit': hit,
  '/blackjack/stand': stand,
  '/blackjack/split': split,
  '/double': double,
  '/pay': pay,
  '/contract': contract,
};
