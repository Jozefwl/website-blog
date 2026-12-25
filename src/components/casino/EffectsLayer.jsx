import { useEffect, useImperativeHandle, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { createEffects } from '../../lib/casino/effects.js';
import styles from './EffectsLayer.module.css';

// Full-screen canvas above everything, also above JozefPay. Purely decorative: clicks go through
// it, screen readers skip it, and with reduced motion it is not there at all.
export default function EffectsLayer({ ref }) {
  const reduceMotion = useReducedMotion();
  const canvasRef = useRef(null);
  const effects = useRef(null);

  useImperativeHandle(ref, () => ({
    notes: (count) => effects.current?.notes(count),
    win: (size) => effects.current?.win(size),
  }), []);

  useEffect(() => {
    if (reduceMotion) return undefined;
    effects.current = createEffects(canvasRef.current);
    return () => {
      effects.current.stop();
      effects.current = null;
    };
  }, [reduceMotion]);

  if (reduceMotion) return null;
  return <canvas ref={canvasRef} className={styles.layer} aria-hidden="true" />;
}
