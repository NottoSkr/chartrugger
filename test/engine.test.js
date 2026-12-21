import test from 'node:test';
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { buildRound, sha256Hex } from '../public/engine.js';

test('sha256 matches node', () => {
  for (const s of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(200)])
    assert.equal(sha256Hex(s), createHash('sha256').update(s).digest('hex'));
});
test('same seed, same chart', () => {
  assert.deepEqual(buildRound('a'), buildRound('a'));
});
for (const crowd of [1, 4, 10]) test(`no strategy beats the game with ${crowd} in`, () => {
  const N = crowd === 1 ? 60000 : 30000;
  const plans = {
    'sell at 1s': (r) => r.prices[4] ?? 0,
    'sell at 5s': (r) => r.prices[20] ?? 0,
    'sell at 10s': (r) => r.prices[40] ?? 0,
    'first 1.2x': (r) => r.prices.find((p) => p >= 1.2) ?? 0,
    'first 2x': (r) => r.prices.find((p) => p >= 2) ?? 0,
    'first 5x': (r) => r.prices.find((p) => p >= 5) ?? 0,
    'sell first 10% dip': (r) => { let m = 1; for (const p of r.prices.slice(1)) { m = Math.max(m, p); if (p < m * 0.9) return p; } return 0; },
    'double at 1.5x, sell at 3x': (r) => { const i = r.prices.findIndex((p) => p >= 1.5); if (i < 0) return 0; const x = r.prices.slice(i).find((p) => p >= 3) ?? 0; return x + x / r.prices[i] - 1; },
    'after 3 greens': (r) => { for (let i = 4; i < r.prices.length; i++) if (r.prices[i] > r.prices[i-1] && r.prices[i-1] > r.prices[i-2] && r.prices[i-2] > r.prices[i-3]) return r.prices[i]; return 0; },
  };
  const sum = {}, sq = {}; let red = 0, candles = 0, moon = 0, late = 0, lateRed = 0; const len = [], peak = [];
  for (let n = 0; n < N; n++) {
    const r = buildRound('t' + n, crowd);
    for (const k in plans) { const v = plans[k](r); sum[k] = (sum[k] || 0) + v; sq[k] = (sq[k] || 0) + v * v; }
    for (let i = 4; i < r.prices.length; i += 4) { const d = r.prices[i] < r.prices[i-4]; candles++; red += d; if (i > 36) { late++; lateRed += d; } }
    moon += r.kind === 'moon'; len.push(r.end / 4); peak.push(r.peak);
  }
  const q = (a, x) => a.sort((m, n) => m - n)[Math.floor(a.length * x)].toFixed(2);
  console.log('seconds p10/50/90', q(len, .1), q(len, .5), q(len, .9), '| peak', q(peak, .1), q(peak, .5), q(peak, .9), '| red candles', (red / candles).toFixed(2), 'late', (lateRed / late).toFixed(2), '| moon', moon / N);
  for (const k in plans) {
    const m = sum[k] / N, se = Math.sqrt((sq[k] / N - m * m) / N);
    console.log(k.padEnd(20), (m * 100).toFixed(1) + '%', '+/-', (se * 100).toFixed(1));
    assert.ok(Math.abs(m - 0.97) < 4 * se, `${k} pays ${m}`);
  }
});
