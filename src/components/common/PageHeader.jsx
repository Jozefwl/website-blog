import { HEADER_VT_NAME } from '../../lib/transitions.js';
import { RACK_UNITS } from '../../data/rackUnits.js';
import AnimatedText from './AnimatedText.jsx';
import styles from './PageHeader.module.css';

// Mounting ear with a screw at the top and bottom.
const Ear = () => (
  <span className={styles.ear} aria-hidden="true">
    <span className={styles.screw} />
    <span className={styles.screw} />
  </span>
);

// Page title on the screen of a rack unit's faceplate. It is the morph target of the clicked faceplate.
// Pages with a unit in the rack also show that unit's command next to the label.
export default function PageHeader({ tag, title, subtitle }) {
  const command = RACK_UNITS.find((unit) => unit.tag === tag)?.caption;
  return (
    <header className={styles.header} style={{ viewTransitionName: HEADER_VT_NAME }}>
      <Ear />
      <div className={styles.plate}>
        <div className={styles.labels}>
          {tag && <span className={styles.tag}>{tag}</span>}
          {command && (
            <span className={styles.command} aria-hidden="true">
              $ {command}
            </span>
          )}
        </div>
        <div className={styles.screen}>
          <AnimatedText text={title} />
          {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        </div>
      </div>
      <Ear />
    </header>
  );
}
