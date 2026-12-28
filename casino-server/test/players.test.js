import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import jwt from 'jsonwebtoken';
import { JWT_SECRET, newPlayer, startTestApp } from './helpers.js';

const HOUR = 3_600_000;
let app;
before(async () => { app = await startTestApp(); });
after(() => app.close());

const create = (name, pin = '1234', options) => app.post('/players', { name, pin }, options);
const login = (name, pin, options) => app.post('/login', { name, pin }, options);

describe('names', () => {
  test('a new name gets an account with the starting money', async () => {
    assert.deepEqual((await app.post('/players/check', { name: 'Jozef' })).body, { exists: false });
    const res = await create('Jozef');
    assert.equal(res.status, 201);
    assert.deepEqual(res.body.me, { name: 'Jozef', chips: 1000, bank: 10000, score: 0, offer: null, round: null });
    assert.deepEqual((await app.post('/players/check', { name: ' jOZEF ' })).body, { exists: true });
    assert.equal((await app.request('GET', '/me', { token: res.body.token })).body.me.name, 'Jozef');
  });

  test('one name, one player, whatever the letter case, even in the same moment', async () => {
    const answers = await Promise.all([create('Ľudmila'), create('ľudmila'), create('ĽUDMILA')]);
    assert.deepEqual(answers.map((r) => r.status).sort(), [201, 409, 409]);
    assert.equal(answers.find((r) => r.status === 409).body.error, 'name_taken');
  });

  for (const name of ['a', 'x'.repeat(21), '', '   ', '--', '<b>hi</b>', 'a\nb', 'Аdmin', { $gt: '' }, null, 42, undefined]) {
    test(`the name ${JSON.stringify(name)} is refused`, async () => {
      for (const path of ['/players', '/players/check', '/login']) {
        const res = await app.post(path, { name, pin: '1234' });
        assert.equal(res.status, 400, path);
        assert.equal(res.body.error, 'bad_name');
      }
    });
  }

  for (const pin of ['123', '12345', 'abcd', '١٢٣٤', '', 1234, null, { $ne: 1 }]) {
    test(`the PIN ${JSON.stringify(pin)} is refused`, async () => {
      assert.equal((await create('Pinless', pin)).body.error, 'bad_pin');
      assert.equal((await login('Pinless', pin)).body.error, 'bad_pin');
    });
  }
});

describe('login', () => {
  test('the right PIN opens the account, spaces around the name do not matter', async () => {
    await create('Anna', '0007');
    const res = await login(' anna ', '0007');
    assert.equal(res.status, 200);
    assert.equal(res.body.me.name, 'Anna');
    assert.ok(res.body.token);
  });

  test('an unknown name says so', async () => {
    const res = await login('Nobody here', '1234');
    assert.deepEqual([res.status, res.body.error], [404, 'unknown_name']);
  });

  test('three wrong PINs lock the name for an hour, for the right PIN too', async () => {
    await create('Peter', '1111');
    for (const left of [2, 1, 0]) {
      const res = await login('Peter', '9999');
      assert.deepEqual([res.status, res.body], [401, { error: 'wrong_pin', triesLeft: left }]);
      app.world.time += 60_000;
    }
    const locked = await login('Peter', '1111');
    assert.deepEqual([locked.status, locked.body], [429, { error: 'locked', retryAfter: 57 * 60 }]);
    app.world.time += 57 * 60_000 - 1;
    assert.equal((await login('Peter', '1111')).status, 429);
    app.world.time += 1;
    assert.equal((await login('Peter', '1111')).status, 200);
  });

  test('the lock survives a restart of the server', async () => {
    await create('Restart', '1111');
    for (let i = 0; i < 3; i += 1) await login('Restart', '9999');
    const second = await startTestApp({ database: app.database });
    second.world.time = app.world.time;
    try {
      assert.equal((await second.post('/login', { name: 'Restart', pin: '1111' })).status, 429);
    } finally {
      await second.close();
    }
  });

  test('many wrong PINs in the same moment: only three are looked at', async () => {
    await create('Crowd', '1111');
    const answers = await Promise.all(Array.from({ length: 8 }, () => login('Crowd', '9999')));
    assert.equal(answers.filter((r) => r.status === 401).length, 3);
    assert.equal(answers.filter((r) => r.status === 429).length, 5);
  });

  test('a correct login starts the count again', async () => {
    await create('Clumsy', '1111');
    for (let round = 0; round < 2; round += 1) {
      await login('Clumsy', '9999');
      await login('Clumsy', '9999');
      assert.equal((await login('Clumsy', '1111')).status, 200);
    }
  });

  test('a locked name does not stop a player who is already in', async () => {
    const player = await newPlayer(app);
    for (let i = 0; i < 3; i += 1) await login(player.name, '9999');
    assert.equal((await player.me()).name, player.name);
  });
});

describe('tokens', () => {
  const me = (token) => app.request('GET', '/me', { token });

  test('no token, nonsense, another secret, no signature, too old: all refused', async () => {
    const { token } = await newPlayer(app);
    const { sub } = jwt.decode(token);
    const bad = [
      undefined,
      'nonsense',
      jwt.sign({ sub }, 'x'.repeat(40)),
      jwt.sign({ sub }, null, { algorithm: 'none' }),
      jwt.sign({ sub, exp: 1000 }, JWT_SECRET),
      jwt.sign({ sub: 'not-an-id' }, JWT_SECRET),
    ];
    for (const value of bad) {
      const res = await me(value);
      assert.deepEqual([res.status, res.body.error], [401, 'login_needed']);
    }
  });

  test('a token lasts 30 days', async () => {
    const { iat, exp } = jwt.decode((await newPlayer(app)).token);
    assert.equal(exp - iat, 30 * 24 * 3600);
  });

  test('the token of a deleted player does not open a new one with the same name', async () => {
    const old = await newPlayer(app);
    await app.db.collection('players').deleteOne({ name: old.name });
    await create(old.name, '4321');
    assert.equal((await me(old.token)).status, 401);
  });
});

describe('limits for one address', () => {
  test('ten wrong PINs across names, good logins do not count', async () => {
    const names = ['Net A', 'Net B', 'Net C', 'Net D'];
    for (const name of names) await create(name, '1111');
    for (let i = 0; i < 12; i += 1) assert.equal((await login('Net D', '1111', { ip: '10.9.9.1' })).status, 200);
    for (let i = 0; i < 10; i += 1) {
      const name = i < 9 ? names[Math.floor(i / 3)] : 'Net D';
      assert.equal((await login(name, '9999', { ip: '10.9.9.1' })).status, 401);
    }
    const res = await login('Net D', '1111', { ip: '10.9.9.1' });
    assert.deepEqual([res.status, res.body.error], [429, 'too_many_requests']);
    assert.equal((await login('Net D', '1111', { ip: '10.9.9.2' })).status, 200);
  });

  test('five new names an hour, refused ones do not count', async () => {
    const options = { ip: '10.9.9.3' };
    for (let i = 0; i < 3; i += 1) assert.equal((await create('x', '1234', options)).status, 400);
    for (let i = 0; i < 5; i += 1) assert.equal((await create(`Fresh ${i}`, '1234', options)).status, 201);
    assert.equal((await create('Fresh 5', '1234', options)).status, 429);
  });

  test('thirty name checks a minute', async () => {
    const check = () => app.post('/players/check', { name: 'Someone' }, { ip: '10.9.9.4' });
    for (let i = 0; i < 30; i += 1) assert.equal((await check()).status, 200);
    assert.equal((await check()).status, 429);
  });
});

describe('the outside', () => {
  test('a browser on the website may call it, others may not', async () => {
    const preflight = (origin) => app.request('OPTIONS', '/slots', { headers: { Origin: origin } });
    const good = await preflight('https://waldhauser.sk');
    assert.equal(good.status, 204);
    assert.equal(good.headers.get('access-control-allow-origin'), 'https://waldhauser.sk');
    assert.match(good.headers.get('access-control-allow-headers'), /Authorization/);
    assert.equal((await preflight('https://evil.example')).headers.get('access-control-allow-origin'), null);
  });

  test('health, unknown address, broken and too large bodies', async () => {
    assert.equal((await app.request('GET', '/healthz')).status, 200);
    assert.equal((await app.request('GET', '/readyz')).status, 200);
    assert.equal((await app.request('GET', '/nope')).status, 404);
    assert.equal((await app.post('/login', '{"name":')).status, 400);
    assert.equal((await app.post('/login', { name: 'x'.repeat(20_000) })).status, 413);
    assert.equal((await app.request('POST', '/login')).status, 400);
  });

  test('nothing secret is stored or sent', async () => {
    const player = await newPlayer(app);
    const stored = JSON.stringify(await app.db.collection('players').findOne({ name: player.name }));
    assert.ok(!stored.includes('1234"'));
    const { text } = await app.request('GET', '/me', { token: player.token });
    assert.doesNotMatch(text, /pin|_id|rev/i);
  });
});
