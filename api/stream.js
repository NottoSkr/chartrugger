// The live feed. Prices go out one tick at a time, at the moment they happen.
import { roundAt, pastRounds, tickAt, phaseAt } from '../lib/rounds.js';
import { crowd } from '../lib/store.js';
import { TICK_MS, show } from '../public/engine.js';

const LIFE = 280_000; // close before the host's 300s limit; the browser reconnects by itself
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req, res) {
  let gone = false;
  req.on('close', () => { gone = true; });
  res.on('close', () => { gone = true; });
  const born = Date.now();
  let r;
  try { r = roundAt(born); } catch (e) { console.error(e); res.statusCode = 500; return res.end(); }
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store, no-transform',
    'x-accel-buffering': 'no',
  });
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  res.write('retry: 800\n\n');

  let cur = null, sent = 0, ended = false, crowdAt = 0, crowdStr = '';
  while (!gone && Date.now() - born < LIFE) {
    const now = Date.now();
    r = roundAt(now);
    if (r.id !== cur) {
      cur = r.id; ended = false; crowdStr = ''; crowdAt = 0;
      sent = phaseAt(r, now) === 'bet' ? 0 : Math.min(tickAt(r, now), r.end - 1);
      send('round', {
        now, id: r.id, commit: r.commit, betAt: r.betAt, liveAt: r.liveAt,
        prices: r.prices.slice(0, sent + 1).map(show),
        past: pastRounds(now).filter((x) => x.id !== r.id).map((x) => ({ id: x.id, peak: show(x.peak), kind: x.kind, seed: x.seed, commit: x.commit })),
      });
    }
    const i = tickAt(r, now);
    while (sent < Math.min(i, r.prices.length - 1)) { sent++; send('tick', { i: sent, p: show(r.prices[sent]), now }); }
    if (i >= r.end && now >= r.liveAt && !ended) {
      ended = true;
      send('end', { now, i: r.end, kind: r.kind, seed: r.seed, peak: show(r.peak), nextAt: r.nextAt });
    }
    if (now - crowdAt > 1000) {
      crowdAt = now;
      const s = JSON.stringify(await crowd(r.id));
      if (s !== crowdStr) { crowdStr = s; res.write(`event: crowd\ndata: ${s}\n\n`); }
    }
    const t = Date.now();
    const next = t < r.liveAt ? Math.min(r.liveAt - t, 500)
      : t < r.deadAt ? TICK_MS - ((t - r.liveAt) % TICK_MS)
      : Math.min(r.nextAt - t, 500);
    await sleep(Math.max(5, next + 2));
  }
  res.end();
}
