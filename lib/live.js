// Runs the on-chain table while at least one person is watching.
//
// Any number of servers can run this at once. They all read the same table and
// work out the same next step from it, and the program ignores repeats, so
// they can't fight over a round. When nobody is watching the table just waits.
import { createHmac } from 'node:crypto';
import * as c from '../public/chain.js';
import { buildRound, sha256Words, sha256Hex, show, TICK_MS, BET_MS, END_MS } from '../public/engine.js';
import { nameFor } from '../public/names.js';
import { getSecret } from './rounds.js';

const er = c.rpc(c.ROLLUP);
const mac = (s) => new Uint8Array(createHmac('sha256', getSecret()).update(s).digest());
const keyFor = (n) => mac('key:' + n);
const words = (w) => { const b = new Uint8Array(32); w.forEach((x, i) => new DataView(b.buffer).setUint32(i * 4, x)); return b; };
const print = (n) => words(sha256Words(keyFor(n)));
export const seedOf = (key, vrf) => { const b = new Uint8Array(64); b.set(key); b.set(vrf, 32); return sha256Hex(b); };
const cents = (p) => Math.round(show(p) * 100);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const subs = new Set();
let op, t = null, readAt = 0, reading = null, running = false, okAt = 0, failAt = 0;
let cur = null, sent = 0, opening = 0, crowdStr = '';
const past = [];

const tell = (type, data) => { for (const f of subs) f(type, data); };
export const healthy = () => Date.now() - failAt > 30_000;

function read() {
  return (reading ||= er.table().then((x) => {
    if (!x) throw new Error('table missing');
    // Answers can arrive out of order. Never step backwards.
    if (!t || x.round > t.round || (x.round === t.round && c.STATUS.indexOf(x.status) >= c.STATUS.indexOf(t.status))) t = x;
    readAt = okAt = Date.now();
    crowd();
  }).finally(() => { reading = null; }));
}
function crowdNow() {
  const seat = (s) => ({ name: nameFor(s.player), chips: s.chips + s.bet });
  return {
    buys: cur && t.round === cur.n ? t.buys : 0,
    sells: t.seats.filter((s) => cur && s.soldRound === cur.n).sort((a, b) => a.soldTick - b.soldTick)
      .map((s) => ({ name: nameFor(s.player), x: s.soldPrice, i: s.soldTick, gain: s.soldPay - s.soldCost })),
    top: t.seats.map(seat).sort((a, b) => b.chips - a.chips).slice(0, 10),
  };
}
function crowd() { const x = crowdNow(), s = JSON.stringify(x); if (s !== crowdStr) { crowdStr = s; tell('crowd', x); } }

const roundMsg = () => ({
  now: Date.now(), chain: true, id: 'c' + cur.n, n: cur.n, commit: cur.commit, betAt: cur.betAt, liveAt: cur.liveAt,
  prices: cur.path ? cur.path.prices.slice(0, sent + 1).map(show) : [1], past: past.filter((x) => x.n !== cur.n),
});
const endMsg = () => ({ now: Date.now(), i: cur.path.end, kind: cur.path.kind, seed: cur.seed, key: cur.key, vrf: cur.vrf, crowd: cur.crowd, peak: show(cur.path.peak), nextAt: cur.nextAt });

function load() { // take on the round that's on the table
  if (cur?.n === t.round) return;
  const key = keyFor(t.round), seed = seedOf(key, c.unhex(t.vrf));
  const betAt = t.openedAt * 1000, liveAt = betAt + BET_MS;
  cur = { n: t.round, commit: t.fingerprint, key: c.hex(key), vrf: t.vrf, seed, path: null, crowd: 0, betAt, liveAt, over: false };
  sent = 0;
  if (t.status !== 'buying') plot();
  tell('round', roundMsg());
}
// Buy-ins are closed, so the crowd is final and the chart can be worked out.
function plot() {
  cur.crowd = t.buys;
  cur.path = buildRound(cur.seed, t.buys);
  sent = Math.max(sent, Math.min(t.tick, cur.path.end - 1));
}
function wrapUp() {
  if (!cur || cur.over || cur.n !== t.round) return;
  if (!cur.path) plot();
  cur.over = true;
  cur.nextAt = Math.max(Date.now(), t.tickAt * 1000) + END_MS;
  if (Date.now() - t.tickAt * 1000 > 8000) cur.nextAt = Date.now() + 1500; // the table was asleep
  past.unshift({ id: 'c' + cur.n, n: cur.n, peak: show(cur.path.peak), kind: cur.path.kind, seed: cur.seed, commit: cur.commit, key: cur.key, vrf: cur.vrf, crowd: cur.crowd });
  past.length = Math.min(past.length, 20);
  tell('end', endMsg());
}

async function step() {
  if (!t || Date.now() - readAt > 3000) await read();
  else if (Date.now() - readAt > 400) read().catch(() => {});
  const now = Date.now();
  if (t.status === 'buying' || t.status === 'live') {
    load();
    if (now < cur.liveAt) return sleep(Math.min(150, cur.liveAt - now));
    if (t.status === 'buying') {
      const sig = await er.send(op, c.start(op.key, cur.n));
      await er.confirm(sig, 3000).catch(() => {}); // another server may have beaten us to it
      await reading?.catch(() => {});
      return read();
    }
    if (!cur.path) plot();
    const i = Math.floor((now - cur.liveAt) / TICK_MS);
    if (i >= cur.path.end) {
      const price = cur.path.kind === 'moon' ? cents(cur.path.prices.at(-1)) : 0;
      const sig = await er.send(op, c.finish(op.key, cur.n, cur.path.end, price, c.unhex(cur.key)));
      await er.confirm(sig, 3000).catch(() => {}); // another server may have beaten us to it
      await reading?.catch(() => {});
      return read();
    }
    if (i > sent) {
      await er.send(op, c.tick(op.key, cur.n, i, cents(cur.path.prices[i])));
      for (let k = sent + 1; k <= i; k++) tell('tick', { i: k, p: show(cur.path.prices[k]), now: Date.now() });
      sent = i;
    }
    return sleep(Math.max(5, TICK_MS - ((Date.now() - cur.liveAt) % TICK_MS) + 2));
  }
  if (t.status === 'rugged' || t.status === 'mooned') {
    if (cur?.n !== t.round) load();
    wrapUp();
    if (now < cur.nextAt) return sleep(Math.min(200, cur.nextAt - now));
  }
  // Open the next round, or ask again if the randomness never came.
  const n = t.status === 'drawing' ? t.round : t.round + 1;
  if (t.status !== 'drawing' || now - t.openedAt * 1000 > 9000) {
    if (now - opening > 2500) { opening = now; await er.send(op, c.open(op.key, n, print(n))); }
  }
  await sleep(120);
  await reading?.catch(() => {});
  return read();
}
async function run() {
  if (running) return;
  running = true;
  op ||= await c.wallet(mac('operator'));
  let bad = 0;
  while (subs.size) {
    try { await step(); bad = 0; } catch (e) {
      if (++bad === 1 || bad % 10 === 0) console.error('table:', e.message);
      if (bad >= 6) { failAt = Date.now(); bad = 0; tell('down', {}); }
      await sleep(300 * bad + 100);
    }
  }
  running = false;
}
export function watch(fn) {
  if (cur && Date.now() - okAt < 5000) {
    fn('round', roundMsg());
    if (cur.over) fn('end', endMsg());
    fn('crowd', crowdNow());
  } else t = null;
  subs.add(fn);
  run().catch((e) => { console.error(e); running = false; });
  return () => subs.delete(fn);
}
