// Plays the real server and tries to cheat it.
import test from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { buildRound, sha256Hex, show, TICK_MS } from '../public/engine.js';

const url = 'http://localhost:3199/api/';
const post = async (p, b) => { const r = await fetch(url + p, { method: 'POST', body: JSON.stringify(b) }); return { code: r.status, ...(await r.json()) }; };

test('live rounds: no leaks, no double sells, no fake balances', { timeout: 240_000 }, async (t) => {
  const srv = spawn('node', ['dev.js'], { env: { ...process.env, PORT: 3199, CHAIN: 'off' } });
  t.after(() => srv.kill());
  await new Promise((r) => srv.stdout.once('data', r));
  const pid = randomBytes(16).toString('hex');
  assert.equal((await post('me', { pid })).bal, 1000);
  assert.equal((await post('me', { pid: 'nope' })).code, 400);
  assert.equal((await post('refill', { pid })).code, 400);
  const fake = Buffer.from(JSON.stringify({ pid, p: { bal: 1e9, v: 99, open: null } })).toString('base64url') + '.x';
  assert.equal((await post('me', { pid, save: fake })).bal, 1000);
  assert.equal((await post('sell', { pid })).code, 400);

  let held = 100, r, bal = 1000, sold = false, full = 0, bought = false;
  const res = await fetch(url + 'stream'); let buf = '';
  const jobs = [];
  outer: for await (const c of res.body) {
    buf += Buffer.from(c); let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const m = /^event: (\w+)\ndata: (.*)$/s.exec(buf.slice(0, i)); buf = buf.slice(i + 2);
      if (!m) continue;
      const d = JSON.parse(m[2]);
      if (m[1] === 'round') {
        assert.ok(!('seed' in d) && !('end' in d) && !('deadAt' in d), 'round leaks its ending');
        assert.ok(d.past.every((x) => x.id !== d.id));
        r = d; r.whole = d.now < d.liveAt; sold = bought = false;
        if (d.liveAt - d.now > 1500) {
          assert.equal((await post('buy', { pid, round: d.id, bet: 5000 })).code, 400);
          assert.equal((await post('buy', { pid, round: d.id, bet: -50 })).code, 400);
          const two = await Promise.all([1, 2].map(() => post('buy', { pid, round: d.id, bet: 100 })));
          assert.equal(two.filter((x) => x.code === 200).length, 1, 'bought twice');
          bal -= 100; bought = true;
          assert.equal((await post('sell', { pid })).code, 400, 'sold before it opened');
        }
      }
      if (m[1] === 'tick') {
        assert.ok(d.now >= r.liveAt + d.i * TICK_MS, 'price sent early');
        r.prices[d.i] = d.p;
        if (d.i === 2 && bought && full === 0) {
          jobs.push(Promise.all([1, 2].map(() => post('double', { pid, cost: 100 }))).then((a) => {
            const ok = a.filter((x) => x.code === 200); assert.ok(ok.length <= 1, 'doubled twice');
            if (ok[0]) { bal -= 100; held = ok[0].open.held; assert.equal(ok[0].open.bet, 200); assert.ok(held > 100 && held < 400); }
          }));
        }
        if (d.i === 5 && bought && full === 0) {
          sold = true;
          await Promise.all(jobs);
          jobs.push(Promise.all([1, 2, 3].map(() => post('sell', { pid }))).then((a) => {
            const ok = a.filter((x) => x.code === 200); assert.ok(ok.length <= 1, 'sold twice');
            if (ok[0]) { bal += ok[0].last.pay; assert.equal(ok[0].bal, bal); assert.equal(ok[0].last.pay, Math.floor(held * ok[0].last.x)); }
          }));
          jobs.push(post('buy', { pid, round: r.id, bet: 100 }).then((x) => assert.equal(x.code, 400)));
        }
      }
      if (m[1] === 'end') {
        await Promise.all(jobs);
        if (!r.whole) continue;
        assert.equal(sha256Hex(d.seed), r.commit, 'fingerprint changed');
        const b = buildRound(d.seed);
        assert.equal(b.end, d.i); assert.deepEqual(b.prices.map(show), r.prices);
        if (d.kind === 'moon' && bought && !sold) bal += Math.floor(held * show(b.prices.at(-1)));
        assert.equal((await post('sell', { pid })).code, 400, 'sold after the rug');
        assert.equal((await post('me', { pid })).bal, bal);
        if (++full === 2) break outer;
      }
    }
  }
});
