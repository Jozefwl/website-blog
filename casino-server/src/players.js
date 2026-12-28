import { ObjectId } from 'mongodb';
import { BANK_START } from '../../src/lib/casino/gateway.js';
import { GameError } from './errors.js';
import { createPins } from './pins.js';

const CHIPS_START = 1000;
const MAX_WRONG_PINS = 3;
const LOCK_MS = 60 * 60 * 1000;
const LIST_SIZE = 15;
const DUPLICATE_KEY = 11000;
// Latin letters with accents, digits, space, - and _; at least one letter or digit.
const NAME = /^(?=.*[\p{Script=Latin}0-9])[\p{Script=Latin}0-9 _-]{2,20}$/u;
const PIN = /^[0-9]{4}$/;

function cleanName(raw) {
  const name = typeof raw === 'string' ? raw.normalize('NFC').trim() : '';
  if (!NAME.test(name)) throw new GameError(400, 'bad_name');
  return { name: name.replace(/ +/g, ' '), key: name.replace(/ +/g, ' ').toLowerCase() };
}

function checkPin(pin) {
  if (typeof pin !== 'string' || !PIN.test(pin)) throw new GameError(400, 'bad_pin');
}

// One document per player. `rev` grows with every change of the money, so of two changes based on
// the same state only one is written.
export function createPlayers({ db, config, now }) {
  const players = db.collection('players');
  const pins = createPins(config.pinPepper);

  // Counts a login try before the PIN is looked at, so tries sent at once cannot slip through.
  // Returns the player, or null when the name is locked or unknown.
  function countTry(key) {
    const time = now();
    const expired = { $lte: ['$firstTryAt', time - LOCK_MS] };
    return players.findOneAndUpdate(
      { key, $or: [{ tries: { $lt: MAX_WRONG_PINS } }, { firstTryAt: { $lte: time - LOCK_MS } }] },
      [
        {
          $set: {
            firstTryAt: { $cond: [{ $or: [{ $eq: ['$tries', 0] }, expired] }, time, '$firstTryAt'] },
            tries: { $cond: [expired, 1, { $add: ['$tries', 1] }] },
          },
        },
      ],
      { returnDocument: 'after' },
    );
  }

  return {
    init: () =>
      players.createIndexes([
        { key: { key: 1 }, unique: true },
        { key: { score: -1, scoreAt: 1 } },
        { key: { score: 1, scoreAt: 1 } },
      ]),

    async exists(rawName) {
      return (await players.countDocuments({ key: cleanName(rawName).key }, { limit: 1 })) > 0;
    },

    async create(rawName, pin) {
      const { name, key } = cleanName(rawName);
      checkPin(pin);
      const time = now();
      const player = {
        key,
        name,
        pinHash: await pins.hash(pin),
        tries: 0,
        firstTryAt: 0,
        chips: CHIPS_START,
        bank: BANK_START,
        score: 0,
        scoreAt: time,
        offer: null,
        round: null,
        contractAt: 0,
        rev: 0,
        createdAt: new Date(time),
      };
      try {
        await players.insertOne(player);
      } catch (error) {
        if (error.code === DUPLICATE_KEY) throw new GameError(409, 'name_taken');
        throw error;
      }
      return player;
    },

    async login(rawName, pin) {
      const { key } = cleanName(rawName);
      checkPin(pin);
      const player = await countTry(key);
      if (!player) {
        const locked = await players.findOne({ key }, { projection: { firstTryAt: 1 } });
        if (!locked) throw new GameError(404, 'unknown_name');
        throw new GameError(429, 'locked', { retryAfter: Math.max(1, Math.ceil((locked.firstTryAt + LOCK_MS - now()) / 1000)) });
      }
      if (!(await pins.matches(pin, player.pinHash))) {
        throw new GameError(401, 'wrong_pin', { triesLeft: MAX_WRONG_PINS - player.tries });
      }
      await players.updateOne({ _id: player._id }, { $set: { tries: 0, firstTryAt: 0 } });
      return player;
    },

    byId: (id) => (ObjectId.isValid(id) ? players.findOne({ _id: new ObjectId(id) }) : null),

    // `change(player)` returns { state, result }, where `state` holds the changed fields. When another
    // request was faster, it runs again on the new state.
    async update(id, change) {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const player = await this.byId(id);
        if (!player) throw new GameError(401, 'login_needed');
        const { state, result } = change(player);
        const { matchedCount } = await players.updateOne({ _id: player._id, rev: player.rev }, { $set: state, $inc: { rev: 1 } });
        if (matchedCount === 1) return { player: { ...player, ...state }, result };
      }
      throw new GameError(409, 'busy');
    },

    async leaderboard() {
      const list = (filter, direction) =>
        players
          .find({ score: filter }, { projection: { _id: 0, name: 1, score: 1 } })
          .sort({ score: direction, scoreAt: 1 })
          .limit(LIST_SIZE)
          .toArray();
      const [winners, losers] = await Promise.all([list({ $gt: 0 }, -1), list({ $lt: 0 }, 1)]);
      return { winners, losers };
    },
  };
}
