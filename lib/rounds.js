// Works out which round is on right now, purely from the clock and a secret.
// Every server copy gets the same answer, so all players share one chart.
import { createHmac } from 'node:crypto';
import { buildRound, sha256Hex, TICK_MS, BET_MS, END_MS } from '../public/engine.js';

const HOUR = 3600_000;
let secret;
export function getSecret() {
  if (secret) return secret;
  secret = process.env.GAME_SECRET;
  if (!secret && process.env.VERCEL) throw new Error('GAME_SECRET is not set');
  return (secret ||= 'local-dev-only');
}

const cache = new Map();
function hour(e) {
  if (cache.has(e)) return cache.get(e);
  const rounds = [];
  let t = e * HOUR;
  for (let k = 0; ; k++) {
    const id = `${e}-${k}`;
    const seed = createHmac('sha256', getSecret()).update('round:' + id).digest('hex');
    const r = buildRound(seed);
    const liveAt = t + BET_MS;
    const deadAt = liveAt + r.end * TICK_MS;
    const nextAt = deadAt + END_MS;
    if (nextAt > (e + 1) * HOUR) break; // won't fit: the next hour's first round opens early
    rounds.push({ id, seed, commit: sha256Hex(seed), betAt: t, liveAt, deadAt, nextAt, ...r });
    t = nextAt;
  }
  cache.set(e, rounds);
  if (cache.size > 4) cache.delete(cache.keys().next().value);
  return rounds;
}
export function roundAt(now) {
  const e = Math.floor(now / HOUR);
  return hour(e).find((r) => now < r.nextAt) || hour(e + 1)[0];
}
export function roundById(id) {
  const m = /^(\d{1,9})-(\d{1,4})$/.exec(String(id));
  if (!m) return null;
  const e = +m[1];
  if (Math.abs(e - Date.now() / HOUR) > 50) return null;
  return hour(e)[+m[2]] || null;
}
export function pastRounds(now, n = 20) {
  const e = Math.floor(now / HOUR);
  return [...hour(e - 1), ...hour(e)].filter((r) => r.deadAt <= now).slice(-n).reverse();
}
// What tick has been reached. Never hand out anything past this.
export const tickAt = (r, now) => Math.min(r.end, Math.max(0, Math.floor((now - r.liveAt) / TICK_MS)));
export const phaseAt = (r, now) => (now < r.liveAt ? 'bet' : now < r.deadAt ? 'live' : 'over');
