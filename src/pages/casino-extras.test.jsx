import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';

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

function fakeStorage(initial) {
  const data = new Map(initial == null ? [] : [['casino.chips', initial]]);
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}

// rng() = 0 -> slots: LED, LED, LED (10x win); coin: heads.
const winRng = () => 0;
// Cycles LED, FAN, DRIVE -> never a match.
function loseRng() {
  const values = [0, 0.4, 0.65];
  let i = 0;
  return () => values[i++ % values.length];
}

const renderCasino = (props) =>
  render(
    <MemoryRouter initialEntries={['/casino']}>
      <Casino storage={fakeStorage()} {...props} />
    </MemoryRouter>,
  );
const chips = () => Number(screen.getByTestId('chips').textContent);
const tick = (ms) => act(() => vi.advanceTimersByTime(ms));

describe('slots autospin', () => {
  test('keeps spinning until you stop it', () => {
    vi.useFakeTimers();
    renderCasino({ rng: loseRng() });
    const auto = screen.getByRole('button', { name: 'Auto spin' });
    fireEvent.click(auto);
    expect(auto).toHaveAttribute('aria-pressed', 'true');
    expect(chips()).toBe(990);
    tick(400);
    expect(chips()).toBe(980);
    tick(400);
    expect(chips()).toBe(970);
    fireEvent.click(auto);
    expect(auto).toHaveAttribute('aria-pressed', 'false');
    tick(5000);
    expect(chips()).toBe(970);
  });

  test('a win switches autospin off', () => {
    vi.useFakeTimers();
    renderCasino({ rng: winRng });
    const auto = screen.getByRole('button', { name: 'Auto spin' });
    fireEvent.click(auto);
    expect(chips()).toBe(1090);
    expect(auto).toHaveAttribute('aria-pressed', 'false');
    tick(5000);
    expect(chips()).toBe(1090); // no further spins
    expect(screen.getByText('Double or nothing?')).toBeInTheDocument();
  });

  test('stops by itself when you can no longer afford the bet', () => {
    vi.useFakeTimers();
    renderCasino({ rng: loseRng(), storage: fakeStorage('25') });
    const auto = screen.getByRole('button', { name: 'Auto spin' });
    fireEvent.click(auto);
    tick(400);
    expect(chips()).toBe(5);
    tick(5000);
    expect(chips()).toBe(5);
    expect(auto).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('confetti', () => {
  test('fires once when the reels stop on a win', () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    renderCasino({ rng: winRng });
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(effects.win).not.toHaveBeenCalled();
    tick(4000); // reels stop -> win
    expect(effects.win.mock.calls).toEqual([['small']]);
  });

  test('three screws get the jackpot', () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    renderCasino({ rng: () => 0.999 });
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    tick(4000);
    expect(effects.win.mock.calls).toEqual([['jackpot']]);
  });

  test('none on a loss', () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    renderCasino({ rng: loseRng() });
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    tick(4000);
    expect(effects.win).not.toHaveBeenCalled();
  });

  test('none with reduced motion', () => {
    vi.useFakeTimers();
    renderCasino({ rng: winRng });
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1090);
    expect(effects.win).not.toHaveBeenCalled();
  });

  test('leaving mid-spin pays the win once, with no late confetti', () => {
    motionState.reduce = false;
    vi.useFakeTimers();
    renderCasino({ rng: winRng });
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    fireEvent.click(screen.getByRole('button', { name: 'Blackjack' }));
    expect(chips()).toBe(1090);
    tick(10000);
    expect(chips()).toBe(1090);
    expect(effects.win).not.toHaveBeenCalled();
  });
});

describe('double or nothing', () => {
  function winOnce() {
    vi.useFakeTimers();
    renderCasino({ rng: winRng });
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1090); // won 100 on a 10 bet: 90 profit
  }

  test('every win asks "Double or nothing?" under the result', () => {
    winOnce();
    expect(screen.getByText('Double or nothing?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(screen.queryByText('Double or nothing?')).toBeNull();
    expect(chips()).toBe(1090);
  });

  test('yes opens a coin flip; calling it right doubles the win', () => {
    winOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    const dialog = screen.getByRole('dialog', { name: 'Double or nothing' });
    expect(within(dialog).getByRole('img', { name: /2 euro coin/i })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Heads' })); // rng 0 -> heads
    tick(3000);
    expect(within(dialog).getByRole('status')).toHaveTextContent(/heads/i);
    expect(chips()).toBe(1180);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Double or nothing?')).toBeNull(); // one gamble per win
  });

  test('calling it wrong loses the win', () => {
    winOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Tails' }));
    tick(3000);
    expect(chips()).toBe(1000);
  });

  test('the offer disappears once the next round starts', () => {
    winOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    // still a win (rng 0), so a fresh offer, but there is only ever one on screen
    expect(screen.getAllByText('Double or nothing?')).toHaveLength(1);
    expect(chips()).toBe(1180);
  });
});

describe('blackjack split', () => {
  const card = (rank, suit) => ({ rank, suit });
  // Player: K, Q (= 20). Dealer: 9, 8 (= 17). Then A to hand 1 (21), 9 to hand 2 (19).
  const stacked = () => [card('K', '♠'), card('9', '♥'), card('Q', '♦'), card('8', '♣'), card('A', '♠'), card('9', '♣')];

  function deal(props) {
    vi.useFakeTimers();
    renderCasino({ blackjackDeck: stacked, ...props });
    fireEvent.click(screen.getByRole('button', { name: 'Blackjack' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deal' }));
  }

  test('two ten-value cards can be split into two hands, each with its own bet', () => {
    deal();
    expect(chips()).toBe(990);
    fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    expect(chips()).toBe(980);
    expect(screen.getByText(/Hand 1/)).toBeInTheDocument();
    expect(screen.getByText(/Hand 2/)).toBeInTheDocument();
    // Hand 1 got an ace: 21 stands by itself. Hand 2 (19) is now in play.
    fireEvent.click(screen.getByRole('button', { name: 'Stand' }));
    // Both hands beat the dealer's 17: 2 x 20 back.
    expect(chips()).toBe(1020);
    expect(screen.getByText('Double or nothing?')).toBeInTheDocument();
  });

  test('no split without a pair of tens, or without chips for the second bet', () => {
    deal({ blackjackDeck: () => [card('9', '♠'), card('9', '♥'), card('9', '♦'), card('8', '♣'), card('2', '♠')] });
    expect(screen.queryByRole('button', { name: 'Split' })).toBeNull();
  });

  test('no split when the second bet cannot be paid', () => {
    deal({ storage: fakeStorage('10') });
    expect(chips()).toBe(0);
    expect(screen.queryByRole('button', { name: 'Split' })).toBeNull();
  });
});

describe('blackjack with motion', () => {
  const card = (rank, suit) => ({ rank, suit });
  const play = (deck, props) => {
    motionState.reduce = false;
    vi.useFakeTimers();
    renderCasino({ blackjackDeck: () => deck, ...props });
    fireEvent.click(screen.getByRole('button', { name: 'Blackjack' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deal' }));
  };
  // Player 10 + 9 = 19. Dealer 10 + 2, then draws 3 and K: bust with 25.
  const start = [card('10', '♠'), card('10', '♥'), card('9', '♦'), card('2', '♣')];
  const bust = [...start, card('3', '♠'), card('K', '♠')];

  test('buttons wait for the cards, and the hidden card is not in the page', () => {
    play(bust);
    expect(chips()).toBe(990);
    expect(screen.getByRole('button', { name: 'Hit' })).toBeDisabled();
    expect(screen.queryByText('Hit or stand?')).toBeNull();
    tick(1100);
    expect(screen.getByRole('button', { name: 'Hit' })).toBeEnabled();
    expect(screen.getByText('Hit or stand?')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'hidden card' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: '2♣' })).toBeNull();
  });

  test('the result, the chips and the confetti come after the last dealer card', () => {
    play(bust);
    tick(1100);
    fireEvent.click(screen.getByRole('button', { name: 'Stand' }));
    tick(1249); // turn over (450), second card starts (480), lands (320)
    expect(chips()).toBe(990);
    expect(screen.queryByText(/You win|Dealer wins|Push/)).toBeNull();
    expect(screen.queryByText('25')).toBeNull(); // the dealer's total does not give it away
    expect(effects.win).not.toHaveBeenCalled();
    tick(1);
    expect(chips()).toBe(1010);
    expect(screen.getByText('You win 10.')).toBeInTheDocument();
    expect(screen.getByText('25')).toBeInTheDocument();
    expect(effects.win.mock.calls).toEqual([['small']]);
  });

  test('a natural blackjack gets the big confetti', () => {
    play([card('A', '♠'), card('9', '♥'), card('K', '♦'), card('8', '♣')]);
    tick(1100 + 449);
    expect(chips()).toBe(990);
    tick(1);
    expect(chips()).toBe(1015);
    expect(effects.win.mock.calls).toEqual([['big']]);
  });

  test('leaving while the dealer draws pays once, without confetti', () => {
    play(bust);
    tick(1100);
    fireEvent.click(screen.getByRole('button', { name: 'Stand' }));
    tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Slots' }));
    expect(chips()).toBe(1010);
    tick(10000);
    expect(chips()).toBe(1010);
    expect(effects.win).not.toHaveBeenCalled();
  });
});

describe('roulette wins offer double or nothing too', () => {
  test('a winning red bet asks "Double or nothing?"', () => {
    vi.useFakeTimers();
    renderCasino({ rng: () => 0.03 }); // floor(0.03 * 37) = 1, a red number
    fireEvent.click(screen.getByRole('button', { name: 'Roulette' }));
    fireEvent.click(screen.getByRole('button', { name: 'Red' }));
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(chips()).toBe(1010);
    expect(screen.getByText('Double or nothing?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Slots' }));
    expect(screen.queryByText('Double or nothing?')).toBeNull(); // switching games drops the offer
  });
});

describe('JozefPay: cash out and blood contract', () => {
  const bankStorage = (chipsValue, bankValue) => {
    const storage = fakeStorage(chipsValue);
    if (bankValue != null) storage.setItem('jozefpay.bank', bankValue);
    return storage;
  };
  function openGateway(storage) {
    vi.useFakeTimers();
    renderCasino({ storage, gatewayRng: () => 0 }); // connects in exactly 5 s
    fireEvent.click(screen.getByRole('button', { name: 'Add funds' }));
    tick(5000);
    return screen.getByRole('dialog', { name: /JozefPay/ });
  }

  test('cash out moves chips back to the bank, with the same processing and checkmark', () => {
    const storage = bankStorage(null, null);
    const dialog = openGateway(storage);
    expect(within(dialog).getByText('Chips in casino')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '300' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Cash out €/ }));
    expect(within(dialog).getByRole('status')).toHaveTextContent(/processing transaction/i);
    tick(500);
    expect(within(dialog).getByRole('status')).toHaveTextContent(/transfer successful/i);
    expect(chips()).toBe(700);
    expect(storage.getItem('jozefpay.bank')).toBe('10300');
    tick(1000);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('cannot cash out more chips than you have', () => {
    const dialog = openGateway(bankStorage(null, null));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '1001' } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Not enough chips');
    expect(within(dialog).getByRole('button', { name: 'Cash out' })).toBeDisabled();
  });

  const signContract = (dialog) => {
    fireEvent.click(within(dialog).getByRole('button', { name: 'I ran out of money' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign' }));
  };
  const tapButton = (dialog) => within(dialog).getByRole('button', { name: /TAP!|OH YES/ });
  const tap = (dialog, times) => {
    const button = tapButton(dialog);
    for (let i = 0; i < times; i += 1) fireEvent.click(button);
  };

  test('blood contract: sign, tap 30 times, get 3,000 in the bank', () => {
    const storage = bankStorage(null, '0');
    const dialog = openGateway(storage);
    fireEvent.click(within(dialog).getByRole('button', { name: 'I ran out of money' }));
    expect(within(dialog).getByRole('heading', { name: 'Blood contract' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent(
      'With this signature and 30 clicks on the button, I sell ownership of all my property and intellectual property to Jozef Waldhauser.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign' }));
    expect(tapButton(dialog)).toHaveTextContent('30x TAP!');
    tap(dialog, 1);
    expect(tapButton(dialog)).toHaveTextContent('29x TAP!');
    expect(dialog).toHaveTextContent('€100.00');
    tap(dialog, 24);
    expect(tapButton(dialog)).toHaveTextContent('5x TAP!');
    tap(dialog, 1);
    expect(tapButton(dialog)).toHaveTextContent('OH YES...');
    tap(dialog, 3);
    expect(tapButton(dialog)).toHaveTextContent('OH YES...');
    expect(storage.getItem('jozefpay.bank')).toBe('0'); // 29 taps pay nothing yet
    tap(dialog, 1);
    expect(storage.getItem('jozefpay.bank')).toBe('3000');
    expect(tapButton(dialog)).toBeDisabled(); // a tap too many hits nothing
    expect(within(dialog).queryByLabelText('Amount')).toBeNull();
    tick(1000);
    expect(within(dialog).getByText('€3,000.00')).toBeInTheDocument();
    expect(within(dialog).getByText('€3,000.00 added to your account.')).toBeInTheDocument();
    expect(chips()).toBe(1000); // chips untouched
  });

  test('taps past 30 in one go pay only once', () => {
    const storage = bankStorage(null, '0');
    const dialog = openGateway(storage);
    signContract(dialog);
    const button = tapButton(dialog);
    act(() => {
      for (let i = 0; i < 65; i += 1) button.click(); // all before React renders again
    });
    expect(storage.getItem('jozefpay.bank')).toBe('3000');
  });

  test('holding Enter does not tap for you', () => {
    const dialog = openGateway(bankStorage(null, '0'));
    signContract(dialog);
    const button = tapButton(dialog);
    expect(button).toHaveFocus();
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true); // the first press goes through
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false); // repeats are blocked
  });

  test('leaving a contract early pays nothing and the next one starts over', () => {
    const storage = bankStorage(null, '0');
    const dialog = openGateway(storage);
    signContract(dialog);
    tap(dialog, 10);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back' }));
    expect(within(dialog).getByLabelText('Amount')).toBeInTheDocument();
    signContract(dialog);
    expect(tapButton(dialog)).toHaveTextContent('30x TAP!');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storage.getItem('jozefpay.bank')).toBe('0');
  });
});

describe('JozefPay: where "I ran out of money" shows', () => {
  test('only on "Add to casino", not on "Cash out from casino"', () => {
    vi.useFakeTimers();
    renderCasino({ gatewayRng: () => 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Add funds' }));
    tick(5000);
    const dialog = screen.getByRole('dialog', { name: /JozefPay/ });
    expect(within(dialog).getByRole('button', { name: 'I ran out of money' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    expect(within(dialog).queryByRole('button', { name: 'I ran out of money' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add to casino' }));
    expect(within(dialog).getByRole('button', { name: 'I ran out of money' })).toBeInTheDocument();
  });
});

describe('JozefPay: "Cashout to real bank account"', () => {
  function openCashOut(storage = fakeStorage()) {
    vi.useFakeTimers();
    renderCasino({ storage, gatewayRng: () => 0 }); // connects in exactly 5 s
    fireEvent.click(screen.getByRole('button', { name: 'Add funds' }));
    tick(5000);
    const dialog = screen.getByRole('dialog', { name: /JozefPay/ });
    return dialog;
  }

  test('only offered on the cash-out side', () => {
    const dialog = openCashOut();
    expect(within(dialog).queryByRole('button', { name: 'Cashout to real bank account' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    expect(within(dialog).getByRole('button', { name: 'Cashout to real bank account' })).toBeInTheDocument();
  });

  test('asks for IBAN and BIC/SWIFT; Send needs both; Back returns', () => {
    const dialog = openCashOut();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cashout to real bank account' }));
    const iban = within(dialog).getByLabelText('IBAN');
    const bic = within(dialog).getByLabelText('BIC/SWIFT');
    expect(iban).toHaveAttribute('autocomplete', 'off');
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(iban, { target: { value: 'SK31 1200 0000 1987 4263 7541' } });
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(bic, { target: { value: 'TATRSKBX' } });
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeEnabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back' }));
    expect(within(dialog).queryByLabelText('IBAN')).toBeNull();
    expect(within(dialog).getByLabelText('Amount')).toBeInTheDocument();
  });

  test('Send shows the picture for 5 s, then closes the gateway; nothing is kept', () => {
    const storage = fakeStorage();
    const dialog = openCashOut(storage);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cash out from casino' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cashout to real bank account' }));
    fireEvent.change(within(dialog).getByLabelText('IBAN'), { target: { value: 'SK31 1200 0000 1987 4263 7541' } });
    fireEvent.change(within(dialog).getByLabelText('BIC/SWIFT'), { target: { value: 'TATRSKBX' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));

    const img = screen.getByRole('img', { name: 'Nice try.' });
    expect(img).toHaveAttribute('src', 'https://cdn.waldhauser.sk/icons/middlefinger.png');
    expect(img).toHaveAttribute('width', '1080');
    expect(img).toHaveAttribute('height', '884');
    tick(4999);
    expect(screen.getByRole('img', { name: 'Nice try.' })).toBeInTheDocument();
    tick(1);
    expect(screen.queryByRole('img', { name: 'Nice try.' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(chips()).toBe(1000);
    expect(storage.getItem('jozefpay.bank')).toBeNull(); // bank untouched (never written)
    expect(document.body.innerHTML).not.toContain('TATRSKBX'); // typed details are gone
  });
});
