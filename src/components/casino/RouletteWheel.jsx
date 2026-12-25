import { useEffect, useRef } from 'react';
import { POCKET_DEG, WHEEL_ORDER, colorOf, pocketAngle } from '../../lib/casino/roulette.js';
import { ballPosition, planBallPath } from '../../lib/casino/wheelMotion.js';
import styles from './casino.module.css';

const COLORS = { red: '#b3202a', black: '#14161b', green: '#13803c' };
const WOOD = '#4a2712';
const WOOD_LIGHT = '#8a5228';
const GOLD = '#f3d98f';
// Radii, with 100 = the edge of the wheel.
const R_TRACK = 83; // where the ball runs
const R_POCKET_OUT = 77;
const R_POCKET_IN = 46;
const R_BALL_REST = 53; // ball sitting in a pocket, clear of the numbers
const BALL_SIZE = 10.8; // its width; must match .ball in the CSS (5.4% of the wheel)

// Angle 0 = top, clockwise (like a clock).
const point = (deg, r) => {
  const a = (deg * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)];
};

// Percentages of the ball itself, so it works at every wheel size.
const ballAt = (r) => `translateY(${((-r / BALL_SIZE) * 100).toFixed(2)}%)`;

function wedge(i) {
  const a0 = i * POCKET_DEG - POCKET_DEG / 2;
  const a1 = a0 + POCKET_DEG;
  const [x0, y0] = point(a0, R_POCKET_OUT);
  const [x1, y1] = point(a1, R_POCKET_OUT);
  const [x2, y2] = point(a1, R_POCKET_IN);
  const [x3, y3] = point(a0, R_POCKET_IN);
  return `M${x0},${y0} A${R_POCKET_OUT},${R_POCKET_OUT} 0 0 1 ${x1},${y1} L${x2},${y2} A${R_POCKET_IN},${R_POCKET_IN} 0 0 0 ${x3},${y3}Z`;
}

// The wheel spins clockwise; the ball runs the other way, drops, hops over a few dividers and
// rolls into the winning pocket (see lib/casino/wheelMotion.js). The snap on `settled` is only a
// safety net for dropped frames. `spin` = { result, durationMs } (durationMs 0 = no animation).
export default function RouletteWheel({ spin, settled, label = 'Roulette wheel' }) {
  const wheelRef = useRef(null);
  const armRef = useRef(null); // turns around the middle and carries the ball
  const ballRef = useRef(null);
  const angles = useRef({ wheel: 0, ball: 0 });
  const final = useRef(null);
  const frame = useRef(0);

  function place(wheelDeg, ballDeg, r) {
    if (!wheelRef.current) return;
    wheelRef.current.style.transform = `rotate(${wheelDeg}deg)`;
    armRef.current.style.transform = `rotate(${ballDeg}deg)`;
    ballRef.current.style.transform = ballAt(r);
  }

  // Before the first spin the ball waits on the track.
  useEffect(() => place(0, 0, R_TRACK), []);

  useEffect(() => {
    if (!spin) return undefined;
    const { result, durationMs } = spin;
    const start = angles.current;
    if (!durationMs) {
      final.current = { wheel: start.wheel, ball: start.wheel + pocketAngle(result) };
      return undefined;
    }
    const plan = planBallPath({ result, start, rng: Math.random, track: R_TRACK, rest: R_BALL_REST });
    const end = ballPosition(plan, 1);
    final.current = { wheel: end.wheel % 360, ball: end.ball % 360 };

    const t0 = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / durationMs);
      const pos = ballPosition(plan, t);
      place(pos.wheel, pos.ball, pos.r);
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [spin]);

  useEffect(() => {
    if (!settled || !final.current) return;
    cancelAnimationFrame(frame.current);
    angles.current = final.current;
    place(final.current.wheel, final.current.ball, R_BALL_REST);
  }, [settled, spin]);

  return (
    <div className={styles.wheel} role="img" aria-label={label}>
      <svg viewBox="-100 -100 200 200" aria-hidden="true">
        <circle r="99" fill={WOOD} />
        <circle r="95" fill="none" stroke={WOOD_LIGHT} strokeWidth="5" />
        <circle r="84" fill="none" stroke="rgba(0,0,0,.35)" strokeWidth="8" />
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d="M0,-87l3,5l-3,5l-3,-5z" fill={GOLD} transform={`rotate(${i * 45 + 22})`} />
        ))}
      </svg>
      <svg ref={wheelRef} className={styles.turning} viewBox="-100 -100 200 200" aria-hidden="true">
        {WHEEL_ORDER.map((n, i) => (
          <g key={n}>
            <path d={wedge(i)} fill={COLORS[colorOf(n)]} stroke={GOLD} strokeWidth="0.7" />
            <text y="-67" transform={`rotate(${i * POCKET_DEG})`} textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#fff">
              {n}
            </text>
          </g>
        ))}
        <circle r="61" fill="none" stroke={GOLD} strokeWidth="0.7" />
        <circle r={R_POCKET_IN} fill={WOOD} stroke={GOLD} strokeWidth="1.5" />
        <circle r="34" fill="none" stroke={WOOD_LIGHT} strokeWidth="3" />
        <path d="M0-29V29M-29 0H29" stroke="#c9a24a" strokeWidth="5" strokeLinecap="round" />
        <path d="M0-30h0M0 30h0M-30 0h0M30 0h0" stroke={GOLD} strokeWidth="8" strokeLinecap="round" />
        <circle r="12" fill={GOLD} />
        <circle r="6" fill={WOOD} />
      </svg>
      <div ref={armRef} className={styles.turning}>
        <span ref={ballRef} className={styles.ball} data-testid="ball" data-pocket={settled && spin ? spin.result : undefined} />
      </div>
    </div>
  );
}
