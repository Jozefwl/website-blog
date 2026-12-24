import { useState } from 'react';
import PageHeader from '../components/common/PageHeader.jsx';
import Socials from '../components/layout/Socials.jsx';
import PipelineGraph from '../components/showcase/PipelineGraph.jsx';
import ServiceRow from '../components/showcase/ServiceRow.jsx';
import { LIVE_SERVICES, RELEASE_FLOW, VISITOR_FLOW } from '../data/services.js';
import { useLang } from '../i18n/LanguageContext.jsx';
import styles from './Services.module.css';

// Status comes from live Uptime Kuma badge images, so the page needs no backend call.
export function ServicesView() {
  const { t } = useLang();
  const [diagrams, setDiagrams] = useState(false);

  return (
    <>
      <PageHeader tag="U3" title={t('services.title')} subtitle={t('services.subtitle')} />

      <div className={styles.toggleRow}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={diagrams}
          aria-controls="service-diagrams"
          onClick={() => setDiagrams((v) => !v)}
        >
          {t(diagrams ? 'services.hideDiagram' : 'services.showDiagram')}
          <svg className={styles.chevron} viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3.5 6l4.5 4.5L12.5 6" />
          </svg>
        </button>
      </div>
      {diagrams && (
        <div id="service-diagrams">
          <PipelineGraph title={t('services.release')} stages={RELEASE_FLOW} />
          <PipelineGraph title={t('services.visitor')} stages={VISITOR_FLOW} />
        </div>
      )}

      <section className={styles.section}>
        <h2 className={styles.title}>{t('services.live')}</h2>
        <ul className={styles.rows}>
          {LIVE_SERVICES.map((service) => (
            <ServiceRow key={service.href} service={service} />
          ))}
        </ul>
      </section>

      <Socials />
    </>
  );
}

export default ServicesView;
