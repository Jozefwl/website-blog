export const CHIP_VALUES = [10, 50, 100, 500, 1000, 'all'];

// What the picked chip means in play money. 'all' follows the balance, so it is worked out anew
// for every round.
export const stakeOf = (chip, balance) => (chip === 'all' ? balance : chip);
