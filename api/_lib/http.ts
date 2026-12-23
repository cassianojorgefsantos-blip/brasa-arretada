// Proteções comuns a todas as rotas: método, origem, tipo e tamanho do corpo,
// e erros sem detalhes internos.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z, type ZodType } from 'zod';

// O pedaço do formato das funções da Vercel que usamos.
export type Req = IncomingMessage & { body?: unknown; query: Record<string, string | string[] | undefined> };
export type Res = ServerResponse & { status(code: number): Res; json(body: unknown): Res; send(body: unknown): Res };

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public retryAfter?: number) {
    super(message);
  }
}

export function header(req: Req, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

/** Anti-CSRF: escrita só com Origin igual ao próprio site. */
function checkOrigin(req: Req) {
  const negado = new HttpError(403, 'forbidden', 'Origem do pedido não permitida.');
  const origin = header(req, 'origin');
  if (!origin) throw negado;
  let host: string;
  try { host = new URL(origin).host; } catch { throw negado; }
  if (host !== (header(req, 'x-forwarded-host') ?? header(req, 'host'))) throw negado;
}

function checkBody(req: Req, max: number) {
  if (!(header(req, 'content-type') ?? '').toLowerCase().startsWith('application/json')) {
    throw new HttpError(415, 'unsupported_media_type', 'Envie os dados em JSON.');
  }
  const grande = new HttpError(413, 'payload_too_large', 'Pedido grande demais.');
  if (Number(header(req, 'content-length') ?? 0) > max) throw grande;
  let corpo: unknown;
  try { corpo = req.body; } catch { throw new HttpError(400, 'validation', 'JSON inválido.'); }
  if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) {
    throw new HttpError(400, 'validation', 'Corpo do pedido inválido.');
  }
  if (Buffer.byteLength(JSON.stringify(corpo)) > max) throw grande;
}

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const i = r.error.issues[0];
  const campo = String(i?.path[0] ?? '');
  throw new HttpError(400, 'validation', i?.code === 'custom' ? i.message : `Confira o campo ${campo || 'enviado'}.`);
}
export { z };

type Metodo = 'GET' | 'POST' | 'PATCH' | 'PUT';
type Handler = (req: Req, res: Res) => Promise<void>;

export function route(handlers: Partial<Record<Metodo, Handler>>, maxBody = 8 * 1024) {
  return async (req: Req, res: Res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const metodo = (req.method ?? 'GET').toUpperCase() as Metodo;
      const fn = Object.hasOwn(handlers, metodo) ? handlers[metodo] : undefined;
      if (!fn) {
        res.setHeader('Allow', Object.keys(handlers).join(', '));
        throw new HttpError(405, 'method_not_allowed', 'Método não permitido.');
      }
      if (metodo !== 'GET') {
        checkOrigin(req);
        checkBody(req, maxBody);
      }
      await fn(req, res);
    } catch (e) {
      if (e instanceof HttpError) {
        if (e.retryAfter) res.setHeader('Retry-After', String(e.retryAfter));
        res.status(e.status).json({ error: e.code, message: e.message });
        return;
      }
      // Só o nome e a mensagem vão para o log do servidor; nada sai na resposta.
      console.error('[api] erro inesperado:', e instanceof Error ? `${e.name}: ${e.message}` : 'desconhecido');
      res.status(500).json({ error: 'server_error', message: 'Algo deu errado. Tente de novo em instantes.' });
    }
  };
}

export function clientIp(req: Req): string {
  const raw = header(req, 'x-vercel-forwarded-for') ?? header(req, 'x-forwarded-for')?.split(',')[0] ?? req.socket?.remoteAddress ?? '?';
  return raw.trim();
}
