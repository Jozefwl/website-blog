import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { createDeck, shuffle } from '../../src/lib/casino/blackjack.js';
import { createRng } from '../../src/lib/casino/rng.js';
import { newPlayer, startTestApp } from './helpers.js';

let app;
before(async () => { app = await startTestApp(); });
after(() => app.close());
beforeEach(() => { app.world.random = null; });

// The next random numbers, repeated. Slots: 0 = LED, 0.4 = FAN, 0.999 = screw. Coin: below 0.5 = heads.
const random = (...values) => {
  let i = 0;
  app.world.random = () => values[i++ % values.length];
};
const card = (text) => ({ rank: text.slice(0, -1), suit: text.slice(-1) });
const names = (cards) => cards.map((c) => c.rank + c.suit);

/** Random numbers that make the server's shuffle put exactly these cards on top. */
function stackDeck(...top) {
  const wanted = top.map(card);
  const same = (a, b) => a.rank === b.rank && a.suit === b.suit;
  const target = [...wanted, ...createDeck().filter((c) => !wanted.some((w) => same(w, c)))];
  const deck = createDeck();
  const values = [];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = deck.findIndex((c) => same(c, target[i]));
    values.push((j + 0.5) / (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  random(...values);
}

test('the stacked deck used below works', () => {
  stackDeck('K♠', '2♥', 'A♦');
  assert.deepEqual(names(shuffle(createDeck(), app.world.random).slice(0, 3)), ['K♠', '2♥', 'A♦']);
});

describe('slots', () => {
  test('a win pays, counts as profit and can be doubled', async () => {
    const player = await newPlayer(app);
    random(0);
    const { status, body } = await player.act('/slots', { bet: 10 });
    assert.equal(status, 200);
    assert.deepEqual(body.result, { symbols: ['led', 'led', 'led'], returned: 100, profit: 90 });
    assert.deepEqual(body.me, { name: player.name, chips: 1090, bank: 10000, score: 90, offer: 90, round: null });
    assert.deepEqual(await player.me(), body.me);
  });

  test('a loss counts too', async () => {
    const player = await newPlayer(app);
    random(0, 0.4, 0);
    const { body } = await player.act('/slots', { bet: 1000 });
    assert.deepEqual([body.result.profit, body.me.chips, body.me.score, body.me.offer], [-1000, 0, -1000, null]);
  });

  test('two spins at once with chips for one: the second is refused', async () => {
    const player = await newPlayer(app, { chips: 100 });
    random(0, 0.4, 0.7);
    const answers = await Promise.all(Array.from({ length: 6 }, () => player.act('/slots', { bet: 100 })));
    assert.deepEqual(answers.map((r) => r.status).sort(), [200, 400, 400, 400, 400, 400]);
    assert.equal(answers.find((r) => r.status === 400).body.error, 'not_enough_chips');
    const { chips, score } = await player.me();
    assert.deepEqual([chips, score], [0, -100]);
  });

  test('spins at once that can all be paid are all counted', async () => {
    const player = await newPlayer(app);
    random(0, 0.4, 0.7);
    const answers = await Promise.all(Array.from({ length: 5 }, () => player.act('/slots', { bet: 10 })));
    assert.ok(answers.every((r) => r.status === 200));
    assert.equal((await player.me()).chips, 950);
  });
});

describe('bets that are not bets', () => {
  for (const bet of [0, -5, 1.5, '10', null, undefined, NaN, 1e9 + 1, [10], { $gt: 0 }]) {
    test(`${JSON.stringify(bet)} changes nothing`, async () => {
      const player = await newPlayer(app, { chips: 5e9 });
      for (const [path, body] of [
        ['/slots', { bet }],
        ['/blackjack/deal', { bet }],
        ['/roulette', { bets: [{ type: 'red', amount: bet }] }],
        ...(bet > 1e9 ? [] : [['/pay', { direction: 'out', amount: bet }]]), // the limit is for bets only
      ]) {
        const res = await player.act(path, body);
        assert.deepEqual([path, res.status, res.body.error], [path, 400, 'bad_bet']);
      }
      const { chips, score, round } = await player.me();
      assert.deepEqual([chips, score, round], [5e9, 0, null]);
    });
  }

  test('every game needs a login', async () => {
    for (const path of ['/slots', '/roulette', '/blackjack/deal', '/blackjack/hit', '/blackjack/stand', '/blackjack/split', '/double', '/pay', '/contract']) {
      assert.equal((await app.post(path, { bet: 10 })).status, 401, path);
    }
  });
});

describe('roulette', () => {
  test('all bets are paid together', async () => {
    const player = await newPlayer(app);
    random(7.5 / 37);
    const bets = [{ type: 'red', amount: 20 }, { type: 'number', value: 7, amount: 50 }, { type: 'even', amount: 30 }];
    const { body } = await player.act('/roulette', { bets });
    assert.deepEqual(body.result, { number: 7, returned: 1840, profit: 1740 });
    assert.deepEqual([body.me.chips, body.me.score, body.me.offer], [2740, 1740, 1740]);
  });

  test('getting back less than the stake is a loss', async () => {
    const player = await newPlayer(app);
    random(7.5 / 37);
    const { body } = await player.act('/roulette', { bets: [{ type: 'red', amount: 10 }, { type: 'number', value: 8, amount: 50 }] });
    assert.deepEqual([body.result.profit, body.me.score, body.me.offer], [-40, -40, null]);
  });

  test('wrong tables are refused', async () => {
    const player = await newPlayer(app, { chips: 5e9 });
    const wrong = [
      undefined, [], 'red', {}, [null], [{ type: 'purple', amount: 1 }], [{ type: 'number', amount: 1 }],
      [{ type: 'number', value: 37, amount: 1 }], [{ type: 'number', value: '7', amount: 1 }],
      Array.from({ length: 44 }, () => ({ type: 'red', amount: 1 })),
      [{ type: 'red', amount: 6e8 }, { type: 'black', amount: 6e8 }],
    ];
    for (const bets of wrong) assert.equal((await player.act('/roulette', { bets })).body.error, 'bad_bet', JSON.stringify(bets));
    const poor = await newPlayer(app, { chips: 15 });
    const res = await poor.act('/roulette', { bets: [{ type: 'red', amount: 10 }, { type: 'black', amount: 10 }] });
    assert.equal(res.body.error, 'not_enough_chips');
  });
});

describe('blackjack', () => {
  test('the hidden card and the deck stay on the server until the end', async () => {
    const player = await newPlayer(app);
    stackDeck('10♠', '10♥', '5♦', '7♣', '2♠', '3♥');
    const dealt = await player.act('/blackjack/deal', { bet: 10 });
    const hit = await player.act('/blackjack/hit');
    const me = await app.request('GET', '/me', { token: player.token });
    for (const res of [dealt, hit, me]) {
      assert.ok(!res.text.includes('"7","suit":"♣"'), 'hidden card');
      assert.ok(!res.text.includes('deck'), 'deck');
    }
    assert.deepEqual(dealt.body.me.round, {
      phase: 'play', split: false, active: 0,
      hands: [{ cards: [card('10♠'), card('5♦')], stake: 10 }],
      dealer: [card('10♥')],
    });
    assert.deepEqual([dealt.body.me.chips, dealt.body.me.score], [990, 0]); // not lost yet
    assert.deepEqual(names(hit.body.me.round.hands[0].cards), ['10♠', '5♦', '2♠']);
    assert.deepEqual(me.body.me.round, hit.body.me.round); // a reload shows the same round
    const stand = await player.act('/blackjack/stand'); // 17 : 17
    assert.equal(stand.body.me.round, null);
    assert.deepEqual(names(stand.body.result.round.dealer), ['10♥', '7♣']);
    assert.equal(stand.body.result.round.hands[0].outcome, 'handPush');
    assert.deepEqual([stand.body.result.returned, stand.body.result.profit, stand.body.me.chips, stand.body.me.score], [10, 0, 1000, 0]);
  });

  test('the dealer draws to 17 and busts', async () => {
    const player = await newPlayer(app);
    stackDeck('10♠', '10♥', '9♦', '2♣', '3♠', 'K♠');
    await player.act('/blackjack/deal', { bet: 10 });
    const { body } = await player.act('/blackjack/stand');
    assert.deepEqual(names(body.result.round.dealer), ['10♥', '2♣', '3♠', 'K♠']);
    assert.deepEqual([body.me.chips, body.me.score, body.me.offer], [1010, 10, 10]);
  });

  test('going over 21 ends the round, the dealer does not draw', async () => {
    const player = await newPlayer(app);
    stackDeck('10♠', '10♥', '6♦', '2♣', 'K♠', '5♠');
    await player.act('/blackjack/deal', { bet: 10 });
    const { body } = await player.act('/blackjack/hit');
    assert.equal(body.result.round.dealer.length, 2);
    assert.deepEqual([body.me.chips, body.me.score, body.me.round], [990, -10, null]);
  });

  test('a natural pays 3:2 at once, a natural of the dealer takes the bet', async () => {
    const lucky = await newPlayer(app);
    stackDeck('A♠', '9♥', 'K♦', '8♣');
    const win = (await lucky.act('/blackjack/deal', { bet: 25 })).body;
    assert.deepEqual([win.result.returned, win.result.profit, win.result.natural, win.me.score], [62, 37, true, 37]);
    const unlucky = await newPlayer(app);
    stackDeck('10♠', 'A♥', '9♦', 'K♣');
    const loss = (await unlucky.act('/blackjack/deal', { bet: 25 })).body;
    assert.deepEqual([loss.result.profit, loss.result.natural, loss.me.round, loss.me.score], [-25, false, null, -25]);
  });

  test('split: two hands, two bets, one result', async () => {
    const player = await newPlayer(app);
    stackDeck('K♠', '9♥', 'Q♦', '8♣', 'A♠', '9♣');
    await player.act('/blackjack/deal', { bet: 10 });
    const split = (await player.act('/blackjack/split')).body;
    assert.deepEqual([split.me.chips, split.me.round.active, split.me.round.split], [980, 1, true]); // 21 stands by itself
    const { body } = await player.act('/blackjack/stand');
    assert.deepEqual(body.result.round.hands.map((h) => h.outcome), ['handWon', 'handWon']);
    assert.deepEqual([body.result.returned, body.me.chips, body.me.score, body.result.natural], [40, 1020, 20, false]);
  });

  test('no split without a pair of tens or without chips for it', async () => {
    const pair = await newPlayer(app);
    stackDeck('9♠', '9♥', '9♦', '8♣');
    await pair.act('/blackjack/deal', { bet: 10 });
    assert.equal((await pair.act('/blackjack/split')).body.error, 'not_now');
    const poor = await newPlayer(app, { chips: 10 });
    stackDeck('K♠', '9♥', 'Q♦', '8♣');
    await poor.act('/blackjack/deal', { bet: 10 });
    assert.equal((await poor.act('/blackjack/split')).body.error, 'not_enough_chips');
  });

  test('an open round cannot be replaced, and without one there is nothing to play', async () => {
    const player = await newPlayer(app);
    for (const move of ['hit', 'stand', 'split']) assert.equal((await player.act(`/blackjack/${move}`)).body.error, 'not_now');
    stackDeck('10♠', '10♥', '5♦', '7♣');
    await player.act('/blackjack/deal', { bet: 10 });
    const again = await player.act('/blackjack/deal', { bet: 10 });
    assert.deepEqual([again.status, again.body.error], [409, 'round_open']);
    assert.equal((await player.me()).chips, 990);
  });

  test('two stands at once end the round once', async () => {
    const player = await newPlayer(app);
    stackDeck('10♠', '10♥', '9♦', '8♣');
    await player.act('/blackjack/deal', { bet: 10 });
    const answers = await Promise.all([player.act('/blackjack/stand'), player.act('/blackjack/stand')]);
    assert.deepEqual(answers.map((r) => r.status).sort(), [200, 409]);
    assert.equal((await player.me()).chips, 1010);
  });
});

describe('double or nothing', () => {
  const winner = async () => {
    const player = await newPlayer(app);
    random(0);
    await player.act('/slots', { bet: 10 }); // 90 profit
    return player;
  };

  test('right doubles the win, wrong takes it, both count, and only once', async () => {
    const lucky = await winner();
    const won = (await lucky.act('/double', { side: 'heads' })).body;
    assert.deepEqual(won.result, { side: 'heads', profit: 90 });
    assert.deepEqual([won.me.chips, won.me.score, won.me.offer], [1180, 180, null]);
    assert.equal((await lucky.act('/double', { side: 'heads' })).body.error, 'not_now');
    const unlucky = await winner();
    const lost = (await unlucky.act('/double', { side: 'tails' })).body;
    assert.deepEqual([lost.result.profit, lost.me.chips, lost.me.score], [-90, 1000, 0]);
  });

  test('cashing chips out ends the offer, so nobody flips without risk', async () => {
    const player = await winner();
    assert.equal((await player.act('/pay', { direction: 'out', amount: 1 })).body.me.offer, null);
    assert.equal((await player.act('/double', { side: 'tails' })).body.error, 'not_now');
  });

  test('adding chips keeps the offer, the next round ends it, a wrong side does not use it up', async () => {
    const player = await winner();
    assert.equal((await player.act('/double', { side: 'edge' })).status, 400);
    assert.equal((await player.act('/pay', { direction: 'in', amount: 1 })).body.me.offer, 90);
    stackDeck('10♠', '10♥', '5♦', '7♣');
    assert.equal((await player.act('/blackjack/deal', { bet: 10 })).body.me.offer, null);
  });
});

describe('JozefPay', () => {
  test('money moves both ways and never touches the score', async () => {
    const player = await newPlayer(app);
    const into = (await player.act('/pay', { direction: 'in', amount: 4000 })).body.me;
    assert.deepEqual([into.chips, into.bank, into.score], [5000, 6000, 0]);
    const out = (await player.act('/pay', { direction: 'out', amount: 5000 })).body.me;
    assert.deepEqual([out.chips, out.bank, out.score], [0, 11000, 0]);
    assert.equal((await player.act('/pay', { direction: 'out', amount: 1 })).body.error, 'not_enough_chips');
    assert.equal((await player.act('/pay', { direction: 'in', amount: 11001 })).body.error, 'not_enough_money');
    assert.equal((await player.act('/pay', { direction: 'up', amount: 1 })).status, 400);
  });

  test('a blood contract pays 3,000 to the bank, at most every 3 seconds, without score', async () => {
    const player = await newPlayer(app);
    const { me } = (await player.act('/contract')).body;
    assert.deepEqual([me.bank, me.chips, me.score], [13000, 1000, 0]);
    const answers = await Promise.all([player.act('/contract'), player.act('/contract')]);
    for (const res of answers) assert.deepEqual([res.status, res.body.error], [429, 'too_soon']);
    app.world.time += 3000;
    assert.equal((await player.act('/contract')).body.me.bank, 16000);
  });
});

test('one player may play 240 times a minute, others are not affected', async () => {
  const player = await newPlayer(app);
  const other = await newPlayer(app);
  for (let i = 0; i < 240; i += 40) await Promise.all(Array.from({ length: 40 }, () => player.act('/double', { side: 'heads' })));
  assert.equal((await player.act('/slots', { bet: 10 })).body.error, 'too_many_requests');
  assert.equal((await other.act('/slots', { bet: 10 })).status, 200);
});

test('real wins and losses reach the public lists', async () => {
  const player = await newPlayer(app, { score: 5e12 });
  random(0);
  await player.act('/slots', { bet: 10 });
  const { winners } = (await app.request('GET', '/leaderboard')).body;
  assert.deepEqual(winners[0], { name: player.name, score: 5e12 + 90 });
});

test('the rules are the same as on the website', async () => {
  const { spinReels, slotPayout } = await import('../../src/lib/casino/slots.js');
  const player = await newPlayer(app, { chips: 1e6 });
  const site = createRng(5);
  app.world.random = createRng(5);
  for (let i = 0; i < 30; i += 1) {
    const symbols = spinReels(site);
    const { result } = (await player.act('/slots', { bet: 10 })).body;
    assert.deepEqual([result.symbols, result.returned], [symbols, slotPayout(symbols, 10)]);
  }
});
