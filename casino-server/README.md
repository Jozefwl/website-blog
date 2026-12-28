# Casino API

Server of the hidden casino on waldhauser.sk. It runs every game, so nobody can make up a score, and keeps
two public lists: the 15 best and the 15 worst scores. Play money only.

- A score is everything won minus everything bet. Money from JozefPay and blood contracts does not count.
- The rules of the games are in `../src/lib/casino`, shared with the website.

## Develop

Needs Node.js 24.15 or newer. MongoDB is not needed, the development server starts its own in memory
(the first start downloads it, and all data is gone when it stops).

```sh
npm ci
npm run dev      # http://localhost:5001
npm test
```

## API

| Request | Login | Body | |
|---|---|---|---|
| `GET /leaderboard` | | | `{ winners, losers }`, each `{ name, score }` |
| `POST /players/check` | | `{ name }` | `{ exists }` |
| `POST /players` | | `{ name, pin }` | new player: `{ token, me }` |
| `POST /login` | | `{ name, pin }` | `{ token, me }` |
| `GET /me` | yes | | `{ me }` |
| `POST /slots` | yes | `{ bet }` | |
| `POST /roulette` | yes | `{ bets: [{ type, value?, amount }] }` | |
| `POST /blackjack/deal` | yes | `{ bet }` | |
| `POST /blackjack/hit`, `/stand`, `/split` | yes | | |
| `POST /double` | yes | `{ side: "heads" \| "tails" }` | |
| `POST /pay` | yes | `{ direction: "in" \| "out", amount }` | `in` = bank to chips |
| `POST /contract` | yes | | +3,000 to the bank |
| `GET /healthz`, `GET /readyz` | | | for Kubernetes |

Login is the header `Authorization: Bearer <token>`. Every action answers `{ result, me }`, every error `{ error: "code" }`.
Three wrong PINs lock a name for an hour.

## Settings

| Variable | |
|---|---|
| `MONGODB_URI` | connection string with the name of the database, for example `.../casino?...`, required |
| `JWT_SECRET` | signs logins, at least 32 characters, required. A new one logs everybody out |
| `PIN_PEPPER` | mixed into every PIN, at least 32 characters, required. **Never change it**, all PINs would stop working |
| `PORT` | default 5000 |

## First deployment

1. Point the DNS record `casino-api.waldhauser.sk` at the cluster, through Cloudflare.
2. In MongoDB create the database `casino` with its own user.
3. Create the secret by hand. It must never be in git:

   ```sh
   kubectl -n apps create secret generic casino-secrets \
     --from-literal=MONGODB_URI='<connection string>' \
     --from-literal=JWT_SECRET="$(openssl rand -base64 48)" \
     --from-literal=PIN_PEPPER="$(openssl rand -base64 48)"
   ```

4. Run the workflow *Build and Deploy*. ArgoCD must follow the whole `k8s/` folder.

The network policy lets the server out only to port 27017 and to DNS. A MongoDB on another port needs a change in
`k8s/networkpolicy_casino.yaml`.

## Remove a player

Also the way out for a bad name or a forgotten PIN. In `mongosh`, with the name in lower case:

```js
db.players.deleteOne({ key: 'the name' })
```
