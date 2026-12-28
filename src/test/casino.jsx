import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ACTIONS, roundView } from '../../casino-server/src/games.js';
import { CasinoError } from '../lib/casino/api.js';

// The casino server without network and database: the same rules (casino-server/src/games.js), one
// player, the interface of createCasinoApi(). `server.fail = 'code'` breaks every request until cleared.
export function fakeCasino({ signedIn = true, rng = Math.random, lists = { winners: [], losers: [] }, known = {}, ...player } = {}) {
  let time = 0;
  const state = { name: 'Jozef', chips: 1000, bank: 10000, score: 0, scoreAt: 0, offer: null, round: null, contractAt: -1e9, ...player };
  const view = () => {
    const { name, chips, bank, score, offer, round } = state;
    return structuredClone({ name, chips, bank, score, offer, round: round && roundView(round) });
  };
  const server = { state, rng, lists, known, signedIn, fail: null, calls: [] };
  const answer = async (call, fn) => {
    server.calls.push(call);
    if (server.fail) throw new CasinoError(server.fail, server.failDetails);
    return fn();
  };
  const enter = (name) => {
    server.signedIn = true;
    state.name = name;
    return view();
  };
  server.api = {
    signedIn: () => server.signedIn,
    leaderboard: () => answer('leaderboard', () => server.lists),
    exists: (name) => answer('exists', () => name in known),
    create: (name, pin) => answer('create', () => {
      if (name in known) throw new CasinoError('name_taken');
      known[name] = pin;
      return enter(name);
    }),
    login: (name, pin) => answer('login', () => {
      if (known[name] !== pin) throw new CasinoError('wrong_pin', { triesLeft: 2 });
      return enter(name);
    }),
    logOut: () => { server.signedIn = false; },
    me: () => answer('me', view),
    act: (path, body) => answer(path, () => {
      time += 5000;
      let done;
      try {
        done = ACTIONS[path](state, structuredClone(body), { rng: () => server.rng(), now: time });
      } catch (error) {
        throw new CasinoError(error.body.error, error.body);
      }
      Object.assign(state, done.state);
      return { result: structuredClone(done.result), me: view() };
    }),
  };
  return server;
}

// Lets every answered request reach the page. Works with real and with fake timers.
export const flush = () =>
  act(async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });

export async function click(element) {
  fireEvent.click(element);
  await flush();
}

export async function renderCasino(Casino, { gatewayRng, ...options } = {}) {
  const server = fakeCasino(options);
  const page = render(
    <MemoryRouter initialEntries={['/casino']}>
      <Casino api={server.api} gatewayRng={gatewayRng} />
    </MemoryRouter>,
  );
  await flush();
  return { ...page, server };
}

export const chips = () => Number(screen.getByTestId('chips').textContent);
export const setBet = (chip) => click(within(screen.getByRole('group', { name: 'Bet' })).getByRole('button', { name: String(chip) }));

/** Repeats a list of random numbers forever. */
export const cycle = (values) => {
  let i = 0;
  return () => values[i++ % values.length];
};
