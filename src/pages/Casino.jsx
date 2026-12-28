import { useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from '../components/common/PageHeader.jsx';
import RackLink from '../components/common/RackLink.jsx';
import Blackjack from '../components/casino/Blackjack.jsx';
import Roulette from '../components/casino/Roulette.jsx';
import Slots from '../components/casino/Slots.jsx';
import JozefPay from '../components/casino/JozefPay.jsx';
import GameIcon from '../components/casino/GameIcon.jsx';
import CoinFlip from '../components/casino/CoinFlip.jsx';
import EffectsLayer from '../components/casino/EffectsLayer.jsx';
import Leaderboards from '../components/casino/Leaderboards.jsx';
import NameGate from '../components/casino/NameGate.jsx';
import { CASINO_URL } from '../config.js';
import { createCasinoApi } from '../lib/casino/api.js';
import casinoStyles from '../components/casino/casino.module.css';
import { useLang } from '../i18n/LanguageContext.jsx';
import styles from './Casino.module.css';

const NOTES_PER_TAP = 4;
const LISTS_POLL_MS = 60_000;
const LISTS_AFTER_ROUND_MS = 1000; // several quick rounds ask once
const CONTRACT_RETRIES = 4;

const GAMES = [
  { id: 'slots', Game: Slots },
  { id: 'blackjack', Game: Blackjack },
  { id: 'roulette', Game: Roulette },
];

function safeLocalStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Hidden page behind the loose screw. Play money only. The casino server decides every game and keeps
// the money; this page shows it. `api` and `gatewayRng` only exist so tests can replace the server and
// pin JozefPay's waits.
export default function Casino({ api: givenApi, gatewayRng = Math.random }) {
  const { t } = useLang();
  const api = useMemo(() => givenApi ?? createCasinoApi({ url: CASINO_URL, storage: safeLocalStorage() }), [givenApi]);
  const [view, setView] = useState('loading'); // loading | gate | play | offline
  // `me` is the player as shown. While a round is still being shown it lags behind `latest`, the
  // player as the server knows them.
  const [me, setMe] = useState(null);
  const latest = useRef(null);
  const [lists, setLists] = useState(null);
  const [notice, setNotice] = useState(null);
  const [paying, setPaying] = useState(false);
  const [gamble, setGamble] = useState(null); // the amount while the coin-flip dialog is open
  const [gameId, setGameId] = useState('slots');
  const [gameKey, setGameKey] = useState(0); // a new one restarts the game from the server's state
  const [bet, setBet] = useState(10); // the picked chip, kept when switching games
  const effects = useRef(null);
  const listsTimer = useRef(null);

  const loadLists = async () => setLists(await api.leaderboard());
  const refreshLists = () => loadLists().catch(() => {}); // old lists are better than none
  const refreshListsSoon = () => {
    listsTimer.current ??= setTimeout(() => {
      listsTimer.current = null;
      refreshLists();
    }, LISTS_AFTER_ROUND_MS);
  };

  function enter(player) {
    latest.current = player;
    setMe(player);
    setNotice(null);
    setGameId(player.round ? 'blackjack' : 'slots'); // an open round goes on where it was
    setView('play');
  }

  function leave() {
    setPaying(false);
    setGamble(null);
    setView('gate');
  }

  async function connect() {
    setView('loading');
    try {
      const [player] = await Promise.all([api.signedIn() ? api.me().catch(ignoreOldLogin) : null, loadLists()]);
      if (player) enter(player);
      else setView('gate');
    } catch {
      setView('offline');
    }
  }

  const ignoreOldLogin = (error) => {
    if (error.code !== 'login_needed') throw error;
    return null;
  };

  // Something went wrong with a move. Nothing is repeated: the server says how things stand.
  async function recover(error) {
    let problem = error;
    if (error.code !== 'login_needed' && error.code !== 'too_many_requests') {
      try {
        latest.current = await api.me();
        setMe(latest.current);
        setGameKey((key) => key + 1);
        return;
      } catch (again) {
        problem = again;
      }
    }
    if (problem.code === 'login_needed') leave();
    else if (problem.code === 'too_many_requests') setNotice('casino.gate.tooMany');
    else setView('offline');
  }

  // One move of a game. The stake leaves the shown chips now, the rest is shown by `reveal`.
  async function act(path, body, stake) {
    try {
      const answer = await api.act(path, body);
      latest.current = answer.me;
      setNotice(null);
      setMe((shown) => ({ ...shown, chips: shown.chips - stake, offer: null }));
      return answer;
    } catch (error) {
      await recover(error);
      return null;
    }
  }

  function reveal({ quiet = false } = {}) {
    setMe(quiet ? { ...latest.current, offer: null } : latest.current);
    refreshListsSoon();
  }

  // Money moves work next to a round that is still being shown, so only the difference is applied.
  // Returns whether it worked.
  async function moveMoney(path, body, chipsChange) {
    try {
      const { me: next } = await api.act(path, body);
      latest.current = next;
      setMe((shown) => ({ ...shown, bank: next.bank, chips: shown.chips + chipsChange, offer: shown.offer && next.offer }));
      return true;
    } catch (error) {
      if (error.code === 'too_soon') throw error;
      await recover(error);
      return false;
    }
  }

  const pay = (direction, amount) => moveMoney('/pay', { direction, amount }, direction === 'in' ? amount : -amount);

  // The server wants a few seconds between two contracts. Very fast fingers wait here.
  async function signContract() {
    for (let i = 0; i < CONTRACT_RETRIES; i += 1) {
      try {
        return await moveMoney('/contract', {}, 0);
      } catch {
        await sleep(1000);
      }
    }
    return false;
  }

  const onWin = (profit, size) => {
    if (profit > 0) effects.current?.win(size);
  };
  const dropOffer = () => setMe((shown) => ({ ...shown, offer: null }));
  const switchGame = (id) => {
    dropOffer();
    setGameId(id);
  };

  useEffect(() => {
    connect();
    const poll = setInterval(() => document.visibilityState === 'visible' && refreshLists(), LISTS_POLL_MS);
    return () => {
      clearInterval(poll);
      clearTimeout(listsTimer.current);
      listsTimer.current = null;
    };
  }, [api]);

  // Keep the easter egg out of search results.
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  const { Game } = GAMES.find((g) => g.id === gameId);

  return (
    <>
      <PageHeader tag="U?" title={t('casino.title')} subtitle={t('casino.subtitle')} />

      {view === 'loading' && (
        <p className={styles.state} role="status">
          {t('load.booting')}
        </p>
      )}
      {view === 'offline' && (
        <div className={styles.state} role="alert">
          <p>{t('casino.gate.offline')}</p>
          <button type="button" className={casinoStyles.button} onClick={connect}>
            {t('load.reload')}
          </button>
        </div>
      )}
      {view === 'gate' && <NameGate api={api} onEnter={enter} onOffline={() => setView('offline')} />}

      {view === 'play' && (
        <>
          <div className={styles.player}>
            <span className={styles.name}>{me.name}</span>
            <button
              type="button"
              className={styles.logOut}
              onClick={() => {
                api.logOut();
                leave();
              }}
            >
              {t('casino.gate.logOut')}
            </button>
          </div>
          <div className={styles.bar}>
            <p className={styles.chips} aria-live="polite">
              {t('casino.chips')} <strong data-testid="chips">{me.chips}</strong>
            </p>
            <button type="button" className={casinoStyles.button} onClick={() => setPaying(true)}>
              {t('casino.addFunds')}
            </button>
          </div>
          {notice && (
            <p className={styles.notice} role="alert">
              {t(notice)}
            </p>
          )}

          {paying && (
            <JozefPay
              bank={me.bank}
              chips={me.chips}
              onPay={pay}
              onContract={signContract}
              onContractTap={() => effects.current?.notes(NOTES_PER_TAP)}
              delayRng={gatewayRng}
              onClose={() => setPaying(false)}
            />
          )}

          <div className={styles.tabs} role="group" aria-label={t('casino.games')}>
            {GAMES.map((g) => (
              <button key={g.id} type="button" className={styles.tab} aria-pressed={g.id === gameId} onClick={() => switchGame(g.id)}>
                <GameIcon id={g.id} />
                {t(`casino.${g.id}.title`)}
              </button>
            ))}
          </div>

          <Game
            key={`${gameId}-${gameKey}`}
            bet={bet}
            setBet={setBet}
            chips={me.chips}
            openRound={me.round}
            act={act}
            reveal={reveal}
            onWin={onWin}
            offer={me.offer}
            onAcceptOffer={() => {
              setGamble(me.offer);
              dropOffer();
            }}
            onDeclineOffer={dropOffer}
          />

          <EffectsLayer ref={effects} />
          {gamble && (
            <CoinFlip
              amount={gamble}
              onFlip={(side) => act('/double', { side }, 0)}
              onSettle={(won) => {
                reveal();
                if (won) effects.current?.win('small');
              }}
              onClose={() => setGamble(null)}
            />
          )}
        </>
      )}

      {view !== 'offline' && <Leaderboards lists={lists} me={view === 'play' ? me.name : undefined} />}

      <p className={styles.back}>
        <RackLink to="/">{t('casino.back')}</RackLink>
      </p>
    </>
  );
}
