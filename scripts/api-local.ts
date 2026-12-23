// Imita as funções da Vercel: api/x.ts -> /api/x, api/foto/[id].ts -> /api/foto/:id.
import { existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const RAIZ = path.resolve(import.meta.dirname, '../api');

function rota(pathname: string): { arquivo: string; params: Record<string, string> } | null {
  if (!pathname.startsWith('/api/')) return null;
  const partes = pathname.slice(5).replace(/\/$/, '').split('/');
  if (partes.some((p) => p.startsWith('_') || p.startsWith('.') || !p)) return null;
  const direto = path.join(RAIZ, ...partes) + '.ts';
  if (direto.startsWith(RAIZ + path.sep) && existsSync(direto)) return { arquivo: direto, params: {} };
  const dinamico = path.join(RAIZ, ...partes.slice(0, -1), '[id].ts');
  if (dinamico.startsWith(RAIZ + path.sep) && existsSync(dinamico)) return { arquivo: dinamico, params: { id: partes.at(-1)! } };
  return null;
}

export function servidorApi() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const r = res as any;
    r.status = (c: number) => ((res.statusCode = c), r);
    r.json = (b: unknown) => (res.setHeader('Content-Type', 'application/json; charset=utf-8'), res.end(JSON.stringify(b)), r);
    r.send = (b: unknown) => (res.end(b), r);
    const alvo = rota(url.pathname);
    if (!alvo) return void r.status(404).json({ error: 'not_found', message: 'Rota não encontrada.' });
    const pedacos: Buffer[] = [];
    let n = 0;
    for await (const p of req) {
      n += (p as Buffer).length;
      if (n > 4_500_000) return void r.status(413).end(); // mesmo teto da Vercel
      pedacos.push(p as Buffer);
    }
    const q = req as any;
    q.query = { ...Object.fromEntries(url.searchParams), ...alvo.params };
    const cru = Buffer.concat(pedacos).toString('utf8');
    q.body = cru;
    if (cru && (req.headers['content-type'] ?? '').startsWith('application/json')) {
      try { q.body = JSON.parse(cru); } catch { return void r.status(400).json({ error: 'validation', message: 'JSON inválido.' }); }
    }
    try {
      await (await import(pathToFileURL(alvo.arquivo).href)).default(q, r);
    } catch {
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    }
  });
}
