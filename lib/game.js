import { createHmac, timingSafeEqual } from 'node:crypto';
import { show } from '../public/engine.js';
import { nameFor } from '../public/names.js';
import { roundAt, roundById, tickAt, phaseAt, getSecret } from './rounds.js';
import { loadPlayer, savePlayer, once, addBuy, addSell } from './store.js';

export const START = 1000, MIN_BET = 10;
export class Oops extends Error {}

export { nameFor };

// The browser keeps a signed copy of its balance so a server restart can't wipe it.
const sign = (s) => createHmac('sha256', getSecret()).update('save:' + s).digest('base64url');
function pack(pid, p) {
  const body = Buffer.from(JSON.stringify({ pid, p })).toString('base64url');
  return body + '.' + sign(body);
}
function unpack(pid, save) {
  try {
    const [body, mac] = String(save).split('.');
    const a = Buffer.from(mac), b = Buffer.from(sign(body));
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const d = JSON.parse(Buffer.from(body, 'base64url'));
    return d.pid === pid ? d.p : null;
  } catch { return null; }
}

async function open({ pid, save }) {
  if (!/^[a-f0-9]{32}$/.test(String(pid))) throw new Oops('Reload the page and try again.');
  let p = await loadPlayer(pid);
  const s = save && unpack(pid, save);
  if (s && (!p || s.v > p.v)) p = s;
  p ||= { bal: START, open: null, v: 0 };
  // Finish a bet left over from a round that has ended.
  if (p.open) {
    const r = roundById(p.open.round);
    if (!r || Date.now() >= r.deadAt) {
      const o = p.open;
      p.open = null; p.v++;
      if (r?.kind === 'moon' && await once(`sell:${pid}:${o.round}`)) {
        const x = show(r.prices.at(-1)), pay = Math.floor((o.held ?? o.bet) * x);
        p.bal += pay;
        p.last = { round: o.round, x, pay, bet: o.bet, moon: true };
        await addSell(o.round, { name: nameFor(pid), x, i: r.end, gain: pay - o.bet });
      }
      await savePlayer(pid, p);
    }
  }
  return p;
}
const out = (pid, p, extra) => ({ name: nameFor(pid), bal: p.bal, open: p.open, last: p.last || null, save: pack(pid, p), ...extra });

export async function me(b) { return out(b.pid, await open(b)); }

export async function buy(b) {
  const p = await open(b);
  const r = roundAt(Date.now());
  if (b.round !== r.id || phaseAt(r, Date.now()) !== 'bet') throw new Oops('Too late, that round already started.');
  if (p.open) throw new Oops("You're already in this round.");
  const bet = Math.floor(Number(b.bet));
  if (!(bet >= MIN_BET)) throw new Oops(`Smallest buy is ${MIN_BET} chips.`);
  if (bet > p.bal) throw new Oops("You don't have that many chips.");
  if (!await once(`buy:${b.pid}:${r.id}`)) throw new Oops("You're already in this round.");
  p.bal -= bet; p.open = { round: r.id, bet, held: bet }; p.v++;
  await savePlayer(b.pid, p);
  await addBuy(r.id);
  return out(b.pid, p);
}

export async function sell(b) {
  const now = Date.now(); // the moment the tap reached us
  const p = await open(b);
  if (!p.open) throw new Oops(p.last?.moon && p.last.round === b.round ? 'Already sold at the moon!' : 'Too late. It rugged first.');
  const r = roundById(p.open.round);
  const i = tickAt(r, now);
  if (i < 1) throw new Oops("Trading hasn't opened yet.");
  if (i >= r.end) throw new Oops('Too late. It rugged first.');
  if (!await once(`sell:${b.pid}:${r.id}`)) throw new Oops('You already sold.');
  const x = show(r.prices[i]), pay = Math.floor((p.open.held ?? p.open.bet) * x), bet = p.open.bet;
  p.bal += pay; p.open = null; p.last = { round: r.id, x, pay, bet, i }; p.v++;
  await savePlayer(b.pid, p);
  await addSell(r.id, { name: nameFor(b.pid), x, i, gain: pay - bet });
  return out(b.pid, p);
}

// Double down: put in as many chips again at the current price.
export async function double(b) {
  const now = Date.now();
  const p = await open(b);
  if (!p.open) throw new Oops('Too late. It rugged first.');
  const r = roundById(p.open.round), i = tickAt(r, now), bet = p.open.bet;
  if (i < 1) throw new Oops("The chart hasn't opened yet.");
  if (i >= r.end) throw new Oops('Too late. It rugged first.');
  if (b.cost !== bet) throw new Oops('Already doubled.');
  if (bet > p.bal) throw new Oops("You don't have enough chips to double.");
  if (!await once(`double:${b.pid}:${r.id}:${bet}`)) throw new Oops('Already doubled.');
  p.bal -= bet;
  p.open = { round: r.id, bet: bet * 2, held: (p.open.held ?? bet) + bet / show(r.prices[i]) }; p.v++;
  await savePlayer(b.pid, p);
  return out(b.pid, p);
}

export async function refill(b) {
  const p = await open(b);
  if (p.open) throw new Oops('Finish this round first.');
  if (p.bal >= MIN_BET) throw new Oops('You still have chips to play with.');
  p.bal = START; p.v++;
  await savePlayer(b.pid, p);
  return out(b.pid, p);
}
