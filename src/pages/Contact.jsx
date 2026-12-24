import { useState } from 'react';
import PageHeader from '../components/common/PageHeader.jsx';
import { SOCIALS } from '../components/layout/Socials.jsx';
import { buildMailto } from '../lib/mailto.js';
import { useLang } from '../i18n/LanguageContext.jsx';
import styles from './Contact.module.css';

const EMAIL = 'jozef@waldhauser.sk';

// `onSend` exists for tests; by default the browser opens the mail client.
export default function Contact({ onSend = (href) => window.location.assign(href) }) {
  const { t } = useLang();
  const [form, setForm] = useState({ name: '', message: '' });
  const [copied, setCopied] = useState(false);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(EMAIL);
      setCopied(true);
    } catch {
      setCopied(false); // no clipboard access: the address is still there to select
    }
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    onSend(buildMailto(form.name, form.message));
  }

  return (
    <>
      <PageHeader tag="U4" title={t('contact.title')} />

      <div className={styles.columns}>
        <div className={styles.info}>
          <p className={styles.intro}>{t('contact.intro')}</p>
          <div className={styles.emailRow}>
            <a className={styles.email} href={`mailto:${EMAIL}`}>
              {EMAIL}
            </a>
            <button type="button" className={styles.copy} onClick={copyEmail} aria-live="polite">
              {t(copied ? 'contact.copied' : 'contact.copy')}
            </button>
          </div>
          <ul className={styles.links}>
            {SOCIALS.map(({ href, logo, name, className }) => (
              <li key={name}>
                <a className={`${styles.link} ${styles[className]}`} href={href} target="_blank" rel="noopener noreferrer">
                  <span className={styles.icon}>
                    <img src={logo} alt="" width="26" height="26" />
                  </span>
                  {name}
                  <span className={styles.arrow} aria-hidden="true">
                    →
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <h2>{t('contact.formTitle')}</h2>
          <label htmlFor="name">{t('contact.name')}</label>
          <input type="text" id="name" name="name" value={form.name} onChange={handleChange} required />

          <label htmlFor="message">{t('contact.message')}</label>
          <textarea id="message" name="message" rows="6" value={form.message} onChange={handleChange} required />

          <button type="submit">{t('contact.submit')}</button>
          <p className={styles.mailNote}>{t('contact.mailNote')}</p>
        </form>
      </div>
    </>
  );
}
