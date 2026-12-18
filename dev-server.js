// Runs the app locally: node dev-server.js, then open http://localhost:3000
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const ROUTES = ['auth/login', 'auth/callback', 'auth/logout', 'calendars', 'events'];
const CSP = JSON.parse(await readFile(path.join(root, 'vercel.json'))).headers[0].headers[0].value;

http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  const route = p.startsWith('/api/') && p.slice(5);
  if (route) {
    if (!ROUTES.includes(route)) return res.status(404).end();
    let raw = '';
    for await (const c of req) raw += c;
    if (raw) req.body = JSON.parse(raw);
    return (await import(`./api/${route}.js`)).default(req, res);
  }
  const file = path.join(root, 'public', path.normalize(p === '/' ? '/index.html' : p));
  try {
    const data = await readFile(file);
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Content-Security-Policy', CSP);
    res.end(data);
  } catch { res.status(404).end('Not found'); }
}).listen(process.env.PORT || 3000, () => console.log(`http://localhost:${process.env.PORT || 3000}`));
