import { useEffect, useRef } from 'react';

// One round of a game. The server has decided and booked it as soon as it answers; the page only
// shows it slowly. `play` asks the server, `finish` shows the money once the animation is over.
// Leaving the game before that shows the money at once, without the celebration.
export default function useRound(act, reveal) {
  const round = useRef({ here: true, open: false });
  useEffect(() => {
    const current = round.current;
    current.here = true;
    return () => {
      current.here = false;
      if (current.open) reveal({ quiet: true });
      current.open = false;
    };
  }, []);

  return {
    // { result, me }, or null when nothing was played or nobody is here to see it.
    async play(path, body, stake = 0) {
      const answer = await act(path, body, stake);
      if (!answer) return null;
      if (!round.current.here) {
        reveal({ quiet: true });
        return null;
      }
      round.current.open = true;
      return answer;
    },
    finish() {
      round.current.open = false;
      reveal();
    },
  };
}
