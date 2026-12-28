import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

// There are only 10,000 PINs, so a slow hash alone would not protect a stolen database. The pepper
// is mixed in first and is never stored there.
export function createPins(pepper) {
  const derive = (pin, salt) => scryptAsync(createHmac('sha256', pepper).update(pin).digest(), salt, 32, COST);
  return {
    async hash(pin) {
      const salt = randomBytes(16);
      return `${salt.toString('base64url')}.${(await derive(pin, salt)).toString('base64url')}`;
    },
    async matches(pin, stored) {
      const [salt, hash] = stored.split('.').map((part) => Buffer.from(part, 'base64url'));
      return timingSafeEqual(await derive(pin, salt), hash);
    },
  };
}
