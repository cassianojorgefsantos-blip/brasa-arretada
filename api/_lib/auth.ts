// Sessão do dono: token aleatório num cookie que o JavaScript não lê. O banco
// guarda só o hash, e o logout apaga a linha (o token deixa de valer na hora).
import { createHash, randomBytes } from 'node:crypto';
import { query } from './db.js';
import { exigirAmbiente } from './env.js';
import { HttpError, header, type Req, type Res } from './http.js';

const COOKIE = '__Host-brasa';
const HORAS = 8;
const ATRIBUTOS = 'HttpOnly; Secure; SameSite=Strict; Path=/';

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

function lerToken(req: Req): string | undefined {
  for (const parte of (header(req, 'cookie') ?? '').split(';')) {
    const [k, v] = parte.trim().split('=');
    if (k === COOKIE && v) return v;
  }
  return undefined;
}

export async function criarSessao(req: Req, res: Res, adminId: number) {
  await encerrarSessao(req); // um token antigo neste navegador não continua valendo
  await query('DELETE FROM sessions WHERE expires_at < now()');
  const token = randomBytes(32).toString('base64url');
  await query(`INSERT INTO sessions (token_hash, admin_id, expires_at) VALUES ($1, $2, now() + make_interval(hours => $3))`, [hashToken(token), adminId, HORAS]);
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; ${ATRIBUTOS}; Max-Age=${HORAS * 3600}`);
}

async function encerrarSessao(req: Req) {
  const t = lerToken(req);
  if (t) await query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(t)]);
}

export async function sair(req: Req, res: Res) {
  await encerrarSessao(req);
  res.setHeader('Set-Cookie', `${COOKIE}=; ${ATRIBUTOS}; Max-Age=0`);
}

/** Exige sessão válida; senão 401. Toda rota /api/admin passa por aqui. */
export async function exigirDono(req: Req): Promise<{ id: number; email: string }> {
  exigirAmbiente();
  const t = lerToken(req);
  if (t) {
    const { rows } = await query<{ id: number; email: string }>(
      `SELECT a.id, a.email FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hashToken(t)],
    );
    if (rows[0]) return rows[0];
  }
  throw new HttpError(401, 'unauthorized', 'Faça login para continuar.');
}
