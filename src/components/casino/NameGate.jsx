import { useEffect, useRef, useState } from 'react';
import { cleanName, isPin } from '../../lib/casino/names.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

// The door of the casino: a name, then its PIN. A new name creates the PIN, a known one enters it.
export default function NameGate({ api, onEnter, onOffline }) {
  const { t } = useLang();
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [step, setStep] = useState('name'); // name | create | login
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState(null); // { key, vars }
  const pinRef = useRef(null);

  useEffect(() => {
    if (step !== 'name') pinRef.current?.focus();
  }, [step]);

  function changeName(value) {
    setName(value);
    setPin('');
    setProblem(null);
    setStep('name'); // another name, another PIN
  }

  function explain(error) {
    const { code, details } = error;
    setPin('');
    if (code === 'name_taken') setStep('login'); // somebody was faster
    else if (code === 'unknown_name') setStep('create');
    else if (code === 'wrong_pin') setProblem({ key: 'casino.gate.wrongPin', vars: { count: details.triesLeft } });
    else if (code === 'locked') setProblem({ key: 'casino.gate.locked', vars: { count: Math.ceil(details.retryAfter / 60) } });
    else if (code === 'too_many_requests') setProblem({ key: 'casino.gate.tooMany' });
    else onOffline();
    pinRef.current?.focus();
  }

  async function submit(event) {
    event.preventDefault();
    if (!ready || waiting) return;
    setWaiting(true);
    setProblem(null);
    try {
      if (step === 'name') setStep((await api.exists(name)) ? 'login' : 'create');
      else onEnter(await api[step](name, pin));
    } catch (error) {
      explain(error);
    } finally {
      setWaiting(false);
    }
  }

  const ready = cleanName(name) !== null && (step === 'name' || isPin(pin));

  return (
    <form className={`${styles.panel} ${styles.gate}`} onSubmit={submit}>
      <label className={styles.gateField}>
        {t('casino.gate.name')}
        <input type="text" name="username" autoComplete="username" autoCapitalize="words" spellCheck="false" maxLength={20} value={name} onChange={(e) => changeName(e.target.value)} />
      </label>
      {step !== 'name' && (
        <label className={styles.gateField}>
          {t(step === 'create' ? 'casino.gate.createPin' : 'casino.gate.enterPin')}
          <input
            ref={pinRef}
            className={styles.pin}
            type="password"
            name="pin"
            inputMode="numeric"
            autoComplete={step === 'create' ? 'new-password' : 'current-password'}
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
        </label>
      )}
      {problem && (
        <p className={styles.gateProblem} role="alert">
          {t(problem.key, problem.vars)}
        </p>
      )}
      <button type="submit" className={styles.button} disabled={!ready || waiting}>
        {t('casino.gate.enter')}
      </button>
    </form>
  );
}
