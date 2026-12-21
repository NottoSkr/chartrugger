// Everything needed to talk to the Chart Rugger program. The browser and the
// server both use this file. No Solana library needed, so the page stays small.
import * as ed from './vendor/ed25519.js';
import { sha256Hex } from './engine.js';

export const PROGRAM = 'A4BUV8jPwuzcsUka8AmvbHYky2XfbnMBerXPeDbMrHEG';
export const TABLE = 'DAAxhdrfhzNtCkAuU2fAMKaHt1PT56eo5icXntLPLGcd';
export const ROLLUP = 'https://devnet-us.magicblock.app';
export const VALIDATOR = 'MUS3hc9TCw4cGC12vHNoYcCGzJG1txjgQLZWVoeNHNd';
export const SOLANA = 'https://api.devnet.solana.com';
const IDENTITY = 'HFdCQV2Xp42yyu5umKQBaLh7Jaxsw5a5Xs9dD48HukwF';
const QUEUE = '5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc';
const VRF = 'Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz';
const SLOT_HASHES = 'SysvarS1otHashes111111111111111111111111111';
const SYSTEM = '11111111111111111111111111111111';
const BUDGET = 'ComputeBudget111111111111111111111111111111';
const MAGIC = 'Magic11111111111111111111111111111111111111';
const MAGIC_CONTEXT = 'MagicContext1111111111111111111111111111111';
export const STATUS = ['idle', 'drawing', 'buying', 'live', 'rugged', 'mooned'];

// ---------- bytes ----------
const AB = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function b58(bytes) {
  let n = 0n, s = '';
  for (const b of bytes) n = n * 256n + BigInt(b);
  while (n > 0n) { s = AB[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b) break; s = '1' + s; }
  return s;
}
export function unb58(s, len = 32) {
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(AB.indexOf(c));
  const out = new Uint8Array(len);
  for (let i = len - 1; i >= 0; i--) { out[i] = Number(n & 255n); n >>= 8n; }
  return out;
}
export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const u32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
const u64 = (n) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n), true); return b; };
export const toB64 = (b) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
export const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ---------- instructions ----------
const disc = (name) => unhex(sha256Hex('global:' + name).slice(0, 16));
const s = (key, w = false) => ({ key, signer: true, w }), a = (key, w = false) => ({ key, w });
export const ix = (name, keys, ...data) => ({ program: PROGRAM, keys, data: cat(disc(name), ...data) });
const units = (n) => ({ program: BUDGET, keys: [], data: cat([2], u32(n)) });
const play = (me) => [s(me), a(TABLE, true)];
export const sit = (me) => [ix('sit', play(me))];
export const buy = (me, round, chips) => [ix('buy', play(me), u64(round), u64(chips))];
export const sell = (me, round) => [ix('sell', play(me), u64(round))];
export const double = (me, round, cost) => [ix('double', play(me), u64(round), u32(cost))];
export const start = (op, round) => [ix('start', play(op), u64(round))];
export const tick = (op, round, i, price) => [ix('tick', play(op), u64(round), u32(i), u32(price))];
export const finish = (op, round, end, price, key) => [units(1_400_000), ix('finish', play(op), u64(round), u32(end), u32(price), key)];
export const open = (op, round, fingerprint) => [units(400_000), ix('open',
  [s(op, true), a(TABLE, true), a(QUEUE, true), a(IDENTITY), a(VRF), a(SLOT_HASHES), a(SYSTEM)], u64(round), fingerprint)];
export const save = (op) => [ix('save', [s(op, true), a(TABLE, true), a(MAGIC), a(MAGIC_CONTEXT, true)])];
export const undelegate = (op) => [ix('undelegate', [s(op, true), a(TABLE, true), a(MAGIC), a(MAGIC_CONTEXT, true)])];

// ---------- transactions ----------
export async function wallet(seed) {
  const pub = await ed.getPublicKeyAsync(seed);
  return { seed, pub, key: b58(pub) };
}
const short = (n) => (n < 128 ? [n] : [(n & 127) | 128, n >> 7]);
export async function signedTx(w, ixs, blockhash) {
  const map = new Map([[w.key, { signer: true, w: true }]]);
  const add = (k, signer, wr) => { const o = map.get(k) || { signer: false, w: false }; o.signer ||= !!signer; o.w ||= !!wr; map.set(k, o); };
  for (const i of ixs) { for (const k of i.keys) add(k.key, k.signer, k.w); add(i.program); }
  const rank = (o) => (o.signer ? 0 : 2) + (o.w ? 0 : 1);
  const keys = [...map].sort((x, y) => (x[0] === w.key ? -1 : y[0] === w.key ? 1 : rank(x[1]) - rank(y[1])));
  const at = (k) => keys.findIndex((x) => x[0] === k);
  const count = (f) => keys.filter((x) => f(x[1])).length;
  const msg = cat(
    [count((o) => o.signer), count((o) => o.signer && !o.w), count((o) => !o.signer && !o.w)],
    short(keys.length), ...keys.map((x) => unb58(x[0])), unb58(blockhash), short(ixs.length),
    ...ixs.map((i) => cat([at(i.program)], short(i.keys.length), i.keys.map((k) => at(k.key)), short(i.data.length), i.data)),
  );
  const sig = await ed.signAsync(msg, w.seed);
  return { tx: toB64(cat([1], sig, msg)), sig: b58(sig) };
}

export function rpc(url) {
  let id = 0, hash = null, hashAt = 0;
  const call = async (method, params = [], ms = 6000) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }), signal: AbortSignal.timeout(ms) });
    const d = await r.json();
    if (d.error) throw Object.assign(new Error(d.error.message), { data: d.error.data });
    return d.result;
  };
  const blockhash = async () => {
    if (!hash || Date.now() - hashAt > 12_000) { hash = (await call('getLatestBlockhash', [{ commitment: 'confirmed' }])).value.blockhash; hashAt = Date.now(); }
    return hash;
  };
  const send = async (w, ixs, { preflight = false } = {}) => {
    const { tx, sig } = await signedTx(w, ixs, await blockhash());
    await call('sendTransaction', [tx, { encoding: 'base64', skipPreflight: !preflight, preflightCommitment: 'confirmed' }]);
    return sig;
  };
  // Waits for the result. Throws { code } when the program said no.
  const confirm = async (sig, ms = 6000, every = 40) => {
    const stop = Date.now() + ms;
    for (let wait = every; Date.now() < stop; wait = Math.max(every, Math.min(300, wait * 1.5))) {
      const v = (await call('getSignatureStatuses', [[sig]])).value[0];
      if (v) {
        if (v.err) throw Object.assign(new Error('Transaction failed: ' + JSON.stringify(v.err)), { code: v.err.InstructionError?.[1]?.Custom, err: v.err });
        return v;
      }
      await new Promise((r) => setTimeout(r, wait));
    }
    throw new Error('No answer from the chain in time.');
  };
  const table = async () => {
    const r = await call('getAccountInfo', [TABLE, { encoding: 'base64', commitment: 'processed' }]);
    return r.value ? readTable(fromB64(r.value.data[0])) : null;
  };
  return { call, blockhash, send, confirm, table };
}

// ---------- the table account ----------
export function readTable(d) {
  const v = new DataView(d.buffer, d.byteOffset), n64 = (o) => Number(v.getBigUint64(o, true));
  const seats = [];
  for (let o = 184; o + 80 <= d.length; o += 80) {
    const p = d.subarray(o, o + 32);
    if (p.every((x) => x === 0)) continue;
    seats.push({ player: b58(p), chips: n64(o + 32), held: n64(o + 40) / 1000, seen: v.getUint32(o + 48, true), bet: v.getUint32(o + 52, true), soldRound: v.getUint32(o + 56, true), soldCost: v.getUint32(o + 60, true), soldPay: n64(o + 64), soldPrice: v.getUint32(o + 72, true) / 100, soldTick: v.getUint32(o + 76, true) });
  }
  return {
    operator: b58(d.subarray(8, 40)), fingerprint: hex(d.subarray(40, 72)), vrf: hex(d.subarray(72, 104)), serverKey: hex(d.subarray(104, 136)),
    round: n64(136), openedAt: n64(144), tickAt: n64(152), tick: v.getUint32(160, true), price: v.getUint32(164, true) / 100,
    peak: v.getUint32(168, true) / 100, buys: v.getUint32(172, true), status: STATUS[d[176]], seats,
  };
}
// Program error numbers, in words a player can use.
export const SAY = {
  6000: 'Too late for this round.', 6003: 'You still have chips.', 6004: 'The table is full. Try again in a minute.', 6005: 'Reload the page to get a seat.',
  6006: "You're already in this round.", 6007: "You're not in this round.", 6008: "You don't have that many chips.", 6009: 'The price froze. Try again.',
};
