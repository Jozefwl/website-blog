const TOKEN_KEY = 'casino.token';
const TIMEOUT_MS = 10_000;

// `code` is what the server said ("wrong_pin", "locked", ...), or "offline" when there was no sensible answer.
export class CasinoError extends Error {
  constructor(code, details = {}) {
    super(code);
    this.code = code;
    this.details = details;
  }
}

// Everything the website asks the casino server (casino-server/). The login is kept in `storage`;
// without storage it lasts until the page is closed.
export function createCasinoApi({ url, storage, fetch = (...args) => globalThis.fetch(...args) }) {
  let token = null;
  try {
    token = storage?.getItem(TOKEN_KEY) ?? null;
  } catch {
    // Blocked storage: the login lives in memory.
  }

  function keepToken(value) {
    token = value;
    try {
      if (value === null) storage?.removeItem(TOKEN_KEY);
      else storage?.setItem(TOKEN_KEY, value);
    } catch {
      // Blocked storage, see above.
    }
  }

  async function request(method, path, body) {
    let status;
    let answer;
    try {
      const response = await fetch(url + path, {
        method,
        headers: {
          ...(body && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      answer = await response.json(); // an error page of Cloudflare is not JSON
    } catch {
      throw new CasinoError('offline');
    }
    if (status < 300) return answer;
    if (status >= 500 || !answer?.error) throw new CasinoError('offline');
    if (answer.error === 'login_needed') keepToken(null);
    throw new CasinoError(answer.error, answer);
  }

  async function signIn(path, name, pin) {
    const answer = await request('POST', path, { name, pin });
    keepToken(answer.token);
    return answer.me;
  }

  return {
    signedIn: () => token !== null,
    leaderboard: () => request('GET', '/leaderboard'),
    exists: async (name) => (await request('POST', '/players/check', { name })).exists,
    create: (name, pin) => signIn('/players', name, pin),
    login: (name, pin) => signIn('/login', name, pin),
    logOut: () => keepToken(null),
    me: async () => (await request('GET', '/me')).me,
    // One move in a game or with money: { result, me }.
    act: (path, body = {}) => request('POST', path, body),
  };
}
