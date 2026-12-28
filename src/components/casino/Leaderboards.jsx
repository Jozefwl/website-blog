import { formatScore } from '../../lib/casino/score.js';
import { useLang } from '../../i18n/LanguageContext.jsx';
import styles from './casino.module.css';

function List({ id, players, me }) {
  const { lang, t } = useLang();
  return (
    <section className={styles.list} data-list={id} aria-labelledby={`list-${id}`}>
      <h2 id={`list-${id}`}>{t(`casino.lists.${id}`)}</h2>
      {players.length === 0 ? (
        <p>—</p>
      ) : (
        <ol>
          {players.map(({ name, score }, i) => (
            <li key={name} aria-current={name === me || undefined}>
              <span className={styles.place}>{i + 1}.</span>
              <span className={styles.listName}>{name}</span>
              <span className={styles.score}>{formatScore(score, lang)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// Who made the most and who made the least, always side by side. `me` is marked.
export default function Leaderboards({ lists, me }) {
  if (!lists) return null;
  return (
    <div className={styles.lists}>
      <List id="winners" players={lists.winners} me={me} />
      <List id="losers" players={lists.losers} me={me} />
    </div>
  );
}
