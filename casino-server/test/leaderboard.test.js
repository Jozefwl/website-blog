import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startTestApp } from './helpers.js';

let app;
before(async () => { app = await startTestApp(); });
after(() => app.close());

const lists = async () => (await app.request('GET', '/leaderboard')).body;
const player = (name, score, scoreAt = 0) => ({ key: name.toLowerCase(), name, score, scoreAt, chips: 5, bank: 5 });

test('empty at first, open to everybody', async () => {
  assert.deepEqual(await lists(), { winners: [], losers: [] });
});

test('fifteen best and fifteen worst; zero is on neither; money held does not matter', async () => {
  const many = Array.from({ length: 20 }, (_, i) => [player(`Up ${i}`, (i + 1) * 10), player(`Down ${i}`, -(i + 1) * 10)]).flat();
  await app.db.collection('players').insertMany([...many, { ...player('Rich', 0), chips: 1e9, bank: 1e9 }]);
  const { winners, losers } = await lists();
  assert.equal(winners.length, 15);
  assert.equal(losers.length, 15);
  assert.deepEqual(winners[0], { name: 'Up 19', score: 200 }); // name and score, nothing else
  assert.deepEqual(losers[0], { name: 'Down 19', score: -200 });
  assert.equal(winners[14].score, 60);
  assert.equal(losers[14].score, -60);
});

test('equal scores: who got there first is higher', async () => {
  await app.db.collection('players').insertMany([
    player('Late win', 900, 200), player('Early win', 900, 100),
    player('Late loss', -900, 200), player('Early loss', -900, 100),
  ]);
  const { winners, losers } = await lists();
  assert.deepEqual(winners.slice(0, 2).map((p) => p.name), ['Early win', 'Late win']);
  assert.deepEqual(losers.slice(0, 2).map((p) => p.name), ['Early loss', 'Late loss']);
});
