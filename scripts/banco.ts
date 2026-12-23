// Migrações, dados iniciais e criação do dono, usados pelos scripts e pelo teste.
import { hash } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';
import { base32, cifrar } from '../api/_lib/totp';
import { estadoInicial } from '../src/cardapio/comum';

async function comBanco<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Defina DATABASE_URL');
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const c = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: true } });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}

export const migrar = () => comBanco(async (c) => {
  await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const feitas = new Set((await c.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  const dir = new URL('../db/migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if (feitas.has(f)) continue;
    await c.query('BEGIN');
    await c.query(readFileSync(new URL(f, dir), 'utf8'));
    await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
    await c.query('COMMIT');
    console.log(`aplicada: ${f}`);
  }
  // cardápio e horários iniciais (src/data.ts), só se o banco estiver vazio
  const ini = estadoInicial();
  if (!(await c.query('SELECT 1 FROM items LIMIT 1')).rowCount) {
    for (const i of ini.itens) {
      await c.query('INSERT INTO items (id, category, name, description, price_cents, tag) VALUES ($1, $2, $3, $4, $5, $6)', [i.id, i.cat, i.nome, i.desc, i.preco, i.tag]);
    }
  }
  await c.query('INSERT INTO hours (id, days) VALUES (1, $1) ON CONFLICT DO NOTHING', [JSON.stringify(ini.horarios)]);
});

/** Cria o dono (ou troca senha e autenticador). Devolve o segredo TOTP em base32. */
export async function criarDono(email: string, senha: string): Promise<{ segredo: Buffer; texto: string }> {
  email = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido');
  if (senha.length < 12 || senha.length > 200) throw new Error('A senha precisa ter entre 12 e 200 caracteres');
  const segredo = randomBytes(20);
  await comBanco(async (c) => {
    const { rows } = await c.query<{ id: number }>(
      `INSERT INTO admins (email, password_hash, totp_secret) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, totp_secret = EXCLUDED.totp_secret, totp_last_step = 0
       RETURNING id`,
      [email, await hash(senha), cifrar(segredo)]); // @node-rs/argon2 usa argon2id por padrão
    await c.query('DELETE FROM sessions WHERE admin_id = $1', [rows[0].id]);
  });
  return { segredo, texto: base32(segredo) };
}
