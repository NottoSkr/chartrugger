# Chart Rugger

A live candle chart that dips, fakes you out and mostly climbs, until it rugs. Buy in before it opens, sell before it drops to zero. Everyone plays the same chart at the same time.

Built for Solana Blitz v11, "Play the Market".

**Live on Solana devnet.** Play: https://chartrugger.vercel.app (no wallet, no SOL, practice chips only)

## How it uses MagicBlock

- **Ephemeral Rollup:** one shared table account is delegated to a MagicBlock rollup. Every price, buy and sell is a real transaction there: about 20 ms, zero fees, signed by a throwaway key in the player's browser.
- **VRF:** each round mixes the server's locked key with MagicBlock randomness, so neither side alone decides the chart.
- **Back to Solana:** the table's state can be committed back to devnet with the `save` instruction.

| | |
| --- | --- |
| Program | [`A4BUV8jPwuzcsUka8AmvbHYky2XfbnMBerXPeDbMrHEG`](https://explorer.solana.com/address/A4BUV8jPwuzcsUka8AmvbHYky2XfbnMBerXPeDbMrHEG?cluster=devnet) |
| Table | [`DAAxhdrfhzNtCkAuU2fAMKaHt1PT56eo5icXntLPLGcd`](https://explorer.solana.com/address/DAAxhdrfhzNtCkAuU2fAMKaHt1PT56eo5icXntLPLGcd?cluster=devnet) |
| Rollup | `https://devnet-us.magicblock.app` |

## Doubling down and crowds

- **2×** while you're in adds the same chips again at the current price. Your entry line moves to your average.
- **More people in means longer rounds and a higher top.** Each extra person cuts the rug risk by 5%, down to 55% with 10 in, and slows the climb by exactly as much. The top goes from 100x to 1,000x. The program uses the same numbers when it checks the rug.

## Is it fair?

- **No plan beats another.** On every tick, the average climb exactly pays for the chance of a rug on that tick. The only edge is a 3% chance of an instant rug, so players get back 97% on average. `npm test` checks this with up to 60,000 rounds for each of 3 crowd sizes, and 9 strategies including doubling down.
- **The rug can't be faked.** The server posts its key's fingerprint before it knows MagicBlock's randomness. To end a round it must show the key, and the program re-runs the rug check for every tick. End it one tick early or late and the transaction fails.
- **Anyone can check a round.** Tap a past round and the browser rebuilds the chart from the key and the randomness.

**What that doesn't cover, honestly:** the program checks when the rug lands, but not each price on the way (the browser checks those after the round). The server knows a round's ending once the randomness arrives. Both are fine for practice chips and would have to change before real money.

If the rollup doesn't answer, the game switches to clearly labeled practice rounds run by the server.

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
| `CHAIN` | No | Set to `off` to play practice rounds only. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | No | Upstash Redis, for the practice rounds' feed and leaderboard. On-chain rounds don't need it. |

## Where things are

- `public/engine.js`: the chart maths
- `public/app.js`: the game screen
- `programs/chart-rugger`: the Solana program
- `public/chain.js`: builds and sends its transactions
- `lib/live.js`: runs the on-chain table while someone is watching
- `public/look.js`: seasons and mascots
- `scripts/`: table setup, a full test round, and a two-browser play test
- `lib/rounds.js`: practice rounds
- `lib/game.js`: practice buying, selling, balances
- `lib/store.js`: sells feed and leaderboard
- `api/`: what the browser talks to

## Community versions

Same game and same live chart, with a community's own look, words and links. See `public/brands.js`, then run `node scripts/brand.mjs`. First one: `/cfb`.
