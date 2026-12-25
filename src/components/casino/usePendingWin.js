import { useEffect, useRef } from 'react';

// A round whose animation is still running: { won }, or null. Leaving the game in the middle of it
// still pays what was won, once, without the celebration.
export default function usePendingWin(chips, onChange) {
  const pending = useRef(null);
  useEffect(
    () => () => {
      if (!pending.current) return;
      clearTimeout(pending.current.timer);
      chips.give(pending.current.won);
      pending.current = null;
      onChange();
    },
    [chips],
  );
  return pending;
}
