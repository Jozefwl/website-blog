import express from 'express';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import { GameError, errorHandler } from './errors.js';
import { ACTIONS, roundView } from './games.js';
import { createLimits } from './limits.js';
import { createPlayers } from './players.js';

const TOKEN_LIFE = '30d';

// What a player may see of their own account.
export const publicState = ({ name, chips, bank, score, offer, round }) => ({
  name, chips, bank, score, offer, round: round && roundView(round),
});

// `rng` gives numbers in [0, 1) for the games, `now` the time in ms; tests bring their own.
export async function createApp({ db, config, rng, now = Date.now }) {
  const players = createPlayers({ db, config, now });
  await players.init();
  const limits = createLimits();
  const app = express();
  app.disable('etag');
  app.use(helmet());

  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.vary('Origin');
    if (config.origins.includes(req.get('Origin'))) {
      res.set({
        'Access-Control-Allow-Origin': req.get('Origin'),
        'Access-Control-Allow-Methods': 'GET, POST',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '7200',
      });
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    return next();
  });

  // Kubernetes asks these two: "are you alive?" and "can you take traffic?".
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.get('/readyz', async (req, res) => {
    const ok = await db.command({ ping: 1 }, { timeoutMS: 2000 }).then(() => true, () => false);
    res.status(ok ? 200 : 503).json({ ok });
  });

  app.use(express.json({ limit: '10kb' }));
  app.use((req, res, next) => {
    req.body ??= {};
    next();
  });

  const signIn = (player) => ({
    token: jwt.sign({}, config.jwtSecret, { algorithm: 'HS256', subject: String(player._id), expiresIn: TOKEN_LIFE }),
    me: publicState(player),
  });

  function requirePlayer(req, res, next) {
    try {
      const token = /^Bearer (\S+)$/.exec(req.get('Authorization') ?? '')?.[1];
      req.playerId = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }).sub;
    } catch {
      throw new GameError(401, 'login_needed');
    }
    next();
  }

  app.get('/leaderboard', limits.lists, async (req, res) => res.json(await players.leaderboard()));
  app.post('/players/check', limits.checks, async (req, res) => res.json({ exists: await players.exists(req.body.name) }));
  app.post('/players', limits.newNames, async (req, res) => {
    res.status(201).json(signIn(await players.create(req.body.name, req.body.pin)));
  });
  app.post('/login', limits.wrongPins, async (req, res) => res.json(signIn(await players.login(req.body.name, req.body.pin))));

  app.get('/me', requirePlayer, limits.plays, async (req, res) => {
    const player = await players.byId(req.playerId);
    if (!player) throw new GameError(401, 'login_needed');
    res.json({ me: publicState(player) });
  });

  for (const [path, action] of Object.entries(ACTIONS)) {
    app.post(path, requirePlayer, limits.plays, async (req, res) => {
      const { player, result } = await players.update(req.playerId, (state) => action(state, req.body, { rng, now: now() }));
      res.json({ result, me: publicState(player) });
    });
  }

  app.use(() => {
    throw new GameError(404, 'not_found');
  });
  app.use(errorHandler);
  return app;
}
