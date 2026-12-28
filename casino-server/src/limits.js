import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// The site sits behind Cloudflare, which writes the visitor's address here and overwrites anything
// the visitor sent. X-Forwarded-For is not used, because its first entry can be made up.
const address = (req) => ipKeyGenerator(req.get('CF-Connecting-IP')?.trim() || req.socket.remoteAddress || 'unknown');

const limit = (options) =>
  rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: address,
    handler: (req, res) => res.status(429).json({ error: 'too_many_requests' }),
    ...options,
  });

// These counters live in memory, so they start again with the server. The lock of a name after
// three wrong PINs does not: that one is in the database (players.js).
export const createLimits = () => ({
  lists: limit({ windowMs: MINUTE, limit: 300 }),
  checks: limit({ windowMs: MINUTE, limit: 30 }),
  wrongPins: limit({ windowMs: HOUR, limit: 10, skipSuccessfulRequests: true, requestWasSuccessful: (req, res) => res.statusCode !== 401 }),
  newNames: limit({ windowMs: HOUR, limit: 5, skipFailedRequests: true, requestWasSuccessful: (req, res) => res.statusCode === 201 }),
  plays: limit({ windowMs: MINUTE, limit: 240, keyGenerator: (req) => req.playerId }),
});
