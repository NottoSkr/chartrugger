import { Oops } from './game.js';

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body; // Vercel already parsed it
  let s = '';
  for await (const c of req) { s += c; if (s.length > 4096) throw new Oops('Request too big.'); }
  try { return JSON.parse(s || '{}') || {}; } catch { throw new Oops('Bad request.'); }
}
export const post = (fn) => async (req, res) => {
  const send = (code, obj) => {
    res.statusCode = code;
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(obj));
  };
  if (req.method !== 'POST') return send(405, { error: 'POST only' });
  if (+req.headers['content-length'] > 4096) return send(413, { error: 'Request too big.' });
  try { send(200, await fn(await readBody(req))); }
  catch (e) {
    if (e instanceof Oops) return send(400, { error: e.message });
    console.error(e);
    send(500, { error: 'Server hiccup. Try again.' });
  }
};
