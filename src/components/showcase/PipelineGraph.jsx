import { pick, useLang } from '../../i18n/LanguageContext.jsx';
import styles from './PipelineGraph.module.css';

// A CI/CD-style pipeline graph (like GitLab / GitHub Actions): stages as columns with a
// label on top, one job node per stage with a "passed" status icon, connectors between them.
// Stacks vertically below 768 px. The Services page shows/hides the graphs.
export default function PipelineGraph({ title, stages }) {
  const { lang } = useLang();
  return (
    <section className={styles.section}>
      <h2 className={styles.title}>{title}</h2>
      <ol className={styles.graph}>
        {stages.map((s) => (
          <li key={pick(s.stage, 'en')} className={styles.stage}>
            <span className={styles.stageName} data-stage>
              {pick(s.stage, lang)}
            </span>
            <div className={styles.job}>
              <span className={styles.status} data-status="passed" aria-hidden="true">
                <svg viewBox="0 0 16 16">
                  <path d="M4 8.4l2.6 2.6L12 5.6" />
                </svg>
              </span>
              <span className={styles.jobText}>
                <span className={styles.jobName} data-job>
                  {pick(s.title, lang)}
                </span>
                {s.note && <span className={styles.note}>{pick(s.note, lang)}</span>}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
