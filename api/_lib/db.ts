// Conexão com o PostgreSQL.
// Usamos o driver `pg` porque ele fala com qualquer Postgres: o hospedado em
// produção e o local (embedded-postgres) no desenvolvimento.
import pg from 'pg';

const { Pool } = pg;

// Postgres devolve `bigint` (count, sum) como texto para não perder precisão.
// Nossos números cabem tranquilamente em um Number do JavaScript.
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

let pool: pg.Pool | undefined;

export function getPool(): pg.Pool {
  if (pool) return pool;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não configurada');
  const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/.test(url);
  pool = new Pool({
    connectionString: url,
    // Funções serverless abrem várias instâncias; poucas conexões por instância
    // evitam estourar o limite do banco.
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    // Em banco hospedado a conexão é sempre criptografada (TLS). Localmente não precisa.
    ssl: isLocal ? false : { rejectUnauthorized: true },
  });
  // conexão parada que cai (banco reiniciou) não pode derrubar o processo
  pool.on('error', () => {});
  return pool;
}

// Atalho: sempre com parâmetros ($1, $2...) — NUNCA concatenando texto do usuário
// dentro do SQL. É isso que impede SQL injection.
export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<pg.QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export function isPgError(e: unknown, code: string): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === code;
}

/** Várias escritas que valem juntas ou nenhuma. */
export async function transacao<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await getPool().connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
