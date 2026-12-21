// The chart maths. The server AND the browser run this same file, which is how
// a player can replay a finished round and check nobody changed it.

export const TICK_MS = 250;        // a new price 4 times a second
export const TICKS_PER_CANDLE = 4; // 1 candle = 1 second
export const BET_MS = 8000;        // time to buy in
export const END_MS = 5000;        // time to look at the wreckage

// More people in = longer rounds and a higher top. Same odds: less rug risk per
// second, and a climb that slows down by exactly as much.
const crew = (n) => Math.max(1, Math.min(10, n || 1));
export const riskLeft = (n) => 100 - 5 * (crew(n) - 1);           // percent, 55 with 10 people
export const moonAt = (n) => 100 * crew(n);                       // everyone still in is sold here
export const maxTicks = (n) => Math.floor(48000 / riskLeft(n));   // or here, if it lasts this long
export const EDGE = 0.03;          // chance of an instant rug = the whole house edge

const SIGMA = 0.038;               // normal wobble per tick
const DIP_P = 0.05, DIP = 0.85;    // sudden fake-out dump
const PUMP_P = 0.035, PUMP = 1.18; // sudden god candle

// ---------- SHA-256 (sync, so it can run once per tick) ----------
const K = new Uint32Array(64);
const H0 = new Uint32Array(8);
{
  let n = 2, c = 0;
  const frac = (x) => ((x - Math.floor(x)) * 4294967296) >>> 0;
  while (c < 64) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (prime) { if (c < 8) H0[c] = frac(Math.sqrt(n)); K[c++] = frac(Math.cbrt(n)); }
    n++;
  }
}
const W = new Uint32Array(64);
export function sha256Words(data) { // text or bytes
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const len = bytes.length;
  const buf = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  buf.set(bytes); buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(buf.length - 4, len * 8);
  const h = Uint32Array.from(H0);
  for (let o = 0; o < buf.length; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15], b = W[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      W[i] = W[i - 16] + s0 + W[i - 7] + s1;
    }
    let [a, b, c, d, e, f, g, q] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (q + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      q = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += q;
  }
  return h;
}
export const sha256Hex = (s) =>
  Array.from(sha256Words(s), (w) => w.toString(16).padStart(8, '0')).join('');

// ---------- the chart ----------
// Chance the rug gets pulled on tick i, out of 100,000. Low while it chops
// around at the start, then higher once it is really running.
export function rugChance(i, crowd) {
  if (i <= 1) return EDGE * 100000;
  return (i <= 20 ? 6 : i <= 35 ? i - 14 : 22) * riskLeft(crowd);
}
// Whole numbers only, because the Solana program does this exact same check.
const rugHit = (word, i, crowd) => (2 * word + 1) * 100000 < 2 * rugChance(i, crowd) * 4294967296;

// Turns a seed into a full round.
// Fairness rule: on every tick the average climb exactly pays for the rug risk
// of that tick. So no plan (sell early, hold long, buy the dip in your head...)
// is better than another; on average every plan gets back 97%.
export function buildRound(seed, crowd = 1) {
  const slow = riskLeft(crowd) / 100, sigma = SIGMA * Math.sqrt(slow), dip = DIP_P * slow, pump = PUMP_P * slow;
  const mean = dip * DIP + pump * PUMP + (1 - dip - pump), moon = moonAt(crowd), longest = maxTicks(crowd);
  const prices = [1];
  let p = 1;
  for (let i = 1; ; i++) {
    const w = sha256Words(`${seed}:${i}`);
    const u = (n) => (w[n] + 0.5) / 4294967296;
    const h = rugChance(i, crowd) / 100000;
    if (rugHit(w[0], i, crowd)) return { prices, end: i, kind: 'rug', peak: Math.max(...prices) };
    const z = Math.sqrt(-2 * Math.log(u(1))) * Math.cos(2 * Math.PI * u(2));
    const j = u(3) < dip ? DIP : u(3) > 1 - pump ? PUMP : 1;
    p *= (Math.exp(sigma * z - (sigma * sigma) / 2) * j) / mean;
    if (i > 1) p /= 1 - h;
    prices.push(p);
    if (p >= moon || i >= longest) return { prices, end: i, kind: 'moon', peak: Math.max(...prices) };
  }
}
// The price everyone sees and gets paid at: always rounded DOWN to 2 decimals.
export const show = (p) => Math.floor(p * 100 + 1e-9) / 100;
