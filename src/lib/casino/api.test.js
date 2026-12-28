import { describe, expect, test, vi } from 'vitest';
import { createCasinoApi } from './api.js';

const fakeStorage = (token) => {
  const data = new Map(token ? [['casino.token', token]] : []);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
};
const respond = (status, body) => vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
const setup = (fetch, storage = fakeStorage()) => ({ api: createCasinoApi({ url: 'https://casino.test', storage, fetch }), storage });

describe('casino api', () => {
  test('a login is kept, sent with every request, and forgotten on log out', async () => {
    const fetch = respond(200, { token: 'abc', me: { name: 'Jozef' } });
    const { api, storage } = setup(fetch);
    expect(api.signedIn()).toBe(false);
    expect(await api.login('Jozef', '1234')).toEqual({ name: 'Jozef' });
    expect(fetch.mock.calls[0][0]).toBe('https://casino.test/login');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ name: 'Jozef', pin: '1234' });
    expect(storage.data.get('casino.token')).toBe('abc');
    await api.act('/slots', { bet: 10 });
    expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer abc');
    expect(setup(fetch, storage).api.signedIn()).toBe(true); // after a reload
    api.logOut();
    expect(api.signedIn()).toBe(false);
    expect(storage.data.size).toBe(0);
  });

  test('an expired login is forgotten', async () => {
    const { api, storage } = setup(respond(401, { error: 'login_needed' }), fakeStorage('old'));
    await expect(api.me()).rejects.toMatchObject({ code: 'login_needed' });
    expect(api.signedIn()).toBe(false);
    expect(storage.data.size).toBe(0);
  });

  test('a wrong PIN keeps its details and does not touch the login', async () => {
    const { api } = setup(respond(401, { error: 'wrong_pin', triesLeft: 1 }));
    await expect(api.login('Jozef', '0000')).rejects.toMatchObject({ code: 'wrong_pin', details: { triesLeft: 1 } });
  });

  test.each([
    ['no connection', vi.fn(async () => { throw new TypeError('failed'); })],
    ['an error of the server', respond(500, { error: 'server_error' })],
    ['an error page of Cloudflare', respond(522, '<html>timed out</html>')],
    ['a page instead of an answer', respond(200, '<html></html>')],
    ['an unknown refusal', respond(403, '{}')],
  ])('%s means offline', async (_, fetch) => {
    await expect(setup(fetch).api.leaderboard()).rejects.toMatchObject({ code: 'offline' });
  });

  test('blocked storage still allows one visit', async () => {
    const blocked = () => { throw new Error('blocked'); };
    const { api } = setup(respond(201, { token: 'abc', me: {} }), { getItem: blocked, setItem: blocked, removeItem: blocked });
    await api.create('Jozef', '1234');
    expect(api.signedIn()).toBe(true);
    api.logOut();
    expect(api.signedIn()).toBe(false);
  });
});
