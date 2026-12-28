import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { chips, click, cycle, flush, renderCasino as renderPage } from '../test/casino.jsx';
import { slotRandoms } from '../test/slotRandoms.js';
import { stackedRandoms } from '../test/stackDeck.js';

vi.mock('../hooks/useServiceStatus.js', () => ({ useServiceStatus: () => ({ summary: null, error: null }) }));
vi.mock('../hooks/useMetrics.js', () => ({ useMetrics: () => ({ nodes: [], error: null }) }));
const motionState = vi.hoisted(() => ({ reduce: true }));
vi.mock('motion/react', async (importOriginal) => ({ ...(await importOriginal()), useReducedMotion: () => motionState.reduce }));

const effects = vi.hoisted(() => ({ notes: vi.fn(), win: vi.fn(), size: () => 0, stop: vi.fn() }));
vi.mock('../lib/casino/effects.js', () => ({ createEffects: () => effects }));

const { default: Casino } = await import('./Casino.jsx');

afterEach(() => {
  motionState.reduce = true;
  vi.useRealTimers();
  vi.clearAllMocks();
});

// rng() = 0 -> slots: LED, LED, LED (5x win); coin: heads.
const winRng = () => 0;
const loseRng = () => cycle(slotRandoms('led', 'fan', 'drive'));

const renderCasino = (options) => renderPage(Casino, options);
const tick = async (ms) => {
  act(() => vi.advanceTimersByTime(ms));
  await flush();
};

describe('slots autospin', () => {
  test('keeps spinning until you stop it', async () => {
    vi.useFakeTimers();
    await renderCasino({ rng: loseRng() });
    const auto = screen.getByRole('button', { name: 'Auto spin' });
    await click(auto);
    expect(auto).toHaveAttribute('aria-pressed', 'true');
    expect(chips()).toBe(990);
    await tick(400);
    expect(chips()).toBe(980);
    await tick(400);
    expect(chips()).toBe(970);
    await click(auto);
    expect(auto).toHaveAttribute('aria-pressed', 'false');
    await tick(5000);
    expect(chips()).toBe(970);
  });

  test('a win switches autospin off', async () => {
    vi.useFakeTimers();
    await renderCasino({ rng: winRng });
    const auto = screen.getByRole('button', { name: 'Auto spin' });
    await click(auto);
    expect(chips()).toBe(1040);
    expect(auto).toHaveAttribute('aria-pressed', 'false');
    await tick(5000);
    expect(chips()).toBe(1040); // no further spins
    expect(screen.getByText('Double or nothing?')).toBeInTheDocument();
  });

  test('stops by itself when you can no longer afford the bet', async () => {
    vi.useFakeTimers();
    await renderCasino({ rng: loseRng(), chips: 25 });
    const auto = screen.getByRole('button', { name: 'Auto spin' });
    await click(auto);
    await tick(400);
    expect(chips()).toBe(5);
    await tick(5000);
    expect(chips()).toBe(5);
    expect(auto).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('confetti', () => {
  test('fires once when the reels stop on a win', async () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    await renderCasino({ rng: winRng });
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(effects.win).not.toHaveBeenCalled();
    await tick(4000); // reels stop -> win
    expect(effects.win.mock.calls).toEqual([['small']]);
  });

  test('three screws get the jackpot', async () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    await renderCasino({ rng: cycle(slotRandoms('screw', 'screw', 'screw')) });
    await click(screen.getByRole('button', { name: 'Spin' }));
    await tick(4000);
    expect(effects.win.mock.calls).toEqual([['jackpot']]);
  });

  test('none on a loss', async () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    await renderCasino({ rng: loseRng() });
    await click(screen.getByRole('button', { name: 'Spin' }));
    await tick(4000);
    expect(effects.win).not.toHaveBeenCalled();
  });

  test('none with reduced motion', async () => {
    vi.useFakeTimers();
    await renderCasino({ rng: winRng });
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1040);
    expect(effects.win).not.toHaveBeenCalled();
  });

  test('leaving mid-spin pays the win once, with no late confetti', async () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    await renderCasino({ rng: winRng });
    await click(screen.getByRole('button', { name: 'Spin' }));
    await click(screen.getByRole('button', { name: 'Blackjack' }));
    expect(chips()).toBe(1040);
    await tick(10000);
    expect(chips()).toBe(1040);
    expect(effects.win).not.toHaveBeenCalled();
  });
});

describe('double or nothing', () => {
  async function winOnce() {
    vi.useFakeTimers();
    await renderCasino({ rng: winRng });
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1040); // won 50 on a 10 bet: 40 profit
  }

  test('every win asks "Double or nothing?" under the result', async () => {
    await winOnce();
    expect(screen.getByText('Double or nothing?')).toBeInTheDocument();
    await click(screen.getByRole('button', { name: 'No' }));
    expect(screen.queryByText('Double or nothing?')).toBeNull();
    expect(chips()).toBe(1040);
  });

  test('yes opens a coin flip; calling it right doubles the win', async () => {
    await winOnce();
    await click(screen.getByRole('button', { name: 'Yes' }));
    const dialog = screen.getByRole('dialog', { name: 'Double or nothing' });
    expect(within(dialog).getByRole('img', { name: /2 euro coin/i })).toBeInTheDocument();
    await click(within(dialog).getByRole('button', { name: 'Heads' })); // rng 0 -> heads
    await tick(3000);
    expect(within(dialog).getByRole('status')).toHaveTextContent(/heads/i);
    expect(chips()).toBe(1080);
    await click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Double or nothing?')).toBeNull(); // one gamble per win
  });

  test('calling it wrong loses the win', async () => {
    await winOnce();
    await click(screen.getByRole('button', { name: 'Yes' }));
    await click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Tails' }));
    await tick(3000);
    expect(chips()).toBe(1000);
  });

  test('the offer disappears once the next round starts', async () => {
    await winOnce();
    await click(screen.getByRole('button', { name: 'Spin' }));
    // still a win (rng 0), so a fresh offer, but there is only ever one on screen
    expect(screen.getAllByText('Double or nothing?')).toHaveLength(1);
    expect(chips()).toBe(1080);
  });
});

describe('blackjack split', () => {
  // Player: K, Q (= 20). Dealer: 9, 8 (= 17). Then A to hand 1 (21), 9 to hand 2 (19).
  async function deal({ deck = ['K♠', '9♥', 'Q♦', '8♣', 'A♠', '9♣'], ...options } = {}) {
    vi.useFakeTimers();
    await renderCasino({ rng: cycle(stackedRandoms(...deck)), ...options });
    await click(screen.getByRole('button', { name: 'Blackjack' }));
    await click(screen.getByRole('button', { name: 'Deal' }));
  }

  test('two ten-value cards can be split into two hands, each with its own bet', async () => {
    await deal();
    expect(chips()).toBe(990);
    await click(screen.getByRole('button', { name: 'Split' }));
    expect(chips()).toBe(980);
    expect(screen.getByText(/Hand 1/)).toBeInTheDocument();
    expect(screen.getByText(/Hand 2/)).toBeInTheDocument();
    // Hand 1 got an ace: 21 stands by itself. Hand 2 (19) is now in play.
    await click(screen.getByRole('button', { name: 'Stand' }));
    // Both hands beat the dealer's 17: 2 x 20 back.
    expect(chips()).toBe(1020);
    expect(screen.getByText('Double or nothing?')).toBeInTheDocument();
  });

  test('no split without a pair of tens, or without chips for the second bet', async () => {
    await deal({ deck: ['9♠', '9♥', '9♦', '8♣', '2♠'] });
    expect(screen.queryByRole('button', { name: 'Split' })).toBeNull();
  });

  test('no split when the second bet cannot be paid', async () => {
    await deal({ chips: 10 });
    expect(chips()).toBe(0);
    expect(screen.queryByRole('button', { name: 'Split' })).toBeNull();
  });
});

describe('blackjack with motion', () => {
  const play = async (...deck) => {
    motionState.reduce = false;
    vi.useFakeTimers();
    await renderCasino({ rng: cycle(stackedRandoms(...deck)) });
    await click(screen.getByRole('button', { name: 'Blackjack' }));
    await click(screen.getByRole('button', { name: 'Deal' }));
  };
  // Player 10 + 9 = 19. Dealer 10 + 2, then draws 3 and K: bust with 25.
  const bust = ['10♠', '10♥', '9♦', '2♣', '3♠', 'K♠'];

  test('buttons wait for the cards, and the hidden card is not in the page', async () => {
    await play(...bust);
    expect(chips()).toBe(990);
    expect(screen.getByRole('button', { name: 'Hit' })).toBeDisabled();
    expect(screen.queryByText('Hit or stand?')).toBeNull();
    await tick(1100);
    expect(screen.getByRole('button', { name: 'Hit' })).toBeEnabled();
    expect(screen.getByText('Hit or stand?')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'hidden card' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: '2♣' })).toBeNull();
  });

  test('the result, the chips and the confetti come after the last dealer card', async () => {
    await play(...bust);
    await tick(1100);
    await click(screen.getByRole('button', { name: 'Stand' }));
    await tick(1249); // turn over (450), second card starts (480), lands (320)
    expect(chips()).toBe(990);
    expect(screen.queryByText(/You win|Dealer wins|Push/)).toBeNull();
    expect(screen.queryByText('25')).toBeNull(); // the dealer's total does not give it away
    expect(effects.win).not.toHaveBeenCalled();
    await tick(1);
    expect(chips()).toBe(1010);
    expect(screen.getByText('You win 10.')).toBeInTheDocument();
    expect(screen.getByText('25')).toBeInTheDocument();
    expect(effects.win.mock.calls).toEqual([['small']]);
  });

  test('a natural blackjack gets the big confetti', async () => {
    await play('A♠', '9♥', 'K♦', '8♣');
    await tick(1100 + 449);
    expect(chips()).toBe(990);
    await tick(1);
    expect(chips()).toBe(1015);
    expect(effects.win.mock.calls).toEqual([['big']]);
  });

  test('leaving while the dealer draws pays once, without confetti', async () => {
    await play(...bust);
    await tick(1100);
    await click(screen.getByRole('button', { name: 'Stand' }));
    await tick(300);
    await click(screen.getByRole('button', { name: 'Slots' }));
    expect(chips()).toBe(1010);
    await tick(10000);
    expect(chips()).toBe(1010);
    expect(effects.win).not.toHaveBeenCalled();
  });
});

describe('roulette wins offer double or nothing too', () => {
  test('a winning red bet asks "Double or nothing?"', async () => {
    vi.useFakeTimers();
    await renderCasino({ rng: () => 0.03 }); // floor(0.03 * 37) = 1, a red number
    await click(screen.getByRole('button', { name: 'Roulette' }));
    await click(screen.getByRole('button', { name: 'Red' }));
    await click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1010);
    expect(screen.getByText('Double or nothing?')).toBeInTheDocument();
    await click(screen.getByRole('button', { name: 'Slots' }));
    expect(screen.queryByText('Double or nothing?')).toBeNull(); // switching games drops the offer
  });
});

describe('JozefPay: cash out and blood contract', () => {
  async function openGateway(options) {
    vi.useFakeTimers();
    const { server } = await renderCasino({ ...options, gatewayRng: () => 0 }); // connects in exactly 5 s
    await click(screen.getByRole('button', { name: 'Add funds' }));
    await tick(5000);
    return { server, dialog: screen.getByRole('dialog', { name: /JozefPay/ }) };
  }

  test('cash out moves chips back to the bank, with the same processing and checkmark', async () => {
    const { server, dialog } = await openGateway();
    expect(within(dialog).getByText('Chips in casino')).toBeInTheDocument();
    await click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '300' } });
    await click(within(dialog).getByRole('button', { name: /^Cash out €/ }));
    expect(within(dialog).getByRole('status')).toHaveTextContent(/processing transaction/i);
    await tick(500);
    expect(within(dialog).getByRole('status')).toHaveTextContent(/transfer successful/i);
    expect(chips()).toBe(700);
    expect(server.state.bank).toBe(10300);
    await tick(1000);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('cannot cash out more chips than you have', async () => {
    const { dialog } = await openGateway();
    await click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '1001' } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Not enough chips');
    expect(within(dialog).getByRole('button', { name: 'Cash out' })).toBeDisabled();
  });

  const signContract = async (dialog) => {
    await click(within(dialog).getByRole('button', { name: 'I ran out of money' }));
    await click(within(dialog).getByRole('button', { name: 'Sign' }));
  };
  const tapButton = (dialog) => within(dialog).getByRole('button', { name: /TAP!|OH YES/ });
  const tap = async (dialog, times) => {
    const button = tapButton(dialog);
    for (let i = 0; i < times; i += 1) fireEvent.click(button);
    await flush();
  };

  test('blood contract: sign, tap 30 times, get 3,000 in the bank', async () => {
    const { server, dialog } = await openGateway({ bank: 0 });
    await click(within(dialog).getByRole('button', { name: 'I ran out of money' }));
    expect(within(dialog).getByRole('heading', { name: 'Blood contract' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent(
      'With this signature and 30 clicks on the button, I sell ownership of all my property and intellectual property to Jozef Waldhauser.',
    );
    await click(within(dialog).getByRole('button', { name: 'Sign' }));
    expect(tapButton(dialog)).toHaveTextContent('30x TAP!');
    await tap(dialog, 1);
    expect(tapButton(dialog)).toHaveTextContent('29x TAP!');
    expect(dialog).toHaveTextContent('€100.00');
    await tap(dialog, 24);
    expect(tapButton(dialog)).toHaveTextContent('5x TAP!');
    await tap(dialog, 1);
    expect(tapButton(dialog)).toHaveTextContent('OH YES...');
    await tap(dialog, 3);
    expect(tapButton(dialog)).toHaveTextContent('OH YES...');
    expect(server.state.bank).toBe(0); // 29 taps pay nothing yet
    await tap(dialog, 1);
    expect(server.state.bank).toBe(3000);
    expect(tapButton(dialog)).toBeDisabled(); // a tap too many hits nothing
    expect(within(dialog).queryByLabelText('Amount')).toBeNull();
    await tick(1000);
    expect(within(dialog).getByText('€3,000.00')).toBeInTheDocument();
    expect(within(dialog).getByText('€3,000.00 added to your account.')).toBeInTheDocument();
    expect(chips()).toBe(1000); // chips untouched
  });

  test('taps past 30 in one go pay only once', async () => {
    const { server, dialog } = await openGateway({ bank: 0 });
    await signContract(dialog);
    const button = tapButton(dialog);
    act(() => {
      for (let i = 0; i < 65; i += 1) button.click(); // all before React renders again
    });
    await flush();
    expect(server.state.bank).toBe(3000);
  });

  test('holding Enter does not tap for you', async () => {
    const { dialog } = await openGateway({ bank: 0 });
    await signContract(dialog);
    const button = tapButton(dialog);
    expect(button).toHaveFocus();
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true); // the first press goes through
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false); // repeats are blocked
  });

  test('leaving a contract early pays nothing and the next one starts over', async () => {
    const { server, dialog } = await openGateway({ bank: 0 });
    await signContract(dialog);
    await tap(dialog, 10);
    await click(within(dialog).getByRole('button', { name: 'Back' }));
    expect(within(dialog).getByLabelText('Amount')).toBeInTheDocument();
    await signContract(dialog);
    expect(tapButton(dialog)).toHaveTextContent('30x TAP!');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(server.state.bank).toBe(0);
  });
});

describe('JozefPay: where "I ran out of money" shows', () => {
  test('only on "Add to casino", not on "Cash out from casino"', async () => {
    vi.useFakeTimers();
    await renderCasino({ gatewayRng: () => 0 });
    await click(screen.getByRole('button', { name: 'Add funds' }));
    await tick(5000);
    const dialog = screen.getByRole('dialog', { name: /JozefPay/ });
    expect(within(dialog).getByRole('button', { name: 'I ran out of money' })).toBeInTheDocument();
    await click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    expect(within(dialog).queryByRole('button', { name: 'I ran out of money' })).toBeNull();
    await click(within(dialog).getByRole('button', { name: 'Add to casino' }));
    expect(within(dialog).getByRole('button', { name: 'I ran out of money' })).toBeInTheDocument();
  });
});

describe('JozefPay: "Cashout to real bank account"', () => {
  async function openCashOut() {
    vi.useFakeTimers();
    const { server } = await renderCasino({ gatewayRng: () => 0 }); // connects in exactly 5 s
    await click(screen.getByRole('button', { name: 'Add funds' }));
    await tick(5000);
    const dialog = screen.getByRole('dialog', { name: /JozefPay/ });
    return { server, dialog };
  }

  test('only offered on the cash-out side', async () => {
    const { dialog } = await openCashOut();
    expect(within(dialog).queryByRole('button', { name: 'Cashout to real bank account' })).toBeNull();
    await click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    expect(within(dialog).getByRole('button', { name: 'Cashout to real bank account' })).toBeInTheDocument();
  });

  test('asks for IBAN and BIC/SWIFT; Send needs both; Back returns', async () => {
    const { dialog } = await openCashOut();
    await click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    await click(within(dialog).getByRole('button', { name: 'Cashout to real bank account' }));
    const iban = within(dialog).getByLabelText('IBAN');
    const bic = within(dialog).getByLabelText('BIC/SWIFT');
    expect(iban).toHaveAttribute('autocomplete', 'off');
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(iban, { target: { value: 'SK31 1200 0000 1987 4263 7541' } });
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(bic, { target: { value: 'TATRSKBX' } });
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeEnabled();
    await click(within(dialog).getByRole('button', { name: 'Back' }));
    expect(within(dialog).queryByLabelText('IBAN')).toBeNull();
    expect(within(dialog).getByLabelText('Amount')).toBeInTheDocument();
  });

  test('Send shows the picture for 5 s, then closes the gateway; nothing is kept', async () => {
    const { server, dialog } = await openCashOut();
    await click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    await click(within(dialog).getByRole('button', { name: 'Cashout to real bank account' }));
    fireEvent.change(within(dialog).getByLabelText('IBAN'), { target: { value: 'SK31 1200 0000 1987 4263 7541' } });
    fireEvent.change(within(dialog).getByLabelText('BIC/SWIFT'), { target: { value: 'TATRSKBX' } });
    await click(within(dialog).getByRole('button', { name: 'Send' }));

    const img = screen.getByRole('img', { name: 'Nice try.' });
    expect(img).toHaveAttribute('src', 'https://cdn.waldhauser.sk/icons/middlefinger.png');
    expect(img).toHaveAttribute('width', '1080');
    expect(img).toHaveAttribute('height', '884');
    await tick(4999);
    expect(screen.getByRole('img', { name: 'Nice try.' })).toBeInTheDocument();
    await tick(1);
    expect(screen.queryByRole('img', { name: 'Nice try.' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(chips()).toBe(1000);
    expect(server.state.bank).toBe(10000); // bank untouched
    expect(server.calls).not.toContain('/pay');
    expect(document.body.innerHTML).not.toContain('TATRSKBX'); // typed details are gone
  });
});
