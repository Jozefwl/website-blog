import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/config.js';

const env = { MONGODB_URI: 'mongodb://x/casino', JWT_SECRET: 'j'.repeat(32), PIN_PEPPER: 'p'.repeat(32) };

test('the server does not start without its secrets', () => {
  assert.equal(loadConfig(env).port, 5000);
  for (const key of Object.keys(env)) assert.throws(() => loadConfig({ ...env, [key]: undefined }), new RegExp(key));
  assert.throws(() => loadConfig({ ...env, JWT_SECRET: 'short' }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ ...env, PIN_PEPPER: 'short' }), /PIN_PEPPER/);
});

test('only the website may call it from a browser; localhost only outside production', () => {
  assert.deepEqual(loadConfig({ ...env, NODE_ENV: 'production' }).origins, ['https://waldhauser.sk', 'https://www.waldhauser.sk']);
  assert.ok(loadConfig(env).origins.includes('http://localhost:3000'));
});
