import { HEADER_VT_NAME } from '../../lib/transitions.js';
import AnimatedText from './AnimatedText.jsx';
import styles from './PageHeader.module.css';

// Mounting ear with a screw at the top and bottom.
const Ear = () => (
  <span className={styles.ear} aria-hidden="true">
    <span className={styles.screw} />
    <span className={styles.screw} />
  </span>
);

// Page title on a rack unit's faceplate. It is the morph target of the clicked faceplate.
export default function PageHeader({ tag, title, subtitle }) {
  return (
    <header className={styles.header} style={{ viewTransitionName: HEADER_VT_NAME }}>
      <Ear />
      <div className={styles.plate}>
        {tag && <span className={styles.tag}>{tag}</span>}
        <AnimatedText text={title} />
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
      <Ear />
    </header>
  );
}
