// Shared memory for players, the sells feed and the leaderboard.
// Uses Upstash Redis when its keys are set, otherwise this server's own memory
// (fine for testing; a restart clears the feed and leaderboard).
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const shared = !!(URL_ && TOKEN);

async function redis(...cmds) {
  const r = await fetch(URL_ + '/pipeline', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + TOKEN },
    body: JSON.stringify(cmds),
  });
  if (!r.ok) throw new Error('store ' + r.status);
  return (await r.json()).map((x) => { if (x.error) throw new Error(x.error); return x.result; });
}

const mem = new Map();
const get = (k) => { const v = mem.get(k); if (v && v.exp < Date.now()) { mem.delete(k); return; } return v?.val; };
const put = (k, val, sec) => { mem.set(k, { val, exp: Date.now() + sec * 1000 }); };
setInterval(() => { for (const k of mem.keys()) get(k); }, 60_000).unref();

const DAY = 86400;
const today = () => new Date().toISOString().slice(0, 10);

export async function loadPlayer(pid) {
  if (!shared) return structuredClone(get('p:' + pid)) || null;
  const [v] = await redis(['GET', 'cr:p:' + pid]);
  return v ? JSON.parse(v) : null;
}
export async function savePlayer(pid, p) {
  if (!shared) return put('p:' + pid, structuredClone(p), 30 * DAY);
  await redis(['SET', 'cr:p:' + pid, JSON.stringify(p), 'EX', 30 * DAY]);
}
// True only for the first caller. Stops double buys and double sells.
export async function once(key) {
  if (!shared) { if (get('o:' + key)) return false; put('o:' + key, 1, 3600); return true; }
  const [v] = await redis(['SET', 'cr:o:' + key, '1', 'NX', 'EX', 3600]);
  return v === 'OK';
}
export async function addBuy(round) {
  if (!shared) return put('n:' + round, (get('n:' + round) || 0) + 1, 900);
  await redis(['INCR', 'cr:n:' + round], ['EXPIRE', 'cr:n:' + round, 900]);
}
export async function addSell(round, sell) {
  const day = today();
  if (!shared) {
    put('s:' + round, [...(get('s:' + round) || []), sell], 900);
    const b = get('b:' + day) || {};
    if (!(b[sell.name] >= sell.x)) b[sell.name] = sell.x;
    return put('b:' + day, b, 2 * DAY);
  }
  await redis(
    ['RPUSH', 'cr:s:' + round, JSON.stringify(sell)], ['EXPIRE', 'cr:s:' + round, 900],
    ['ZADD', 'cr:b:' + day, 'GT', sell.x, sell.name], ['EXPIRE', 'cr:b:' + day, 2 * DAY],
  );
}
// Everyone watching asks for this about once a second, so one answer is reused.
const crowdCache = new Map();
export function crowd(round) {
  const c = crowdCache.get(round);
  if (c && Date.now() - c.at < 700) return c.val;
  const val = readCrowd(round).catch(() => ({ buys: 0, sells: [], best: [] }));
  crowdCache.set(round, { at: Date.now(), val });
  if (crowdCache.size > 5) crowdCache.delete(crowdCache.keys().next().value);
  return val;
}
async function readCrowd(round) {
  const day = today();
  if (!shared) {
    return {
      buys: get('n:' + round) || 0,
      sells: (get('s:' + round) || []).slice(-60),
      best: Object.entries(get('b:' + day) || {}).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, x]) => ({ name, x })),
    };
  }
  const [n, s, b] = await redis(
    ['GET', 'cr:n:' + round], ['LRANGE', 'cr:s:' + round, -60, -1],
    ['ZRANGE', 'cr:b:' + day, 0, 9, 'REV', 'WITHSCORES'],
  );
  const best = [];
  for (let i = 0; i < b.length; i += 2) best.push({ name: b[i], x: +b[i + 1] });
  return { buys: +n || 0, sells: s.map((x) => JSON.parse(x)), best };
}
