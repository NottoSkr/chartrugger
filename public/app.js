import { buildRound, sha256Hex, show, TICK_MS, TICKS_PER_CANDLE as TPC, moonAt } from './engine.js';
import * as sol from './chain.js';
import { nameFor } from './names.js';
import { BRANDS } from './brands.js';
import { startLook, themeFor, mascot } from './look.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const fx = (p) => p.toFixed(2) + 'x';
const mem = {
  get(k) { try { return localStorage.getItem('cr.' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('cr.' + k, v); } catch { /* private mode */ } },
};
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const css = getComputedStyle(document.documentElement);
const C = {};
const readColors = () => { for (const k of ['bg', 'up', 'down', 'gold', 'rug', 'ink', 'dim', 'edge', 'card']) C[k] = css.getPropertyValue('--' + k).trim(); };
readColors();

const brand = BRANDS[document.documentElement.dataset.brand];
const say = brand?.words ?? { crash: 'RUGGED', ended: 'Rugged. Next round soon', button: 'Rugged', after: 'Then it rugged.', late: 'Too late. It rugged first.' };

// ---------- state ----------
let pid = mem.get('pid');
if (!/^[a-f0-9]{32}$/.test(pid || '')) {
  pid = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  mem.set('pid', pid);
}
let history = [];
// A throwaway wallet that lives in this browser. It only ever holds practice chips.
let seed = mem.get('seed');
if (!/^[a-f0-9]{64}$/.test(seed || '')) { seed = sol.hex(crypto.getRandomValues(new Uint8Array(32))); mem.set('seed', seed); }
const wallet = sol.wallet(sol.unhex(seed));
const er = sol.rpc(sol.ROLLUP);
let me = null;          // { name, bal, open, last }
let round = null;       // the round on screen
let offset = 0;         // server clock minus this phone's clock
let doubling = false;   // a 2× is on its way
let busy = false, queued = false, online = false;
let sold = null;        // my sell in this round
let soldAvg = 1;        // my average buy price when I sold
let lost = 0;           // what I lost in this round
let crowd = { buys: 0, sells: [], best: [], top: [] };
let lastSig = null;     // my latest transaction, for the explorer link
let view = mem.get('view') === 'line' ? 'line' : 'candles';
let tab = 'sells';
let sound = mem.get('sound') === '1';
const seen = new Map(); // fingerprints this phone saw before the round ran
const now = () => Date.now() + offset;
const phase = () => (!round ? 'none' : round.end ? 'over' : now() < round.liveAt ? 'bet' : 'live');
const inRound = () => me?.open && round && me.open.round === round.id;

// ---------- talking to the server ----------
// On-chain rounds: the browser signs and sends straight to the MagicBlock rollup.
async function chainMe() {
  const w = await wallet, t = await er.table();
  const s = t?.seats.find((x) => x.player === w.key);
  me = { name: nameFor(w.key), chain: true, seat: !!s, bal: s ? s.chips : 1000, open: s?.bet ? { round: 'c' + t.round, bet: s.bet, held: s.held } : null,
    last: s?.soldRound ? { round: 'c' + s.soldRound, x: s.soldPrice, bet: s.soldCost, pay: s.soldPay, i: s.soldTick } : null };
  return me;
}
async function chainDo(path, body) {
  const w = await wallet, n = round?.n;
  if (path === 'me') return chainMe();
  const ixs = path === 'sell' ? sol.sell(w.key, n) : path === 'double' ? sol.double(w.key, n, body.cost) : path === 'refill' ? sol.sit(w.key)
    : [...(me?.seat ? [] : sol.sit(w.key)), ...sol.buy(w.key, n, Math.floor(body.bet))];
  const sig = await er.send(w, ixs);
  await er.confirm(sig);
  lastSig = sig; drawProof();
  return chainMe();
}
async function call(path, body = {}) {
  if (!round || round.chain) {
    try { return await chainDo(path, body); }
    catch (e) {
      if (path === 'me' && !round) return; // the feed will tell us which mode we're in
      throw new Error(e.code >= 6000 ? sol.SAY[e.code] || 'The program said no. Try again.' : 'The chain is slow right now. Try again.');
    }
  }
  let r;
  try {
    r = await fetch('api/' + path, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pid, save: mem.get('save'), ...body }), signal: AbortSignal.timeout(8000),
    });
  } catch { throw new Error('No connection. Check your signal and try again.'); }
  const d = await r.json().catch(() => ({ error: 'Server hiccup. Try again.' }));
  if (!r.ok) throw new Error(/rugged first/.test(d.error) ? say.late : d.error);
  me = d; mem.set('save', d.save);
  return d;
}
let toastT;
function toast(msg, good) { $('toast').textContent = msg; $('toast').className = good ? 'up' : ''; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').textContent = ''; }, 4500); }

async function refresh() { try { await call('me'); } catch (e) { toast(e.message); } paint(); }

let es, lastMsg = 0;
function connect() {
  es?.close();
  lastMsg = Date.now();
  es = new EventSource('api/stream');
  const on = (t, fn) => es.addEventListener(t, (e) => { lastMsg = Date.now(); online = true; fn(JSON.parse(e.data)); paint(); });
  es.onerror = () => { online = false; paint(); };
  on('round', (d) => {
    offset = d.now - Date.now();
    const fresh = round?.id !== d.id;
    if (fresh) { sold = null; lost = 0; crowd = { ...crowd, buys: 0, sells: [] }; disp = 1; rugT = 0; stamp(); }
    if (fresh) hideBoom();
    if (now() < d.liveAt) seen.set(d.id, d.commit);
    const switched = !!round?.chain !== !!d.chain || (round === null && !d.chain);
    round = { ...d, end: null };
    history = d.past.length || !d.chain ? d.past : history;
    applyTheme(); drawPast(); drawProof(); drawTabs();
    if (switched || !me) refresh();
    if (fresh && me?.open && me.open.round !== d.id) refresh();
    if (queued && phase() === 'bet') { queued = false; buy(); }
  });
  on('tick', (d) => {
    if (!round) return;
    offset = Math.max(offset, d.now - Date.now());
    const prev = round.prices.at(-1);
    round.prices[d.i] = d.p;
    if (brand?.puffs && d.i % TPC === 0 && d.p > round.prices[d.i - TPC]) puffs.push({ i: d.i, t: performance.now(), s: Math.random() });
    if (d.i % 2 === 0) blip(180 + 160 * Math.log2(1 + d.p), d.p >= prev ? 'triangle' : 'sine');
  });
  on('end', (d) => {
    if (!round) return;
    round.end = d; rugT = performance.now();
    if (!history.some((h) => h.id === round.id)) history = [{ id: round.id, peak: d.peak, kind: d.kind, seed: d.seed, commit: round.commit, key: d.key, vrf: d.vrf, crowd: d.crowd }, ...history].slice(0, 20);
    drawPast();
    const had = inRound();
    if (d.kind === 'rug') {
      boom(); playBoom();
      if (!calm) { const m = document.querySelector('main'); m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake'); }
      if (had && !busy) { lost = me.open.bet; stamp('rug', say.crash, `You lost ${fmt(me.open.bet)} chips`); navigator.vibrate?.([90, 40, 160]); }
      else if (sold) stamp('win', `Sold ${fx(sold.x)}`, `${say.after} Peak was ${fx(d.peak)}`);
      else stamp('rug', say.crash, `Peaked at ${fx(d.peak)}`);
    } else stamp('moon', 'MOON', had ? 'Sold for you at the top' : `Hit ${fx(d.peak)}`);
    if (had && !busy) setTimeout(refresh, 250);
  });
  on('crowd', (d) => { crowd = { top: [], best: [], ...d }; drawList(); });
}
// Phones freeze the feed in the background. Notice silence and reconnect.
setInterval(() => { if (!document.hidden && Date.now() - lastMsg > 14000) { online = false; paint(); connect(); } }, 2000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { connect(); if (round) refresh(); } });

// ---------- actions ----------
const betVal = () => Math.floor(+$('bet').value.replace(/\D/g, '')) || 0;
function setBet(n) { $('bet').value = Math.max(10, Math.min(n, Math.max(10, me?.bal ?? n))); mem.set('bet', $('bet').value); paint(); }

async function buy() {
  if (busy || !round) return;
  busy = true; paint();
  try { await call('buy', { bet: betVal(), round: round.id }); chime([330, 440]); }
  catch (e) { toast(e.message); }
  busy = false; paint();
}
async function sell() {
  if (busy) return;
  busy = true; paint();
  const id = round.id, bet = me.open.bet;
  soldAvg = bet / me.open.held;
  try {
    const d = await call('sell', { round: id });
    if (round.id === id) {
      sold = d.last;
      const g = sold.pay - sold.bet;
      stamp(g >= 0 ? 'win' : 'rug', `Sold ${fx(sold.x)}`, `${g >= 0 ? '+' : '−'}${fmt(Math.abs(g))} chips`);
      if (!round.end) setTimeout(() => { if (round?.id === id && !round.end) stamp(); }, 1600);
    }
    chime([523, 659, 784]); navigator.vibrate?.(40);
  } catch (e) {
    toast(e.message);
    await refresh();
    if (round.end?.kind === 'rug' && round.id === id && !sold) { lost ||= bet; stamp('rug', say.crash, 'Your sell came in too late'); }
  }
  busy = false; paint();
}
async function double() {
  if (doubling || busy || !inRound()) return;
  doubling = true; paint();
  const bet = me.open.bet;
  try { await call('double', { cost: bet, round: round.id }); toast(`Doubled. You have ${fmt(bet * 2)} chips in.`, true); chime([392, 523]); navigator.vibrate?.(30); }
  catch (e) { toast(round.end ? say.late : e.message); if (!sold && !round.end) await refresh(); }
  doubling = false; paint();
}
$('double').onclick = () => { ac(); double(); };
$('go').onclick = async () => {
  ac();
  const ph = phase();
  if (inRound()) { if (ph === 'live') sell(); return; }
  if (me && me.bal < 10) { busy = true; paint(); try { await call('refill'); setBet(100); } catch (e) { toast(e.message); } busy = false; paint(); return; }
  if (ph === 'bet') return buy();
  queued = !queued; paint();
};
$('amount').onclick = (e) => {
  const a = e.target.dataset.a; if (!a || $('amount').classList.contains('off')) return;
  setBet(a === 'half' ? Math.floor(betVal() / 2) : a === 'double' ? betVal() * 2 : me?.bal ?? 1000);
};
$('bet').oninput = () => { $('bet').value = $('bet').value.replace(/\D/g, '').slice(0, 9); paint(); };
$('bet').onblur = () => setBet(betVal());
$('bet').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };

function seg(id, get, set) {
  const draw = () => $(id).querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', b.dataset.v === get()));
  $(id).onclick = (e) => { if (e.target.dataset.v) { set(e.target.dataset.v); draw(); } };
  draw();
}
seg('view', () => view, (v) => { view = v; mem.set('view', v); });
seg('tab', () => tab, (v) => { tab = v; drawList(); });
const drawSound = () => $('sound').setAttribute('aria-checked', sound);
$('sound').onclick = () => { sound = !sound; mem.set('sound', sound ? '1' : '0'); drawSound(); if (sound) { ac(); chime([440, 660]); } };
drawSound();
$('help').onclick = () => $('helpBox').showModal();
document.querySelectorAll('dialog').forEach((d) => { d.onclick = (e) => { if (e.target === d || 'close' in e.target.dataset) d.close(); }; });

// ---------- words on screen ----------
function stamp(cls, big, small) {
  const s = $('stamp');
  s.hidden = !cls; if (!cls) return;
  s.className = cls; s.textContent = big;
  const el = document.createElement('small'); el.textContent = small; s.append(el);
  if (!calm) { s.style.animation = 'none'; void s.offsetWidth; s.style.animation = ''; }
}
function put(id, t) { if ($(id).textContent !== t) $(id).textContent = t; }
function paint() {
  const ph = phase(), go = $('go'), mine = inRound(), p = round?.prices.at(-1) ?? 1;
  const secs = round ? Math.max(0, Math.ceil((round.liveAt - now()) / 1000)) : 0;
  put('bal', me ? fmt(me.bal) : '…');
  put('price', ph === 'over' && round.end.kind === 'rug' ? '0.00x' : fx(p));
  $('price').className = 'num ' + (ph === 'over' && round.end.kind === 'rug' ? 'down' : ph === 'bet' || p === 1 ? '' : p > 1 ? 'up' : 'down');
  const who = crowd.buys ? ` · ${crowd.buys} in${round?.chain ? ` · top ${fmt(moonAt(crowd.buys))}x` : ''}` : '';
  put('status', !online ? 'Reconnecting…' : ph === 'bet' ? `Opens in ${secs}s${who}` : ph === 'live' ? `Live${who}` : ph === 'over' ? (round.end.kind === 'rug' ? say.ended : 'Mooned. Next round soon') : 'Connecting…');

  const mid = $('mid');
  let label = '', val = '', cls = '';
  if (mine) {
    const v = Math.floor(me.open.held * (ph === 'bet' ? 1 : p)), g = v - me.open.bet;
    if (ph === 'over' && round.end.kind === 'rug') { label = 'Lost'; val = '−' + fmt(me.open.bet); cls = 'down'; }
    else { label = `${fmt(me.open.bet)} in, now`; val = `${g < 0 ? '−' : '+'}${fmt(Math.abs(g))}`; cls = g < 0 ? 'down' : 'up'; }
  } else if (sold) { const g = sold.pay - sold.bet; label = `Sold at ${fx(sold.x)}`; val = `${g < 0 ? '−' : '+'}${fmt(Math.abs(g))}`; cls = g < 0 ? 'down' : 'up'; }
  else if (lost) { label = 'Lost'; val = '−' + fmt(lost); cls = 'down'; }
  const key = label + val; if (mid.dataset.k !== key) { mid.dataset.k = key; mid.textContent = label; if (val) { const s = document.createElement('strong'); s.className = 'num ' + cls; s.textContent = val; mid.append(s); } }

  let text, c = '', dis = false;
  const amt = betVal(), poor = me && !mine && me.bal < 10, bad = me && !poor && (amt < 10 || amt > me.bal);
  if (!me || !round || !online) { text = 'Connecting…'; dis = true; }
  else if (mine && ph === 'live') { text = busy ? 'Selling…' : `SELL for ${fmt(me.open.held * p)}`; c = 'sell' + (me.open.held * p < me.open.bet ? ' red' : ''); dis = busy || round.prices.length < 2; }
  else if (mine && ph === 'bet') { text = `You're in. Opens in ${secs}s`; dis = true; }
  else if (mine) { text = round.end.kind === 'rug' ? say.button : 'Sold at the moon'; dis = true; }
  else if (poor) { text = 'Get 1,000 new chips'; dis = busy; }
  else if (bad) { text = amt < 10 ? 'Smallest buy is 10' : 'Not enough chips'; dis = true; }
  else if (ph === 'bet') { text = busy ? 'Buying…' : `BUY IN for ${fmt(amt)}`; dis = busy; }
  else if (queued) { text = `Buying next round. Tap to cancel`; c = 'wait'; }
  else text = 'BUY next round';
  put('go', text); if (go.className !== c) go.className = c; go.disabled = dis;
  // While you're in, the bet row turns into the double down button.
  const dbl = mine && (ph === 'bet' || ph === 'live'), cant = dbl && me.open.bet > me.bal;
  $('amount').hidden = dbl; $('double').hidden = !dbl;
  if (dbl) {
    put('double', doubling ? 'Doubling…' : cant ? 'Not enough chips to double' : ph === 'bet' ? '2× opens with the chart' : `2×  Double down: add ${fmt(me.open.bet)}`);
    $('double').disabled = doubling || busy || cant || ph === 'bet' || round.prices.length < 2;
  }
  const lock = mine || busy || poor;
  $('amount').classList.toggle('off', !!lock);
  document.querySelectorAll('#amount button,#amount input').forEach((b) => { b.disabled = !!lock; });
}
setInterval(paint, 200);

function row(cells, mine) {
  const li = document.createElement('li'); if (mine) li.className = 'me';
  for (const [t, tag, cls] of cells) { const e = document.createElement(tag); e.textContent = t; if (cls) e.className = cls; li.append(e); }
  return li;
}
function drawList() {
  const l = $('list'); let rows;
  if (tab === 'sells') rows = [...crowd.sells].reverse().slice(0, 12).map((s) => row([[s.name + (s.name === me?.name ? ' (you)' : ''), 'span'], [(s.gain < 0 ? '−' : '+') + fmt(Math.abs(s.gain)), 'span'], [fx(s.x), 'b', s.x >= 1 ? 'up' : 'down']], s.name === me?.name));
  else if (round?.chain) rows = crowd.top.map((s, i) => row([[`${i + 1}. ${s.name}${s.name === me?.name ? ' (you)' : ''}`, 'span'], [fmt(s.chips), 'b']], s.name === me?.name));
  else rows = crowd.best.map((s, i) => row([[`${i + 1}. ${s.name}${s.name === me?.name ? ' (you)' : ''}`, 'span'], [fx(s.x), 'b', s.x >= 1 ? 'up' : 'down']], s.name === me?.name));
  if (!rows.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = tab === 'sells' ? 'Nobody has sold yet this round.' : 'Nobody here yet. Be the first.'; rows = [li]; }
  l.replaceChildren(...rows);
}

// ---------- proof it's on-chain ----------
const explorer = (path) => `https://explorer.solana.com/${path}?cluster=custom&customUrl=${encodeURIComponent(sol.ROLLUP)}`;
function drawTabs() { document.querySelector('#tab [data-v=best]').textContent = round?.chain ? 'Most chips' : 'Best sells today'; }
function drawProof() {
  const on = !!round?.chain;
  $('chainTag').textContent = on ? `Round ${fmt(round.n)} · live on Solana devnet with MagicBlock` : round ? "Practice round. The chain isn't answering right now" : '';
  $('txLink').hidden = !on || !lastSig; if (lastSig) $('txLink').href = explorer('tx/' + lastSig);
  $('tableLink').hidden = !on; $('tableLink').href = explorer('address/' + sol.TABLE);
}
let theme = null;
function applyTheme() {
  const next = brand?.theme ?? themeFor(round?.n ?? (+round?.id.split('-')[1] || 0));
  if (theme === next) return;
  theme = next;
  for (const [k, v] of Object.entries(theme.colors)) document.documentElement.style.setProperty('--' + k, v);
  document.querySelector('meta[name=theme-color]').content = theme.colors.bg;
  readColors(); $('themeName').textContent = theme.name;
}

// ---------- past rounds and the fairness check ----------

function drawPast() {
  $('past').replaceChildren(...history.map((h) => {
    const b = document.createElement('button');
    b.textContent = fx(h.peak); b.className = h.peak >= 10 ? 'big' : h.peak >= 2 ? 'ok' : '';
    b.setAttribute('aria-label', `Round peaked at ${fx(h.peak)}. Check it`);
    b.onclick = () => check(h); return b;
  }));
}
function check(h) {
  // On-chain rounds: the key must match the fingerprint, and key + MagicBlock's
  // randomness must give the chart. Practice rounds: the seed is the key.
  let seedOk = true;
  if (h.key) { const b = new Uint8Array(64); b.set(sol.unhex(h.key)); b.set(sol.unhex(h.vrf), 32); seedOk = sha256Hex(b) === h.seed; }
  const r = buildRound(h.seed, h.crowd), saw = seen.get(h.id);
  const ok = seedOk && sha256Hex(h.key ? sol.unhex(h.key) : h.seed) === h.commit && Math.abs(show(r.peak) - h.peak) < 0.011 && (!saw || saw === h.commit);
  put('ckTitle', ok ? `Checks out: peaked at ${fx(h.peak)}` : 'This round does not match');
  put('ckText', !ok ? "The key doesn't produce the round you were shown."
    : (saw ? 'Your phone saved this fingerprint before the round started, and it still matches. ' : "The key matches the fingerprint. You weren't watching when this round started, so your phone can't confirm when it was locked. ")
      + `Your phone just rebuilt the whole chart from ${h.key ? "the key and MagicBlock's randomness" : 'the key'}: it ran ${(r.end * TICK_MS / 1000).toFixed(1)} seconds.`);
  put('ckCommit', h.commit); put('ckSeed', h.key || h.seed); put('ckVrf', h.vrf || 'Not used in practice rounds');
  $('checkBox').showModal();
  const cv = $('ckChart'), d = devicePixelRatio || 1, w = cv.clientWidth, ht = 120, g = cv.getContext('2d');
  cv.width = w * d; cv.height = ht * d; g.scale(d, d);
  const all = r.kind === 'rug' ? [...r.prices, 0] : r.prices, mx = Math.max(...all);
  g.beginPath(); all.forEach((p, i) => g.lineTo(8 + (i / Math.max(1, all.length - 1)) * (w - 16), 110 - (p / mx) * 98));
  g.strokeStyle = r.kind === 'rug' ? C.down : C.gold; g.lineWidth = 2; g.stroke();
}

// ---------- community extras ----------
let puffs = [];
let clip = null;
if (brand?.boom && !calm) {
  clip = Object.assign(document.createElement('video'), { src: brand.boom, muted: true, playsInline: true, preload: 'auto' });
  clip.id = 'boomClip'; clip.setAttribute('aria-hidden', 'true'); clip.hidden = true;
  clip.onended = hideBoom;
  $('stamp').before(clip);
}
function playBoom() {
  puffs = [];
  if (!clip || document.hidden) return;
  clip.hidden = false; clip.currentTime = 0;
  clip.play().catch(hideBoom); // some phones block it in low power mode; the game is fine without
}
function hideBoom() { if (clip) { clip.pause(); clip.hidden = true; } }

// ---------- the chart ----------
const cv = $('chart'), g = cv.getContext('2d');
let W = 0, H = 0, disp = 1, lo = 0.9, hi = 1.15, rugT = 0, lastF = 0;
new ResizeObserver(() => { const d = Math.min(3, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); }).observe(cv);
const AX = 54, RUG = 20;

function wax(y, w, fade) { // melted candle wax for the CFB floor
  g.save(); g.globalAlpha = 1 - fade; g.fillStyle = C.rug; g.beginPath(); g.moveTo(0, y + 5);
  for (let i = 0; i < w; i += 26) g.quadraticCurveTo(i + 13, y - 3 + ((i / 26) % 3) * 3, i + 26, y + 5);
  g.lineTo(w, y + RUG); g.lineTo(0, y + RUG); g.fill();
  g.fillStyle = C.up; g.globalAlpha = 0.35 * (1 - fade);
  for (let i = 9; i < w; i += 39) { g.beginPath(); g.ellipse(i, y + 9, 8, 1.8, 0, 0, 7); g.fill(); }
  g.restore();
}
function gas(t, X0, sw, Y) { // a small puff drifting up from each green candle
  puffs = puffs.filter((p) => t - p.t < 1500);
  g.save(); g.fillStyle = brand.puffs;
  for (const p of puffs) {
    const k = (t - p.t) / 1500, x = X0 + (p.i / TPC) * sw + 10 + k * 14, y = Y(round.prices[p.i] ?? 1) - 14 - k * 40;
    for (let n = 0; n < 4; n++) {
      g.globalAlpha = 0.3 * (1 - k);
      g.beginPath(); g.arc(x + Math.sin(n * 2.1 + p.s * 6 + k * 3) * (4 + k * 9), y + Math.cos(n * 1.7) * (3 + k * 6), 4 + k * 9, 0, 7); g.fill();
    }
  }
  g.restore();
}
function carpet(x, y, w) { // the rug the whole chart is standing on
  g.save(); g.translate(x, y);
  g.fillStyle = C.rug; g.fillRect(0, 0, w, RUG - 6);
  g.strokeStyle = C.gold; g.lineWidth = 1.5; g.beginPath();
  g.moveTo(0, 2); g.lineTo(w, 2); g.moveTo(0, RUG - 8); g.lineTo(w, RUG - 8); g.stroke();
  g.fillStyle = C.ink;
  for (let i = 10; i < w - 4; i += 18) { g.beginPath(); g.moveTo(i, 4); g.lineTo(i + 5, 7); g.lineTo(i, 10); g.lineTo(i - 5, 7); g.fill(); }
  g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath();
  for (let i = 2; i < w; i += 5) { g.moveTo(i, RUG - 6); g.lineTo(i, RUG - 1); } g.stroke();
  g.restore();
}
function step(range) { const raw = range / 4, m = 10 ** Math.floor(Math.log10(raw)), n = raw / m; return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * m; }

function frame(t) {
  requestAnimationFrame(frame);
  if (!W || document.hidden) return;
  const dt = Math.min(100, t - lastF); lastF = t;
  g.clearRect(0, 0, W, H);
  const ph = phase(), rugged = round?.end?.kind === 'rug';
  const ps = round?.prices ?? [1], last = ps.at(-1);
  const fall = rugged ? Math.min(1, (t - rugT) / (calm ? 1 : 380)) : 0;
  disp += (last - disp) * (1 - Math.exp(-dt / 70));
  const cur = rugged ? last * (1 - fall * fall) : disp;

  // candles: 4 ticks each, the last one still moving
  const cs = [];
  for (let i = 0; i < ps.length - 1 || !cs.length; i += TPC) {
    const part = ps.slice(i, i + TPC + 1), live = i + TPC >= ps.length - 1;
    if (live) part[part.length - 1] = part.length > 1 ? disp : 1;
    cs.push({ o: part[0], c: part.at(-1), h: Math.max(...part), l: Math.min(...part) });
  }
  if (rugged) cs.push({ o: last, c: cur, h: last, l: cur, rug: true });

  const plotW = W - AX, top = 52, bot = H - RUG - 10;
  const slots = Math.max(18, Math.min(34, cs.length + 4)), sw = plotW / slots;
  const from = Math.max(0, cs.length - slots + 2), vis = cs.slice(from);
  let a = Math.min(...vis.map((c) => c.l)), b = Math.max(...vis.map((c) => c.h));
  if (from === 0) { a = Math.min(a, 1); b = Math.max(b, 1); }
  if (rugged) a = 0;
  const pad = Math.max((b - a) * 0.1, b * 0.03); const tl = rugged ? 0 : Math.max(0, a - pad), th = b + pad;
  const k = 1 - Math.exp(-dt / 130);
  if (ph === 'bet' && ps.length < 2) { lo += (0.9 - lo) * k; hi += (1.15 - hi) * k; } else { lo += (tl - lo) * k; hi += (th - hi) * k; }
  const Y = (p) => bot - ((p - lo) / (hi - lo)) * (bot - top), X = (n) => (n - from) * sw + sw / 2;

  // price scale
  g.font = '500 14px BC,sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
  const st = step(hi - lo);
  for (let p = Math.ceil(lo / st) * st; p <= hi; p += st) {
    const y = Y(p); if (y < 8 || y > bot + 2) continue;
    g.fillStyle = C.edge; g.globalAlpha = 0.55; g.fillRect(0, Math.round(y), plotW, 1); g.globalAlpha = 1;
    g.fillStyle = C.dim; g.fillText(p.toFixed(st < 0.1 ? 2 : st < 1 ? 1 : 0) + 'x', plotW + 8, y);
  }
  g.save(); g.beginPath(); g.rect(0, 0, plotW, H); g.clip();
  if (view === 'line') {
    const pts = ps.map((p, i) => [X(0) - sw / 2 + (i / TPC) * sw, Y(i === ps.length - 1 && i ? disp : p)]);
    if (rugged) pts.push([pts.at(-1)[0] + sw * 0.6 * fall, Y(cur)]);
    g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y));
    g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = rugged ? C.down : last >= 1 ? C.up : C.down; g.stroke();
    g.lineTo(pts.at(-1)[0], bot + 10); g.lineTo(pts[0][0], bot + 10); g.globalAlpha = 0.13; g.fillStyle = g.strokeStyle; g.fill(); g.globalAlpha = 1;
  } else {
    vis.forEach((c, i) => {
      if (ps.length < 2 && !rugged) return;
      const x = (i + 0.5) * sw, bw = Math.max(3, sw * (c.rug ? 0.9 : 0.68));
      g.fillStyle = c.c >= c.o ? C.up : C.down;
      g.fillRect(x - 1, Y(c.h), 2, Math.max(1, Y(c.l) - Y(c.h)));
      const y1 = Y(Math.max(c.o, c.c)), y2 = Y(Math.min(c.o, c.c)); g.fillRect(x - bw / 2, y1, bw, Math.max(2, y2 - y1));
    });
  }
  // where people sold
  const place = (s) => [X(0) - sw / 2 + (s.i / TPC) * sw, Y(s.x)];
  for (const s of crowd.sells) { if (s.name === me?.name) continue; const [x, y] = place(s); if (x < 0) continue; g.fillStyle = C.ink; g.strokeStyle = C.card; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.stroke(); }
  if (sold?.i && ps.length - 1 - sold.i > TPC * 2) { const [x, y] = place(sold); if (x > -20) { g.fillStyle = C.gold; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x - 6, y - 15); g.lineTo(x + 6, y - 15); g.fill(); g.font = '700 15px BC,sans-serif'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = C.card; const ty = Math.max(12, y - 25), tx = Math.max(34, x); g.strokeText('You sold', tx, ty); g.fillText('You sold', tx, ty); } }
  g.restore();

  // my entry line
  if (inRound() || sold) {
    const avg = inRound() ? me.open.bet / me.open.held : sold ? soldAvg : 1, y0 = Y(avg), y = Math.min(bot, Math.max(top, y0));
    g.strokeStyle = C.gold; g.lineWidth = 1.5; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(0, y); g.lineTo(plotW, y); g.stroke(); g.setLineDash([]);
    g.font = '700 14px BC,sans-serif'; g.textAlign = 'right'; g.lineWidth = 4; g.strokeStyle = C.card; g.fillStyle = C.gold;
    const s = `${avg > 1.004 ? 'Your average' : 'You bought'} ${fx(avg)}${y0 > bot + 1 ? ' ↓' : ''}`; g.strokeText(s, plotW - 6, y - 10); g.fillText(s, plotW - 6, y - 10);
  }
  // price tag on the scale
  if (ph !== 'none') {
    const y = Math.min(bot, Math.max(top, Y(cur))), col = rugged || last < 1 ? C.down : last > 1 ? C.up : C.dim;
    g.fillStyle = col; g.globalAlpha = 0.5; g.fillRect(0, Math.round(y), plotW, 1); g.globalAlpha = 1;
    g.beginPath(); g.roundRect(plotW + 2, y - 11, AX - 4, 22, 5); g.fill();
    g.fillStyle = '#1a1012'; g.font = '700 15px BC,sans-serif'; g.textAlign = 'center'; g.fillText(cur >= 100 ? cur.toFixed(1) + 'x' : fx(cur), plotW + AX / 2, y + 0.5);
  }
  if (brand?.puffs && !calm && puffs.length) gas(t, X(0) - sw / 2, sw, Y);
  // the mascot rides the newest candle, and goes down with it
  if (theme && ph !== 'none') {
    const n = view === 'line' ? (ps.length - 1) / TPC - 0.5 : cs.length - 1;
    const mx = Math.min(plotW - 20, Math.max(22, X(Math.max(0, n)))), sz = theme.size || 42;
    const bob = calm ? 0 : Math.sin(t / 260) * 1.6, spin = rugged && !calm ? fall * 2.6 : ph === 'live' ? Math.max(-0.22, Math.min(0.22, (disp - last) * -1.5)) : 0;
    const img = mascot(theme, theme.hat ? look.hat : undefined), my = Math.min(bot, Math.max(top, Y(cur)));
    if (img?.complete && img.naturalWidth) { g.save(); g.translate(mx, my - sz / 2 + 3 + bob); g.rotate(spin); g.drawImage(img, -sz / 2, -sz / 2, sz, sz); g.restore(); }
  }
  // the rug: yanked away when it's over, rolled back in for the next one
  let rx = 0;
  if (rugged) rx = -W * 1.1 * Math.min(1, ((t - rugT) / 420) ** 2);
  else if (ph === 'bet' && round) rx = -W * Math.max(0, 1 - Math.max(0, now() - round.betAt) / 700) ** 3;
  if (brand?.floor === 'wax') wax(H - RUG, W, rugged ? Math.min(1, (t - rugT) / 500) : Math.min(1, -rx / W));
  else if (rx > -W) carpet(rx, H - RUG, W);
}

// ---------- sound ----------
let actx;
function ac() { if (sound && !actx) { try { actx = new AudioContext(); } catch { /* no audio */ } } actx?.resume?.(); }
function tone(f, at, len, vol, type = 'triangle', to) {
  if (!sound || !actx || document.hidden) return;
  const o = actx.createOscillator(), v = actx.createGain(), s = actx.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(f, s); if (to) o.frequency.exponentialRampToValueAtTime(to, s + len);
  v.gain.setValueAtTime(vol, s); v.gain.exponentialRampToValueAtTime(0.0001, s + len);
  o.connect(v).connect(actx.destination); o.start(s); o.stop(s + len);
}
const blip = (f, type) => tone(Math.min(1400, f), 0, 0.07, 0.05, type);
const chime = (fs) => fs.forEach((f, i) => tone(f, i * 0.08, 0.22, 0.12));
const boom = () => { tone(300, 0, 0.7, 0.3, 'sawtooth', 30); tone(90, 0.05, 0.6, 0.3, 'sine', 28); };
addEventListener('pointerdown', ac, { once: true });

// ---------- start ----------
const look = startLook({ calm, on: mem.get('fx') !== '0' });
const drawFx = () => $('fx').setAttribute('aria-checked', look.on);
$('fxName').textContent = look.label; drawFx();
$('fx').onclick = () => { look.set(!look.on); mem.set('fx', look.on ? '1' : '0'); drawFx(); };
applyTheme();
$('bet').value = Math.max(10, +mem.get('bet') || 100);
drawList(); connect(); requestAnimationFrame(frame);
if (!mem.get('hi')) { mem.set('hi', '1'); $('helpBox').showModal(); }
