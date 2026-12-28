import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { act } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { chips, click, cycle, flush, renderCasino as renderPage } from '../test/casino.jsx';
import { slotRandoms } from '../test/slotRandoms.js';
import { stackedRandoms } from '../test/stackDeck.js';

vi.mock('motion/react', async (importOriginal) => ({ ...(await importOriginal()), useReducedMotion: () => true }));
const { default: Casino } = await import('./Casino.jsx');
const renderCasino = (options) => renderPage(Casino, options);
afterEach(() => vi.useRealTimers());

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const go = () => click(screen.getByRole('button', { name: 'Enter casino' }));
const OFFLINE = 'The casino lost its bet for electric bill money. Server offline.';

describe('the door', () => {
  test('a new name creates a PIN and plays', async () => {
    const { server } = await renderCasino({ signedIn: false });
    expect(screen.queryByRole('button', { name: 'Spin' })).toBeNull();
    type('Enter name', 'Fero');
    await go();
    const pin = screen.getByLabelText('Create PIN (4 digits)');
    expect(pin).toHaveFocus();
    expect(pin).toHaveAttribute('type', 'password');
    type('Create PIN (4 digits)', '12a3');
    expect(pin).toHaveValue('123'); // digits only
    expect(screen.getByRole('button', { name: 'Enter casino' })).toBeDisabled();
    type('Create PIN (4 digits)', '1234');
    await go();
    expect(server.known.Fero).toBe('1234');
    expect(screen.getByRole('button', { name: 'Spin' })).toBeInTheDocument();
    expect(screen.getByText('Fero')).toBeInTheDocument();
  });

  test('a known name enters its PIN; a wrong one says how many tries are left', async () => {
    await renderCasino({ signedIn: false, known: { Anna: '1111' } });
    type('Enter name', 'Anna');
    await go();
    type('Enter PIN', '9999');
    await go();
    expect(screen.getByRole('alert')).toHaveTextContent('Wrong PIN. Tries left: 2');
    expect(screen.getByLabelText('Enter PIN')).toHaveValue('');
    type('Enter PIN', '1111');
    await go();
    expect(screen.getByText('Anna')).toBeInTheDocument();
  });

  test.each([
    ['locked', { retryAfter: 3361 }, 'Too many wrong PINs. Try again in 57 min.'],
    ['too_many_requests', {}, 'Too many tries. Come back later.'],
  ])('%s is explained', async (code, details, text) => {
    const { server } = await renderCasino({ signedIn: false, known: { Anna: '1111' } });
    type('Enter name', 'Anna');
    await go();
    type('Enter PIN', '1111');
    Object.assign(server, { fail: code, failDetails: details });
    await go();
    expect(screen.getByRole('alert')).toHaveTextContent(text);
  });

  test('a name taken in the same moment asks for its PIN; another name starts over', async () => {
    const { server } = await renderCasino({ signedIn: false });
    type('Enter name', 'Fero');
    await go();
    server.known.Fero = '0000';
    type('Create PIN (4 digits)', '1234');
    await go();
    expect(screen.getByLabelText('Enter PIN')).toBeInTheDocument();
    type('Enter name', 'Ferko');
    expect(screen.queryByLabelText('Enter PIN')).toBeNull();
  });

  test.each(['', 'a', '  ', '<b>', 'x@y'])('%j cannot be sent', async (name) => {
    await renderCasino({ signedIn: false });
    type('Enter name', name);
    expect(screen.getByRole('button', { name: 'Enter casino' })).toBeDisabled();
  });

  test('log out returns to the door', async () => {
    const { server } = await renderCasino();
    await click(screen.getByRole('button', { name: 'Log out' }));
    expect(server.signedIn).toBe(false);
    expect(screen.getByLabelText('Enter name')).toBeInTheDocument();
  });
});

describe('the two lists', () => {
  const lists = { winners: [{ name: 'Fero', score: 12400 }, { name: 'Jozef', score: 90 }], losers: [{ name: 'Peter', score: -98000 }] };

  test('everybody sees them, also before login; the own name is marked after it', async () => {
    const { unmount } = await renderCasino({ signedIn: false, lists });
    const winners = screen.getByRole('region', { name: 'Biggest gamblers' });
    expect(within(winners).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1.Fero+12.4k', '2.Jozef+90']);
    expect(screen.getByRole('region', { name: 'Losers' })).toHaveTextContent('1.Peter−98k');
    expect(document.querySelector('[aria-current]')).toBeNull();
    unmount();
    await renderCasino({ lists });
    expect(document.querySelector('[data-list] [aria-current]')).toHaveTextContent('Jozef');
  });

  test('an empty list shows a dash', async () => {
    await renderCasino({ signedIn: false });
    expect(screen.getByRole('region', { name: 'Losers' })).toHaveTextContent('Losers—');
  });

  test('they refresh soon after a round and every minute', async () => {
    vi.useFakeTimers();
    const { server } = await renderCasino({ rng: () => 0 });
    const asked = () => server.calls.filter((call) => call === 'leaderboard').length;
    expect(asked()).toBe(1);
    await click(screen.getByRole('button', { name: 'Spin' }));
    await click(screen.getByRole('button', { name: 'Spin' }));
    act(() => vi.advanceTimersByTime(1000));
    expect(asked()).toBe(2);
    act(() => vi.advanceTimersByTime(59_000));
    expect(asked()).toBe(3);
    await flush();
  });
});

describe('when things go wrong', () => {
  test('server down at the start: one message, and Reload tries again', async () => {
    const { server } = await renderCasino({ signedIn: false });
    Object.assign(server, { fail: 'offline' });
    type('Enter name', 'Fero');
    await go();
    expect(screen.getByRole('alert')).toHaveTextContent(OFFLINE);
    expect(screen.queryByLabelText('Enter name')).toBeNull();
    server.fail = null;
    await click(screen.getByRole('button', { name: 'Reload' }));
    expect(screen.getByLabelText('Enter name')).toBeInTheDocument();
  });

  test('an expired login goes back to the door', async () => {
    const { server } = await renderCasino();
    server.fail = 'login_needed';
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByLabelText('Enter name')).toBeInTheDocument();
  });

  test('a lost answer is not bet again: the page asks how things stand', async () => {
    const { server } = await renderCasino({ rng: cycle(slotRandoms('led', 'fan', 'drive')) });
    const { act: play } = server.api;
    server.api.act = async (...args) => {
      await play(...args); // booked by the server, but the answer gets lost
      throw Object.assign(new Error('offline'), { code: 'offline' });
    };
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(server.calls.filter((call) => call === '/slots')).toHaveLength(1);
    expect(chips()).toBe(990);
    expect(screen.getByRole('button', { name: 'Spin' })).toBeEnabled();
  });

  test('too many requests: a note, and the games stay', async () => {
    const { server } = await renderCasino();
    server.fail = 'too_many_requests';
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Too many tries. Come back later.');
    expect(screen.getByRole('button', { name: 'Spin' })).toBeEnabled();
    expect(chips()).toBe(1000);
  });

  test('a blackjack round left open goes on after a reload', async () => {
    const first = await renderCasino({ rng: cycle(stackedRandoms('10♠', '10♥', '9♦', '8♣')) });
    await click(screen.getByRole('button', { name: 'Blackjack' }));
    await click(screen.getByRole('button', { name: 'Deal' }));
    const { round, chips: left } = first.server.state;
    first.unmount();
    await renderCasino({ round, chips: left });
    expect(chips()).toBe(990);
    expect(screen.getByRole('img', { name: '9♦' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'hidden card' })).toBeInTheDocument();
    await click(screen.getByRole('button', { name: 'Stand' }));
    await waitFor(() => expect(chips()).toBe(1010));
  });
});

test('cashing out takes the "Double or nothing" offer away', async () => {
  vi.useFakeTimers();
  await renderCasino({ rng: () => 0, gatewayRng: () => 0 });
  await click(screen.getByRole('button', { name: 'Spin' }));
  expect(screen.getByText('Double or nothing?')).toBeInTheDocument();
  await click(screen.getByRole('button', { name: 'Add funds' }));
  act(() => vi.advanceTimersByTime(5000));
  await click(screen.getByRole('button', { name: 'Cash out from casino' }));
  type('Amount', '1040');
  await click(screen.getByRole('button', { name: /^Cash out €/ }));
  act(() => vi.advanceTimersByTime(500));
  await flush();
  expect(chips()).toBe(0);
  expect(screen.queryByText('Double or nothing?')).toBeNull();
});
