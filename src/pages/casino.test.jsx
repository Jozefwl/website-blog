import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { act, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createRng } from '../lib/casino/rng.js';
import { slotPayout, spinReels } from '../lib/casino/slots.js';
import { createDeck, dealerPlay, isBlackjack, settle, shuffle } from '../lib/casino/blackjack.js';
import { roulettePayout, spinWheel } from '../lib/casino/roulette.js';

afterEach(() => {
  motionState.reduce = true;
  vi.useRealTimers();
});

vi.mock('../hooks/useServiceStatus.js', () => ({ useServiceStatus: () => ({ summary: null, error: null }) }));
vi.mock('../hooks/useMetrics.js', () => ({ useMetrics: () => ({ nodes: [], error: null }) }));
const motionState = vi.hoisted(() => ({ reduce: true }));
vi.mock('motion/react', async (importOriginal) => ({ ...(await importOriginal()), useReducedMotion: () => motionState.reduce }));

const { default: App } = await import('../App.jsx');
const { default: Casino } = await import('./Casino.jsx');
const { default: LoadBoundary } = await import('../components/common/LoadBoundary.jsx');

function fakeStorage(initial) {
  const data = new Map(initial == null ? [] : [['casino.chips', initial]]);
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}

const renderCasino = (props) =>
  render(
    <MemoryRouter initialEntries={['/casino']}>
      <Casino {...props} />
    </MemoryRouter>,
  );

const chips = () => Number(screen.getByTestId('chips').textContent);

const setBet = (chip) =>
  userEvent.click(within(screen.getByRole('group', { name: 'Bet' })).getByRole('button', { name: String(chip) }));

describe('Casino', () => {
  test('casino route lazy-loads', async () => {
    render(
      <MemoryRouter initialEntries={['/casino']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Casino' })).toBeInTheDocument();
  });

  test('noindex while mounted', () => {
    const { unmount } = renderCasino({ storage: fakeStorage() });
    expect(document.querySelector('meta[name="robots"][content="noindex"]')).not.toBeNull();
    unmount();
    expect(document.querySelector('meta[name="robots"][content="noindex"]')).toBeNull();
  });

  test('slots: bet is taken and payout credited', async () => {
    const reels = spinReels(createRng(11));
    renderCasino({ rng: createRng(11), storage: fakeStorage() });
    await setBet(10);
    await userEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1000 - 10 + slotPayout(reels, 10));
  });

  test('cannot bet more than you have', async () => {
    renderCasino({ storage: fakeStorage('5') });
    await setBet(10);
    expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled();
  });

  test('the picked bet is on top of every game, and stays when you switch', async () => {
    renderCasino({ rng: () => 0, storage: fakeStorage('5000') }); // three LEDs, 10x
    await setBet(1000);
    for (const [game, play] of [['Blackjack', 'Deal'], ['Roulette', 'Spin'], ['Slots', 'Spin']]) {
      fireEvent.click(screen.getByRole('button', { name: game }));
      const picker = screen.getByRole('group', { name: 'Bet' });
      expect(within(picker).getByRole('button', { name: '1000' })).toHaveAttribute('aria-pressed', 'true');
      const button = screen.getByRole('button', { name: play });
      expect(picker.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(5000 - 1000 + 10000);
  });

  test('All in bets everything that is left, and nothing at zero', async () => {
    renderCasino({ rng: () => 0.999, storage: fakeStorage('7') }); // three screws
    await setBet('All in');
    await userEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(70000);
  });

  test('All in with no chips cannot play', async () => {
    renderCasino({ storage: fakeStorage('0') });
    await setBet('All in');
    expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Auto spin' })).toBeDisabled();
  });

  // Opens JozefPay and waits out its (fake) loading time.
  function openGateway() {
    fireEvent.click(screen.getByRole('button', { name: 'Add funds' }));
    act(() => vi.advanceTimersByTime(15000));
    return screen.getByRole('dialog', { name: /JozefPay/ });
  }

  test('Add funds is always there, even with chips left', () => {
    renderCasino({ storage: fakeStorage() });
    expect(screen.getByRole('button', { name: 'Add funds' })).toBeInTheDocument();
  });

  test('JozefPay loads for a while before showing the form', () => {
    vi.useFakeTimers();
    renderCasino({ storage: fakeStorage(), gatewayRng: () => 0.5 }); // a 10 s wait
    fireEvent.click(screen.getByRole('button', { name: 'Add funds' }));
    const dialog = screen.getByRole('dialog', { name: /JozefPay/ });
    expect(within(dialog).getByRole('status')).toHaveTextContent(/connecting/i);
    expect(within(dialog).queryByLabelText('Amount')).toBeNull();
    act(() => vi.advanceTimersByTime(9999));
    expect(within(dialog).queryByLabelText('Amount')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(within(dialog).getByRole('heading', { name: 'Add funds' })).toBeInTheDocument();
    expect(within(dialog).getByText('€10,000.00')).toBeInTheDocument();
  });

  test('paying: processing for half a second, then a checkmark for 1 s, then it closes', () => {
    vi.useFakeTimers();
    const storage = fakeStorage();
    renderCasino({ storage, gatewayRng: () => 0.999999 }); // slow to connect, still fast to pay
    const dialog = openGateway();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '5000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Pay/ }));

    expect(within(dialog).getByRole('status')).toHaveTextContent(/processing transaction/i);
    act(() => vi.advanceTimersByTime(499));
    expect(chips()).toBe(1000); // nothing moves while processing
    expect(within(dialog).getByRole('status')).toHaveTextContent(/processing transaction/i);

    act(() => vi.advanceTimersByTime(1));
    expect(within(dialog).getByRole('status')).toHaveTextContent(/payment successful/i);
    expect(within(dialog).getByTestId('checkmark')).toBeInTheDocument();
    expect(chips()).toBe(6000);
    expect(storage.getItem('jozefpay.bank')).toBe('5000');

    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(chips()).toBe(6000);
  });

  test('a payment in progress cannot be closed halfway', () => {
    vi.useFakeTimers();
    renderCasino({ storage: fakeStorage() });
    const dialog = openGateway();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '300' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Pay/ }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDisabled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(11000));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(chips()).toBe(1300);
  });

  test('more than the bank holds: red insufficient balance, cannot pay', () => {
    vi.useFakeTimers();
    renderCasino({ storage: fakeStorage() });
    const dialog = openGateway();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '10001' } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Insufficient balance');
    expect(within(dialog).getByRole('button', { name: /^Pay/ })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '10000' } });
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(within(dialog).getByRole('button', { name: /^Pay/ })).toBeEnabled();
  });

  test('cancel and Escape close JozefPay without paying', () => {
    vi.useFakeTimers();
    renderCasino({ storage: fakeStorage() });
    let dialog = openGateway();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '500' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    dialog = openGateway();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(chips()).toBe(1000);
  });

  test('the gateway carries the small-print disclaimer', () => {
    vi.useFakeTimers();
    renderCasino({ storage: fakeStorage() });
    expect(openGateway()).toHaveTextContent(/fictional/i);
  });

  test('blackjack: deal, stand settles', async () => {
    const seed = 21;
    const deck = shuffle(createDeck(), createRng(seed));
    const player = [deck[0], deck[2]];
    let dealer = [deck[1], deck[3]];
    if (!isBlackjack(player) && !isBlackjack(dealer)) dealer = dealerPlay(dealer, deck.slice(4)).hand;
    const expected = 1000 - 10 + Math.floor(settle(player, dealer, 10));

    renderCasino({ rng: createRng(seed), storage: fakeStorage() });
    await userEvent.click(screen.getByRole('button', { name: 'Blackjack' }));
    await setBet(10);
    await userEvent.click(screen.getByRole('button', { name: 'Deal' }));
    const stand = screen.queryByRole('button', { name: 'Stand' });
    if (stand) await userEvent.click(stand);
    expect(chips()).toBe(expected);
  });

  const field = (name) => within(screen.getByRole('group', { name: 'Bet on' })).getByRole('button', { name });
  const openRoulette = (props) => {
    renderCasino({ storage: fakeStorage(), ...props });
    fireEvent.click(screen.getByRole('button', { name: 'Roulette' }));
  };

  test('roulette: nothing on the table, nothing to spin', () => {
    openRoulette();
    expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Give up' })).toBeDisabled();
  });

  test('roulette: several bets, paid together, kept for the next spin, cleared by Give up', async () => {
    openRoulette({ rng: () => 7.5 / 37 }); // always 7, a red number
    fireEvent.click(field('Red'));
    fireEvent.click(field(/^Red/));
    await setBet(50);
    fireEvent.click(field('7'));
    expect(field('Red, Bet 20')).toBeInTheDocument();
    expect(screen.getByText('At stake: 70 chips')).toBeInTheDocument();
    expect(chips()).toBe(1000); // chips are taken on Spin, not before
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1000 - 70 + 40 + 1800);
    expect(field('Red, Bet 20')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Give up' }));
    expect(field('Red')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled();
  });

  test('roulette: the table never holds more than you have', async () => {
    openRoulette({ storage: fakeStorage('120'), rng: () => 0 }); // zero: everything loses
    await setBet(100);
    fireEvent.click(field('Black'));
    fireEvent.click(field(/^Black/)); // a second 100 does not fit
    expect(field('Black, Bet 100')).toBeInTheDocument();
    await setBet('All in'); // only what is not on the table yet
    fireEvent.click(field('17'));
    expect(field('17, Bet 20')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(0);
    expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled(); // the bets cost more than is left
  });

  test('roulette: getting back less than you bet is not a win', async () => {
    openRoulette({ rng: () => 7.5 / 37 });
    fireEvent.click(field('Red'));
    await setBet(50);
    fireEvent.click(field('8'));
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1000 - 60 + 20);
    expect(screen.queryByText('Double or nothing?')).toBeNull();
  });

  test('a casino chunk that fails to load shows a reload message, not a blank site', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    function Broken() {
      throw new Error('Failed to fetch dynamically imported module');
    }
    render(
      <LoadBoundary>
        <Broken />
      </LoadBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/couldn't load/i);
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    console.error.mockRestore();
  });

  test('roulette: red bet settles', async () => {
    const result = spinWheel(createRng(5));
    renderCasino({ rng: createRng(5), storage: fakeStorage() });
    await userEvent.click(screen.getByRole('button', { name: 'Roulette' }));
    await setBet(10);
    fireEvent.click(field('Red'));
    await userEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1000 - 10 + roulettePayout({ type: 'red' }, result, 10));
  });

  test('slots: the legend shows every payout', () => {
    renderCasino({ storage: fakeStorage() });
    const legend = screen.getByRole('table', { name: 'Payouts' });
    for (const text of ['10000x', '100x', '50x', '20x', '10x']) expect(legend).toHaveTextContent(text);
    expect(legend).toHaveTextContent(/jackpot/i);
  });

  test('slots with motion: reels spin, then the win is paid', () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    const reels = spinReels(createRng(11));
    renderCasino({ rng: createRng(11), storage: fakeStorage() });
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByRole('button', { name: 'Spinning…' })).toBeDisabled();
    expect(chips()).toBe(990);
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByRole('button', { name: 'Spin' })).toBeEnabled();
    expect(chips()).toBe(990 + slotPayout(reels, 10));
  });

  // rng values: 0 -> LED, 0.4 -> FAN, 0.65 -> DRIVE.
  test.each([
    ['the first two differ', [0, 0.4, 0.4], 1940],
    ['the first two match, however it ends', [0, 0, 0.4], 3440],
    ['all three match', [0, 0, 0], 3440],
  ])('slots: the last reel stops on time when %s', (_, values, ms) => {
    motionState.reduce = false;
    vi.useFakeTimers();
    const rng = vi.fn(() => values[(rng.mock.calls.length - 1) % 3]);
    renderCasino({ rng, storage: fakeStorage() });
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    act(() => vi.advanceTimersByTime(ms - 1));
    expect(chips()).toBe(990);
    expect(screen.getByRole('button', { name: 'Spinning…' })).toBeDisabled();
    expect(screen.queryByText(/chips$|No match/)).toBeNull(); // nothing gives the result away
    act(() => vi.advanceTimersByTime(1));
    expect(chips()).toBe(values[2] === 0 ? 1090 : 990);
    expect(rng).toHaveBeenCalledTimes(3); // the extra rows never use the game's rng
  });

  test('slots: the middle row shows what was drawn', () => {
    const reels = spinReels(createRng(11));
    renderCasino({ rng: createRng(11), storage: fakeStorage() });
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    const names = { cpu: 'CPU', ram: 'RAM', drive: 'DRIVE', led: 'LED', fan: 'FAN', screw: 'SCREW' };
    expect(screen.getAllByRole('img').map((img) => img.getAttribute('aria-label'))).toEqual(reels.map((s) => names[s]));
  });

  test('roulette with motion: the ball ends in the winning pocket', () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    const result = spinWheel(createRng(5));
    openRoulette({ rng: createRng(5) });
    fireEvent.click(field('Red'));
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByRole('button', { name: 'Spinning…' })).toBeDisabled();
    expect(field('Red, Bet 10')).toBeDisabled();
    act(() => vi.advanceTimersByTime(4999));
    expect(chips()).toBe(990);
    expect(screen.getByTestId('ball')).not.toHaveAttribute('data-pocket');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByTestId('ball')).toHaveAttribute('data-pocket', String(result));
    expect(chips()).toBe(1000 - 10 + roulettePayout({ type: 'red' }, result, 10));
  });
});
