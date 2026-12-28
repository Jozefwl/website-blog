export const CHIP_VALUES = [10, 50, 100, 500, 1000, 'all'];
export const MAX_BET = 1_000_000_000; // 10,000 times this is still an exact number

// What the picked chip means in play money. 'all' follows the balance, so it is worked out anew
// for every round.
export const stakeOf = (chip, balance) => (chip === 'all' ? Math.min(balance, MAX_BET) : chip);

export const canBet = (amount, chips) => Number.isInteger(amount) && amount > 0 && amount <= Math.min(chips, MAX_BET);
