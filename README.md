# Chart Rugger

A live candle chart that dips, fakes you out and mostly climbs, until it rugs. Buy in before it opens, sell before it drops to zero. Everyone plays the same chart at the same time.

Built for Solana Blitz v11, "Play the Market".

**Status: practice chips only, and not on-chain yet.** Rounds run on a server. The MagicBlock program is the next step.

## Is it fair?

- **No plan beats another.** On every tick, the average climb exactly pays for the chance of a rug on that tick. The only edge is a 3% chance of an instant rug, so players get back 97% on average. `npm test` checks this with 60,000 rounds and 8 strategies.
- **Rounds are locked first.** The SHA-256 fingerprint of a round's key is shown before buy-ins close and the key is shown after. The browser rebuilds the chart from the key with the same code the server used (`public/engine.js`).
- **What that doesn't cover:** whoever holds the server secret could work out future rounds. That is fine for practice chips and not fine for real money.

## Run it

```
npm run dev     # then open http://localhost:3000
npm test
```

No packages to install. Needs Node 20 or newer.

## Settings

| Name | Needed? | What it does |
| --- | --- | --- |
| `GAME_SECRET` | Yes, when hosted | Long random text that every round is made from. Never share it. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Recommended | Upstash Redis, so the feed and leaderboard are shared and survive restarts. |

## Where things are

- `public/engine.js`: the chart maths
- `public/app.js`: the game screen
- `lib/rounds.js`: which round is on right now
- `lib/game.js`: buying, selling, balances
- `lib/store.js`: sells feed and leaderboard
- `api/`: what the browser talks to
