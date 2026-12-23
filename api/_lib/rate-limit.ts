// Contador por janela de tempo, guardado no Postgres. A chave é um hash, então
// não guardamos IP nem e-mail.
import { createHmac } from 'node:crypto';
import { query } from './db.js';
import { segredo } from './env.js';
import { HttpError } from './http.js';

const JANELA = 15 * 60_000;

export const hashDe = (v: string) => createHmac('sha256', segredo('RATE_LIMIT_SALT')).update(v).digest('hex').slice(0, 32);

export async function contar(chave: string, max: number) {
  const inicio = Math.floor(Date.now() / JANELA) * JANELA;
  // soma atômica: tentativas simultâneas não passam juntas pelo limite
  const { rows } = await query<{ hits: number }>(
    `INSERT INTO rate_limits (key, window_start, hits) VALUES ($1, $2, 1)
     ON CONFLICT (key, window_start) DO UPDATE SET hits = rate_limits.hits + 1 RETURNING hits`,
    [chave, new Date(inicio)],
  );
  if (rows[0].hits > max) {
    throw new HttpError(429, 'rate_limited', 'Muitas tentativas. Espere 15 minutos e tente de novo.', Math.ceil((inicio + JANELA - Date.now()) / 1000));
  }
}

export const zerar = (chave: string) => query('DELETE FROM rate_limits WHERE key = $1', [chave]);
export const limpar = () => query(`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`);
