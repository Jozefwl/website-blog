import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

export const JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
const PIN_PEPPER = 'test-pepper-test-pepper-test-pepper-1234';

/** The real app on a random port. `database` lets two apps share one, like a restart. */
export async function startTestApp({ database = `test-${randomUUID()}` } = {}) {
  const config = loadConfig({ MONGODB_URI: process.env.TEST_MONGO_URI, JWT_SECRET, PIN_PEPPER });
  const client = await new MongoClient(config.mongoUri).connect();
  const db = client.db(database);
  // Tests set these: the time, and the random numbers the games will draw (null = real ones).
  const world = { time: Date.UTC(2026, 11, 28), random: null };
  const app = await createApp({
    db,
    config,
    now: () => world.time,
    rng: () => (world.random ? world.random() : Math.random()),
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;

  // Every request comes from a fresh address, unless the test names one.
  async function request(method, path, { body, token, ip = randomIp(), headers = {} } = {}) {
    const response = await fetch(url + path, {
      method,
      headers: {
        'CF-Connecting-IP': ip,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, text, body: text.startsWith('{') ? JSON.parse(text) : undefined };
  }

  return {
    db,
    database,
    world,
    request,
    post: (path, body, options) => request('POST', path, { body, ...options }),
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await client.close();
    },
  };
}

export const randomIp = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250)).join('.')}`;

let counter = 0;

/** A new player, optionally with some fields set straight in the database. */
export async function newPlayer(app, fields) {
  counter += 1;
  const name = `Player ${counter}`;
  const res = await app.post('/players', { name, pin: '1234' });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${res.text}`);
  if (fields) await app.db.collection('players').updateOne({ name }, { $set: fields });
  const { token } = res.body;
  return {
    name,
    token,
    me: async () => (await app.request('GET', '/me', { token })).body.me,
    act: (path, body = {}) => app.post(path, body, { token }),
  };
}
