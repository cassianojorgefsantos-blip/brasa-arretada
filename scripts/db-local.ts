// npm run db:local — PostgreSQL local (embedded-postgres), dados em .data/pg. Ctrl+C para parar.
import './env';
import { existsSync } from 'node:fs';
import EmbeddedPostgres from 'embedded-postgres';

const port = Number(process.env.LOCAL_PG_PORT ?? 5434);
const dir = '.data/pg';
const novo = !existsSync(dir);
const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: process.env.LOCAL_PG_PASSWORD ?? 'postgres', port, persistent: true });
if (novo) await pg.initialise();
await pg.start();
if (novo) await pg.createDatabase('brasa');
console.log(`PostgreSQL local na porta ${port}, banco "brasa".`);
const parar = async () => { await pg.stop(); process.exit(0); };
process.once('SIGINT', parar);
process.once('SIGTERM', parar);
