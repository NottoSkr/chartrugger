// Two real browsers playing real on-chain rounds. Run from a folder with playwright installed.
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.cwd() + '/')('playwright');
const URL_ = process.env.URL_ || 'http://localhost:3100/', out = process.cwd() + '/';
const b = await chromium.launch(), errs = [], log = [], shots = new Set();
const open = async (q) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.stack.slice(0, 300))); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); await p.goto(URL_ + q); await p.waitForTimeout(500); await p.click('#helpBox [data-close]'); return p; };
const A = await open(''), B = await open('?season=halloween');
const q = (p, s) => p.textContent(s);
const shot = async (p, n, full) => { if (!shots.has(n)) { shots.add(n); await p.screenshot({ path: out + n + '.jpg', type: 'jpeg', quality: 70, fullPage: !!full }); } };
const stop = Date.now() + +(process.env.SECS || 100) * 1000; let bought = 0, sold = 0;
while (Date.now() < stop) {
  for (const [p, at, n] of [[A, 1.15, 'A'], [B, 99, 'B']]) {
    const go = await q(p, '#go'), t0 = Date.now();
    if (go.startsWith('BUY IN')) { await p.click('#go'); await p.waitForFunction(() => !document.querySelector('#go').textContent.startsWith('Buying'), null, { timeout: 9000 }); bought++; log.push(`${n} buy ${Date.now() - t0}ms -> ${await q(p, '#go')} | chips ${await q(p, '#bal')} ${await q(p, '#toast')}`); await shot(p, n + '-bet'); }
    else if (go.startsWith('SELL')) { if (n === 'A' && !(await p.isDisabled('#double')) && (await q(p, '#mid')).startsWith('100 in')) { await p.click('#double'); await p.waitForFunction(() => document.querySelector('#double').textContent !== 'Doubling…', null, { timeout: 9000 }); log.push(`A 2x ${Date.now() - t0}ms -> ${await q(p, '#mid')} | chips ${await q(p, '#bal')} ${await q(p, '#toast')}`); await shot(p, 'A-double'); continue; } const x = parseFloat(await q(p, '#price')); if (x > 1.1) await shot(p, n + '-live'); if (x >= at) { await p.click('#go'); await p.waitForFunction(() => !/SELL|Selling/.test(document.querySelector('#go').textContent), null, { timeout: 9000 }); sold++; log.push(`${n} sell ${Date.now() - t0}ms at ${x} -> ${await q(p, '#stamp')} | chips ${await q(p, '#bal')} ${await q(p, '#toast')}`); await shot(p, n + '-sold'); } }
    else if (go === 'Rugged') { await p.waitForTimeout(300); await shot(p, n + '-rug'); }
  }
  await A.waitForTimeout(50);
}
await A.click('#tab [data-v=best]'); await A.waitForTimeout(200); await shot(A, 'A-full', true);
if (await A.locator('#past button').count()) { await A.click('#past button'); await A.waitForTimeout(250); await shot(A, 'A-check'); log.push('check: ' + await q(A, '#ckTitle')); }
console.log(log.join('\n')); console.log('bought', bought, 'sold', sold, 'status', await q(A, '#status'), '|', await q(A, '#chainTag'), '\nerrors', errs.slice(0, 5));
await b.close();
