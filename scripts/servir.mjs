// Serve a build com os cabeçalhos do vercel.json (CSP real): node scripts/servir.mjs [pasta] [porta]
// Com API_URL=http://127.0.0.1:3001, repassa /api para lá.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff' };

export function servir(pasta = 'dist', porta = 5340, apiUrl = process.env.API_URL) {
  const dir = path.resolve(pasta);
  const cfg = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (apiUrl && u.startsWith('/api/')) {
      const p = http.request(apiUrl + q.url, { method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); });
      p.on('error', () => r.writeHead(502).end());
      return void q.pipe(p);
    }
    let f = path.join(dir, u), st = 200;
    if (f.startsWith(dir) && fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(dir) || !fs.existsSync(f)) st = 404;
    for (const h of cfg.headers) if (new RegExp('^' + h.source + '$').test(u)) for (const x of h.headers) r.setHeader(x.key, x.value);
    if (st === 404) return void r.writeHead(404).end();
    r.writeHead(st, { 'content-type': tipos[path.extname(f)] ?? 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  });
  return new Promise((ok) => srv.listen(porta, '127.0.0.1', () => ok(srv)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await servir(process.argv[2], Number(process.argv[3] ?? 5340));
  console.log('http://localhost:' + (process.argv[3] ?? 5340));
}
