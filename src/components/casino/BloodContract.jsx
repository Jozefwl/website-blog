import { useEffect, useRef, useState } from 'react';
import { CONTRACT_PAYOUT, CONTRACT_TAPS, formatMoney } from '../../lib/casino/gateway.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './BloodContract.module.css';

const LAST_TAPS = 5; // fewer than this left: the button changes its tune

// "I ran out of money": sign the contract, then tap 30 times. `onTap` runs on every tap and
// `onPaid` once, on the last one. Leaving before that pays nothing.
export default function BloodContract({ onTap = () => {}, onPaid, onBack }) {
  const { lang, t } = useLang();
  const [signed, setSigned] = useState(false);
  const [left, setLeft] = useState(CONTRACT_TAPS);
  const leftRef = useRef(CONTRACT_TAPS); // counts taps that arrive before React renders again
  const buttonRef = useRef(null);

  useEffect(() => {
    buttonRef.current?.focus();
  }, [signed]);

  function tap() {
    if (leftRef.current === 0) return;
    leftRef.current -= 1;
    setLeft(leftRef.current);
    onTap();
    if (leftRef.current === 0) onPaid();
  }

  const earned = ((CONTRACT_TAPS - left) * CONTRACT_PAYOUT) / CONTRACT_TAPS;

  return (
    <div className={styles.paper}>
      <h2 className={styles.title}>{t('pay.contract.title')}</h2>
      <p className={styles.text}>{t('pay.contract.text')}</p>
      {signed ? (
        <>
          <p className={styles.earned}>{formatMoney(earned, lang)}</p>
          <button
            key="tap"
            ref={buttonRef}
            type="button"
            className={styles.tap}
            disabled={left === 0}
            onClick={tap}
            onKeyDown={(e) => e.repeat && e.key !== 'Tab' && e.preventDefault()} // holding a key is not tapping
          >
            {left < LAST_TAPS ? t('pay.contract.lastTaps') : t('pay.contract.tap', { count: left })}
          </button>
        </>
      ) : (
        <button key="sign" ref={buttonRef} type="button" className={styles.sign} onClick={() => setSigned(true)}>
          {t('pay.contract.sign')}
        </button>
      )}
      <button type="button" className={styles.back} disabled={left === 0} onClick={onBack}>
        {t('pay.back')}
      </button>
    </div>
  );
}
