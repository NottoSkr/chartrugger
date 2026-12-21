// Plays one full round on the real rollup, start to finish. Needs GAME_SECRET.
import { createHmac, createHash, randomBytes } from 'node:crypto';
import * as c from '../public/chain.js';
import { buildRound, show } from '../public/engine.js';
const er = c.rpc(c.ROLLUP), S = process.env.GAME_SECRET;
const mac = (x) => new Uint8Array(createHmac('sha256', S).update(x).digest());
const op = await c.wallet(mac('operator')), me = await c.wallet(new Uint8Array(randomBytes(32)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tx = async (name, w, ixs) => { const t = Date.now(); try { const s = await er.send(w, ixs); await er.confirm(s); console.log(name, 'ok', Date.now() - t + 'ms', s.slice(0, 12)); return true; } catch (e) { console.log(name, 'FAILED', e.message); return false; } };
let t = await er.table(); console.log('table', { ...t, seats: t.seats.length });
const n = t.round + 1, key = mac('key:' + n), fp = new Uint8Array(createHash('sha256').update(key).digest());
await tx('sit', me, c.sit(me.key));
if (!await tx('open', op, c.open(op.key, n, fp))) process.exit(1);
for (let k = 0; k < 40 && (t = await er.table()).status !== 'buying'; k++) await sleep(150);
console.log('status', t.status, 'vrf', t.vrf);
await tx('buy', me, c.buy(me.key, n, 100));
await tx('early start (should fail)', op, c.start(op.key, n));
await sleep(6000);
await tx('start', op, c.start(op.key, n)); t = await er.table();
const r = buildRound(createHash('sha256').update(Buffer.concat([key, Buffer.from(t.vrf, 'hex')])).digest('hex'), t.buys);
console.log('crowd', t.buys, 'ends', r.kind, 'at', r.end);
for (let i = 1; i < Math.min(r.end, 9); i++) { await tx('tick ' + i, op, c.tick(op.key, n, i, Math.round(show(r.prices[i]) * 100))); if (i === 3) { await tx('double', me, c.double(me.key, n, 100)); await tx('same double again (should fail)', me, [...c.double(me.key, n, 100), ...c.double(me.key, n, 100)]); } if (i === 5) { await tx('sell', me, c.sell(me.key, n)); await tx('sell again (should fail)', me, c.sell(me.key, n)); } }
if (r.end > 10) await tx('fake early rug (should fail)', op, c.finish(op.key, n, r.end - 1, 0, key));
await tx('wrong key (should fail)', op, c.finish(op.key, n, r.end, 0, mac('x')));
await tx('finish', op, c.finish(op.key, n, r.end, r.kind === 'moon' ? Math.round(show(r.prices.at(-1)) * 100) : 0, key));
t = await er.table(); console.log('table', { ...t, seats: t.seats.filter((x) => x.player === me.key) });
await tx('save to Solana', op, c.save(op.key));
