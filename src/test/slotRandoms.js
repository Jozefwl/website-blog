import { spinReels } from '../lib/casino/slots.js';

// Random numbers that make one spin of the slots show exactly these three symbols.
export function slotRandoms(...symbols) {
  const STEPS = 2000;
  const shows = (values) => {
    let i = 0;
    return spinReels(() => values[i++]).join() === symbols.join();
  };
  for (let i = 0; i < STEPS; i += 1) {
    const value = (i + 0.5) / STEPS;
    if (shows([value])) return [value]; // a win needs one number
    if (shows([0.999, value])) return [0.999, value]; // a loss needs a second one
  }
  throw new Error(`no random numbers for ${symbols}`);
}
