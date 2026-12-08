import { pick, useLang } from '../../i18n/LanguageContext.jsx';
import { badgeUrls } from '../../lib/badges.js';
import styles from './ServiceRow.module.css';

// One live service. The whole row is the link: name, note and live Uptime Kuma badges.
// aria-label keeps the link's name short (just the service), the badges stay readable inside.
export default function ServiceRow({ service }) {
  const { lang, t } = useLang();
  const name = pick(service.name, lang);
  const badges =
    service.monitorId != null &&
    badgeUrls(service.monitorId, {
      online: t('services.badgeOnline'),
      offline: t('services.badgeOffline'),
      uptime: t('services.badgeUptime'),
    });
  return (
    <li>
      <a className={styles.row} href={service.href} target="_blank" rel="noopener noreferrer" aria-label={name}>
        <span className={styles.text}>
          <span className={styles.name}>{name}</span>
          {service.note && <span className={styles.note}>{pick(service.note, lang)}</span>}
        </span>
        {badges && (
          <span className={styles.badges}>
            <img src={badges.status} alt={t('services.statusAlt', { name })} height="28" loading="lazy" decoding="async" />
            <img src={badges.uptime} alt={t('services.uptimeAlt', { name })} height="28" loading="lazy" decoding="async" />
          </span>
        )}
      </a>
    </li>
  );
}
