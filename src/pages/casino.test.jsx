import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { slotRandoms } from '../test/slotRandoms.js';
import { chips, click, cycle, flush, renderCasino as renderPage, setBet } from '../test/casino.jsx';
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

const renderCasino = (options) => renderPage(Casino, options);
const tick = async (ms) => {
  act(() => vi.advanceTimersByTime(ms));
  await flush();
};

describe('Casino', () => {
  test('casino route lazy-loads, also with its server down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('no network'); }));
    render(
      <MemoryRouter initialEntries={['/casino']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Casino' })).toBeInTheDocument();
    expect(await screen.findByText(/Server offline/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  test('noindex while mounted', async () => {
    const { unmount } = await renderCasino();
    expect(document.querySelector('meta[name="robots"][content="noindex"]')).not.toBeNull();
    unmount();
    expect(document.querySelector('meta[name="robots"][content="noindex"]')).toBeNull();
  });

  test('slots: bet is taken and payout credited', async () => {
    const reels = spinReels(createRng(11));
    await renderCasino({ rng: createRng(11) });
    await setBet(10);
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1000 - 10 + slotPayout(reels, 10));
  });

  test('cannot bet more than you have', async () => {
    await renderCasino({ chips: 5 });
    await setBet(10);
    expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled();
  });

  test('the picked bet is on top of every game, and stays when you switch', async () => {
    await renderCasino({ rng: () => 0, chips: 5000 }); // three LEDs, 5x
    await setBet(1000);
    for (const [game, play] of [['Blackjack', 'Deal'], ['Roulette', 'Spin'], ['Slots', 'Spin']]) {
      await click(screen.getByRole('button', { name: game }));
      const picker = screen.getByRole('group', { name: 'Bet' });
      expect(within(picker).getByRole('button', { name: '1000' })).toHaveAttribute('aria-pressed', 'true');
      const button = screen.getByRole('button', { name: play });
      expect(picker.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(5000 - 1000 + 5000);
  });

  test('All in bets everything that is left, and nothing at zero', async () => {
    await renderCasino({ rng: cycle(slotRandoms('screw', 'screw', 'screw')), chips: 7 });
    await setBet('All in');
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(2450);
  });

  test('All in with no chips cannot play', async () => {
    await renderCasino({ chips: 0 });
    await setBet('All in');
    expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Auto spin' })).toBeDisabled();
  });

  // Opens JozefPay and waits out its (fake) loading time.
  async function openGateway() {
    await click(screen.getByRole('button', { name: 'Add funds' }));
    await tick(15000);
    return screen.getByRole('dialog', { name: /JozefPay/ });
  }

  test('Add funds is always there, even with chips left', async () => {
    await renderCasino();
    expect(screen.getByRole('button', { name: 'Add funds' })).toBeInTheDocument();
  });

  test('JozefPay loads for a while before showing the form', async () => {
    vi.useFakeTimers();
    await renderCasino({ gatewayRng: () => 0.5 }); // a 10 s wait
    await click(screen.getByRole('button', { name: 'Add funds' }));
    const dialog = screen.getByRole('dialog', { name: /JozefPay/ });
    expect(within(dialog).getByRole('status')).toHaveTextContent(/connecting/i);
    expect(within(dialog).queryByLabelText('Amount')).toBeNull();
    await tick(9999);
    expect(within(dialog).queryByLabelText('Amount')).toBeNull();
    await tick(1);
    expect(within(dialog).getByRole('heading', { name: 'Add funds' })).toBeInTheDocument();
    expect(within(dialog).getByText('€10,000.00')).toBeInTheDocument();
  });

  test('paying: processing for half a second, then a checkmark for 1 s, then it closes', async () => {
    vi.useFakeTimers();
    const { server } = await renderCasino({ gatewayRng: () => 0.999999 }); // slow to connect, still fast to pay
    const dialog = await openGateway();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '5000' } });
    await click(within(dialog).getByRole('button', { name: /^Pay/ }));

    expect(within(dialog).getByRole('status')).toHaveTextContent(/processing transaction/i);
    await tick(499);
    expect(chips()).toBe(1000); // nothing moves while processing
    expect(within(dialog).getByRole('status')).toHaveTextContent(/processing transaction/i);

    await tick(1);
    expect(within(dialog).getByRole('status')).toHaveTextContent(/payment successful/i);
    expect(within(dialog).getByTestId('checkmark')).toBeInTheDocument();
    expect(chips()).toBe(6000);
    expect(server.state.bank).toBe(5000);

    await tick(1000);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(chips()).toBe(6000);
  });

  test('a payment in progress cannot be closed halfway', async () => {
    vi.useFakeTimers();
    await renderCasino();
    const dialog = await openGateway();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '300' } });
    await click(within(dialog).getByRole('button', { name: /^Pay/ }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDisabled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await tick(500);
    await tick(1000);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(chips()).toBe(1300);
  });

  test('more than the bank holds: red insufficient balance, cannot pay', async () => {
    vi.useFakeTimers();
    await renderCasino();
    const dialog = await openGateway();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '10001' } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Insufficient balance');
    expect(within(dialog).getByRole('button', { name: /^Pay/ })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '10000' } });
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(within(dialog).getByRole('button', { name: /^Pay/ })).toBeEnabled();
  });

  test('cancel and Escape close JozefPay without paying', async () => {
    vi.useFakeTimers();
    await renderCasino();
    let dialog = await openGateway();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '500' } });
    await click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    dialog = await openGateway();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(chips()).toBe(1000);
  });

  test('the gateway carries the small-print disclaimer', async () => {
    vi.useFakeTimers();
    await renderCasino();
    expect(await openGateway()).toHaveTextContent(/fictional/i);
  });

  test('blackjack: deal, stand settles', async () => {
    const seed = 21;
    const deck = shuffle(createDeck(), createRng(seed));
    const player = [deck[0], deck[2]];
    let dealer = [deck[1], deck[3]];
    if (!isBlackjack(player) && !isBlackjack(dealer)) dealer = dealerPlay(dealer, deck.slice(4)).hand;
    const expected = 1000 - 10 + Math.floor(settle(player, dealer, 10));

    await renderCasino({ rng: createRng(seed) });
    await click(screen.getByRole('button', { name: 'Blackjack' }));
    await setBet(10);
    await click(screen.getByRole('button', { name: 'Deal' }));
    const stand = screen.queryByRole('button', { name: 'Stand' });
    if (stand) await click(stand);
    expect(chips()).toBe(expected);
  });

  const field = (name) => within(screen.getByRole('group', { name: 'Bet on' })).getByRole('button', { name });
  const openRoulette = async (props) => {
    await renderCasino(props);
    await click(screen.getByRole('button', { name: 'Roulette' }));
  };

  test('roulette: nothing on the table, nothing to spin', async () => {
    await openRoulette();
    expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Give up' })).toBeDisabled();
  });

  test('roulette: several bets, paid together, kept for the next spin, cleared by Give up', async () => {
    await openRoulette({ rng: () => 7.5 / 37 }); // always 7, a red number
    await click(field('Red'));
    await click(field(/^Red/));
    await setBet(50);
    await click(field('7'));
    expect(field('Red, Bet 20')).toBeInTheDocument();
    expect(screen.getByText('At stake: 70 chips')).toBeInTheDocument();
    expect(chips()).toBe(1000); // chips are taken on Spin, not before
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1000 - 70 + 40 + 1800);
    expect(field('Red, Bet 20')).toBeInTheDocument();
    await click(screen.getByRole('button', { name: 'Give up' }));
    expect(field('Red')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled();
  });

  test('roulette: the table never holds more than you have', async () => {
    await openRoulette({ chips: 120, rng: () => 0 }); // zero: everything loses
    await setBet(100);
    await click(field('Black'));
    await click(field(/^Black/)); // a second 100 does not fit
    expect(field('Black, Bet 100')).toBeInTheDocument();
    await setBet('All in'); // only what is not on the table yet
    await click(field('17'));
    expect(field('17, Bet 20')).toBeInTheDocument();
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(0);
    expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled(); // the bets cost more than is left
  });

  test('roulette: getting back less than you bet is not a win', async () => {
    await openRoulette({ rng: () => 7.5 / 37 });
    await click(field('Red'));
    await setBet(50);
    await click(field('8'));
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1000 - 60 + 20);
    expect(screen.queryByText('Double or nothing?')).toBeNull();
  });

  test('a casino chunk that fails to load shows a reload message, not a blank site', async () => {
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
    await renderCasino({ rng: createRng(5) });
    await click(screen.getByRole('button', { name: 'Roulette' }));
    await setBet(10);
    await click(field('Red'));
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1000 - 10 + roulettePayout({ type: 'red' }, result, 10));
  });

  test('slots: the legend shows every payout', async () => {
    await renderCasino();
    const legend = screen.getByRole('table', { name: 'Payouts' });
    expect(within(legend).getAllByRole('row').map((row) => row.lastChild.textContent)).toEqual(['350x JACKPOT', '50x', '20x', '10x', '5x', '5x']);
  });

  test('slots with motion: reels spin, then the win is paid', async () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    const reels = spinReels(createRng(11));
    await renderCasino({ rng: createRng(11) });
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByRole('button', { name: 'Spinning…' })).toBeDisabled();
    expect(chips()).toBe(990);
    await tick(4000);
    expect(screen.getByRole('button', { name: 'Spin' })).toBeEnabled();
    expect(chips()).toBe(990 + slotPayout(reels, 10));
  });

  test.each([
    ['the first two differ', ['led', 'fan', 'fan'], 1940],
    ['the first two match, however it ends', ['led', 'led', 'fan'], 3440],
    ['all three match', ['led', 'led', 'led'], 3440],
  ])('slots: the last reel stops on time when %s', async (_, symbols, ms) => {
    motionState.reduce = false;
    vi.useFakeTimers();
    const values = slotRandoms(...symbols);
    const rng = vi.fn(cycle(values));
    await renderCasino({ rng });
    await click(screen.getByRole('button', { name: 'Spin' }));
    await tick(ms - 1);
    expect(chips()).toBe(990);
    expect(screen.getByRole('button', { name: 'Spinning…' })).toBeDisabled();
    expect(screen.queryByText(/chips$|No match/)).toBeNull(); // nothing gives the result away
    await tick(1);
    expect(chips()).toBe(symbols[2] === 'led' ? 1040 : 990);
    expect(rng).toHaveBeenCalledTimes(values.length); // the extra rows never use the game's rng
  });

  test('slots: the middle row shows what was drawn', async () => {
    const reels = spinReels(createRng(11));
    await renderCasino({ rng: createRng(11) });
    await click(screen.getByRole('button', { name: 'Spin' }));
    const names = { cpu: 'CPU', ram: 'RAM', drive: 'DRIVE', led: 'LED', fan: 'FAN', screw: 'SCREW' };
    expect(screen.getAllByRole('img').map((img) => img.getAttribute('aria-label'))).toEqual(reels.map((s) => names[s]));
  });

  test('roulette with motion: the ball ends in the winning pocket', async () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    const result = spinWheel(createRng(5));
    await openRoulette({ rng: createRng(5) });
    await click(field('Red'));
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByRole('button', { name: 'Spinning…' })).toBeDisabled();
    expect(field('Red, Bet 10')).toBeDisabled();
    await tick(4999);
    expect(chips()).toBe(990);
    expect(screen.getByTestId('ball')).not.toHaveAttribute('data-pocket');
    await tick(1);
    expect(screen.getByTestId('ball')).toHaveAttribute('data-pocket', String(result));
    expect(chips()).toBe(1000 - 10 + roulettePayout({ type: 'red' }, result, 10));
  });
});
