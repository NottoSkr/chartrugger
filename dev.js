// Runs the game on your own computer: npm run dev, then open http://localhost:3000
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve('public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json' };
http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  try {
    const api = /^\/api\/([a-z]+)$/.exec(p);
    if (api) return (await import(`./api/${api[1]}.js`)).default(req, res);
    const f = path.join(root, p === '/' ? 'index.html' : path.extname(p) ? p : p + '.html');
    if (!f.startsWith(root)) throw 0;
    const d = await readFile(f);
    res.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream');
    res.end(d);
  } catch { res.statusCode = 404; res.end('Not found'); }
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
