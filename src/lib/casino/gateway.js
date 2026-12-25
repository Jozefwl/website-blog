import { createChipStore } from './chips.js';

// JozefPay: the (fictional) payment gateway behind the casino's "Add funds" button.
// The "bank account" is play money too, kept in the visitor's browser next to the chips.
export const BANK_START = 10000;

export const createBank = (storage) => createChipStore(storage, { start: BANK_START, key: 'jozefpay.bank' });

// Slow to connect (a random 5 to 15 seconds), fast once you pay.
export const connectDelay = (rng) => 5000 + Math.floor(rng() * 10001);
export const PAY_MS = 500;

// The blood contract: this many taps for this much money in the bank.
export const CONTRACT_TAPS = 30;
export const CONTRACT_PAYOUT = 3000;

// Whole euros only; anything else is not a valid amount.
export function parseAmount(raw) {
  const text = String(raw).trim();
  return /^\d+$/.test(text) && Number(text) > 0 ? Number(text) : NaN;
}

// English: €100,000.00. Slovak: 100 000,00 € (no-break spaces, so the amount never wraps).
export function formatMoney(n, lang = 'en') {
  const [whole, cents] = n.toFixed(2).split('.');
  if (lang === 'sk') return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')},${cents}\u00a0€`;
  return `€${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}
