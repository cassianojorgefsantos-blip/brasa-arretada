// npm run test:api — sobe um Postgres temporário e a API, roda tudo e apaga.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import sharp from 'sharp';
import { codigo, passoDe } from '../api/_lib/totp';
import { proximaAbertura, HORARIOS_PADRAO } from '../src/cardapio/comum';
import { servidorApi } from './api-local';
import { criarDono, migrar } from './banco';

let ok = 0, falhas = 0;
function ver(nome: string, cond: boolean, detalhe?: unknown) {
  if (cond) ok++; else falhas++;
  console.log(`  ${cond ? 'ok    ' : 'FALHOU'}  ${nome}`, cond ? '' : JSON.stringify(detalhe));
}

const PORTA_PG = Number(process.env.TEST_PG_PORT ?? 5491);
const dir = mkdtempSync(path.join(tmpdir(), 'brasa-test-'));
const banco = new EmbeddedPostgres({ databaseDir: path.join(dir, 'pg'), user: 'postgres', password: 'postgres', port: PORTA_PG, persistent: false, onLog: () => {} });
const api = servidorApi();
const sql = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PORTA_PG}/brasa` });

try {
  await banco.initialise();
  await banco.start();
  await banco.createDatabase('brasa');
  process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${PORTA_PG}/brasa`;
  process.env.TOTP_KEY = randomBytes(32).toString('hex');
  process.env.RATE_LIMIT_SALT = randomBytes(32).toString('hex');
  await migrar();
  await migrar(); // rodar de novo não pode duplicar nada
  await sql.connect();
  await new Promise<void>((r) => api.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;

  const senha = randomBytes(12).toString('hex');
  const dono = await criarDono('dono@exemplo.test', senha);
  let cookie = '', ipN = 0;
  type Op = { metodo?: string; corpo?: unknown; cru?: string; h?: Record<string, string>; cookie?: string | null; ip?: string };
  async function req(caminho: string, o: Op = {}) {
    const metodo = o.metodo ?? (o.corpo !== undefined || o.cru !== undefined ? 'POST' : 'GET');
    const c = o.cookie === undefined ? cookie : o.cookie;
    const r = await fetch(base + caminho, {
      method: metodo,
      headers: {
        'x-forwarded-for': o.ip ?? '10.1.0.1',
        ...(metodo !== 'GET' ? { origin: base, 'content-type': 'application/json' } : {}),
        ...(c ? { cookie: c } : {}), ...o.h,
      },
      body: o.cru ?? (o.corpo !== undefined ? JSON.stringify(o.corpo) : undefined),
    });
    const buf = Buffer.from(await r.arrayBuffer());
    let j: any = null;
    try { j = JSON.parse(buf.toString()); } catch { /* binário */ }
    return { s: r.status, j, h: r.headers, buf };
  }
  // cada login de teste usa o passo seguinte do TOTP, porque código não se repete
  const cod = (d = 0) => codigo(dono.segredo, passoDe() + d);
  const login = (extra: object = {}, ip = `10.2.0.${++ipN}`) =>
    req('/api/admin/login', { corpo: { email: 'dono@exemplo.test', senha, codigo: cod(), ...extra }, ip, cookie: null });
  const zerarLimites = () => sql.query('DELETE FROM rate_limits');

  console.log('acesso sem login (todas as rotas admin)');
  const rotas: Array<[string, string, unknown?]> = [
    ['GET', 'me'], ['POST', 'logout', {}], ['GET', 'itens'], ['POST', 'itens', { cat: 'Burgers', nome: 'X-Invasor', desc: '', preco: 1000, foto: '', aVenda: true }],
    ['PATCH', 'itens', { id: 'b1', versao: 1, mudancas: { preco: 100 } }], ['POST', 'foto', { dados: 'A'.repeat(40) }], ['GET', 'horarios'],
    ['PUT', 'horarios', { versao: 1, horarios: HORARIOS_PADRAO }], ['GET', 'historico'], ['POST', 'desfazer', { id: '1' }],
  ];
  for (const [metodo, rota, corpo] of rotas) {
    const r = await req('/api/admin/' + rota, { metodo, corpo, cookie: null });
    const f = await req('/api/admin/' + rota, { metodo, corpo, cookie: '__Host-brasa=' + randomBytes(32).toString('base64url') });
    ver(`${metodo} ${rota}: 401 sem cookie e com cookie inventado`, r.s === 401 && f.s === 401, [r.s, f.s]);
  }
  ver('nada foi gravado sem login', (await sql.query('SELECT (SELECT count(*) FROM history)::int h, (SELECT price_cents FROM items WHERE id=$1) p', ['b1'])).rows[0].p === 2800);

  console.log('login');
  const inex = await login({ email: 'ninguem@exemplo.test' });
  const errada = await login({ senha: 'senha-errada-mesmo' });
  ver('e-mail inexistente e senha errada: mesma resposta 401', inex.s === 401 && errada.s === 401 && JSON.stringify(inex.j) === JSON.stringify(errada.j), [inex.j, errada.j]);
  const tempo = async (extra: object) => { const t: number[] = []; for (let i = 0; i < 5; i++) { await zerarLimites(); const a = performance.now(); await login(extra); t.push(performance.now() - a); } return t.sort((x, y) => x - y)[2]; };
  await login({ email: 'ninguem@exemplo.test' });
  const [t1, t2] = [await tempo({ email: 'ninguem@exemplo.test' }), await tempo({ senha: 'senha-errada-mesmo' })];
  ver(`tempo parecido (mediana ${t1.toFixed(0)} ms x ${t2.toFixed(0)} ms)`, Math.abs(t1 - t2) < Math.max(t1, t2) * 0.4, [t1, t2]);
  await zerarLimites();
  ver('TOTP errado: 401', (await login({ codigo: String((Number(cod()) + 1) % 1e6).padStart(6, '0') })).s === 401);
  ver('TOTP de 10 minutos atrás: 401', (await login({ codigo: cod(-20) })).s === 401);
  ver('origem errada no login: 403', (await req('/api/admin/login', { corpo: { email: 'dono@exemplo.test', senha, codigo: cod() }, h: { origin: 'https://atacante.example' } })).s === 403);
  ver('sem Origin: 403', (await req('/api/admin/login', { corpo: {}, h: { origin: '' } })).s === 403);
  ver('formulário (não JSON): 415', (await req('/api/admin/login', { cru: 'a=1', h: { 'content-type': 'application/x-www-form-urlencoded' } })).s === 415);
  await zerarLimites();
  const usado = cod(-1);
  const l1 = await login({ codigo: usado });
  const set = l1.h.get('set-cookie') ?? '';
  ver('login certo: 200', l1.s === 200, l1.j);
  ver('cookie __Host- HttpOnly Secure SameSite=Strict com expiração', /^__Host-brasa=[\w-]{43}; HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=28800$/.test(set), set.replace(/=[\w-]{43}/, '=…'));
  ver('TOTP reusado: 401', (await login({ codigo: usado })).s === 401);
  cookie = set.split(';')[0];
  ver('me com sessão: 200', (await req('/api/admin/me')).j?.email === 'dono@exemplo.test');
  const g = (await sql.query('SELECT password_hash, totp_secret FROM admins')).rows[0];
  ver('banco: senha argon2id e segredo TOTP cifrado', g.password_hash.startsWith('$argon2id$') && !g.totp_secret.includes(dono.texto) && g.totp_secret.split('.').length === 3);
  ver('banco: só o hash da sessão', (await sql.query('SELECT 1 FROM sessions WHERE token_hash = $1', [cookie.split('=')[1]])).rowCount === 0);

  console.log('origem em rotas de escrita');
  for (const [metodo, rota, corpo] of rotas.filter(([m]) => m !== 'GET')) {
    const r = await req('/api/admin/' + rota, { metodo, corpo, h: { origin: 'https://atacante.example' } });
    ver(`${metodo} ${rota} com outra origem: 403 mesmo logado`, r.s === 403, r.s);
  }

  console.log('validação, injeção, preço');
  const patch = (mudancas: object, versao: number, id = 'b1') => req('/api/admin/itens', { metodo: 'PATCH', corpo: { id, versao, mudancas } });
  for (const preco of [0, 99, -100, 100_001, 28.5, '2800', null]) ver(`preço ${JSON.stringify(preco)}: 400`, (await patch({ preco }, 1)).s === 400);
  ver('campo desconhecido: 400', (await patch({ versao: 99 }, 1)).s === 400);
  ver('foto de fora (URL externa): 400', (await patch({ foto: 'https://atacante.example/x.png' }, 1)).s === 400);
  ver('foto inexistente: 400', (await patch({ foto: '/api/foto/00000000-0000-0000-0000-000000000000' }, 1)).s === 400);
  ver('id com SQL: 400', (await patch({ preco: 100 }, 1, "b1'; DROP TABLE items;--")).s === 400);
  const inj = "'; DROP TABLE items;--";
  const r1 = await patch({ nome: inj, desc: '<img src=x onerror=alert(1)>' }, 1);
  const pub = (await req('/api/cardapio', { cookie: null }));
  const b1 = pub.j.itens.find((i: any) => i.id === 'b1');
  ver('SQL e HTML guardados como texto puro', r1.s === 200 && b1.nome === inj && b1.desc === '<img src=x onerror=alert(1)>' && pub.j.itens.length === 22, b1);
  ver('cardápio público: cache curto e JSON', /s-maxage=15/.test(pub.h.get('cache-control')!) && pub.h.get('content-type')!.startsWith('application/json'));
  ver('rota admin: no-store', (await req('/api/admin/itens')).h.get('cache-control') === 'no-store');
  ver('corpo gigante fora da rota de foto: 413', (await patch({ desc: 'a'.repeat(20_000) }, 2)).s === 413);

  console.log('versão, esgotado, desfazer');
  ver('versão velha: 409', (await patch({ preco: 3000 }, 1)).s === 409);
  const simult = await Promise.all([patch({ preco: 3000 }, 2), patch({ preco: 3100 }, 2)]);
  ver('duas edições ao mesmo tempo: uma 200, outra 409', simult.map((r) => r.s).sort().join() === '200,409', simult.map((r) => r.s));
  const antes = Date.now();
  const esg = await patch({ aVenda: false }, 1, 'b3');
  ver('esgotar define a volta na próxima abertura', esg.j?.aVenda === false && esg.j.voltaEm === proximaAbertura(HORARIOS_PADRAO, antes), esg.j);
  await sql.query("UPDATE items SET sold_out_until = now() - interval '1 minute' WHERE id = 'b3'");
  ver('prazo vencido: volta à venda sozinho', (await req('/api/cardapio')).j.itens.find((i: any) => i.id === 'b3').aVenda === true);
  await patch({ preco: 4000 }, 1, 'b2');
  await patch({ preco: 4100 }, 2, 'b2');
  let hist = (await req('/api/admin/historico')).j;
  const desf = (id: string) => req('/api/admin/desfazer', { corpo: { id } });
  const de38 = hist.find((e: any) => e.texto === 'Preço: de R$ 38,00 para R$ 40,00');
  ver('desfazer mudança antiga com outra por cima: 409', (await desf(de38.id)).s === 409);
  ver('desfazer a mais nova: 200', (await desf(hist[0].id)).s === 200);
  ver('desfazer a mesma de novo: 409', (await desf(hist[0].id)).s === 409);
  ver('agora a antiga desfaz', (await desf(de38.id)).s === 200);
  ver('preço voltou a R$ 38,00', (await req('/api/cardapio')).j.itens.find((i: any) => i.id === 'b2').preco === 3800);
  hist = (await req('/api/admin/historico')).j;
  ver('desfazer fica registrado e não é desfazível', hist[0].tipo === 'desfazer' && (await desf(hist[0].id)).s === 404);
  ver('desfazer com id malicioso: 400', (await desf('1 OR 1=1')).s === 400);

  console.log('novo item, arquivar, horários');
  const novo = await req('/api/admin/itens', { corpo: { cat: 'Bebidas', nome: 'Caldo de Cana', desc: 'Gelado.', preco: 800, foto: '', aVenda: true } });
  ver('criar item: 201', novo.s === 201, novo.j);
  await patch({ arquivado: true }, 1, novo.j.id);
  ver('arquivado some do público', !(await req('/api/cardapio')).j.itens.some((i: any) => i.id === novo.j.id));
  ver('desfazer arquivamento: volta', (await desf((await req('/api/admin/historico')).j[0].id)).s === 200 && (await req('/api/cardapio')).j.itens.some((i: any) => i.id === novo.j.id));
  const hs = [...HORARIOS_PADRAO]; hs[1] = [17 * 60, 22 * 60];
  const put = (versao: number, horarios: unknown) => req('/api/admin/horarios', { metodo: 'PUT', corpo: { versao, horarios } });
  ver('horários inválidos: 400', (await put(1, hs.map(() => [600, 500]))).s === 400 && (await put(1, [null])).s === 400);
  ver('salvar horários: 200', (await put(1, hs)).s === 200);
  ver('horários com versão velha: 409', (await put(1, hs)).s === 409);
  const dh = await desf((await req('/api/admin/historico')).j[0].id);
  const volta = (await req('/api/admin/horarios')).j;
  ver('desfazer horários', dh.s === 200 && volta.horarios[1] === null, [dh.s, dh.j, volta.horarios]);

  console.log('foto');
  const foto = (dados: Buffer | string) => req('/api/admin/foto', { corpo: { dados: typeof dados === 'string' ? dados : dados.toString('base64') } });
  ver('HTML fingindo ser foto: 400', (await foto(Buffer.from('<html><script>alert(1)</script></html>'))).s === 400);
  ver('SVG: 400', (await foto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'))).s === 400);
  ver('cabeçalho de JPEG com lixo: 400', (await foto(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), randomBytes(200)]))).s === 400);
  ver('pixels demais (bomba): 400', (await foto(await sharp({ create: { width: 6000, height: 5000, channels: 3, background: '#000' } }).png().toBuffer())).s === 400);
  ver('arquivo acima do limite: 4xx', [400, 413].includes((await foto('A'.repeat(4_250_000))).s));
  const jpg = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#c30' } }).withExif({ IFD0: { Copyright: 'segredo-exif' } }).jpeg().toBuffer();
  const env = await foto(jpg);
  ver('foto válida: 201', env.s === 201, env.j);
  const img = await req(env.j.foto, { cookie: null });
  const meta = await sharp(img.buf).metadata();
  ver('servida como webp, nosniff, recodificada e sem EXIF', img.h.get('content-type') === 'image/webp' && img.h.get('x-content-type-options') === 'nosniff'
    && meta.format === 'webp' && meta.width === 960 && !meta.exif && !img.buf.includes('segredo-exif'), meta);
  ver('foto com id inválido: 404', (await req('/api/foto/..%2F..%2Fetc', { cookie: null })).s === 404);

  console.log('logout');
  const velho = cookie;
  const out = await req('/api/admin/logout', { corpo: {} });
  ver('logout: 200 e cookie apagado', out.s === 200 && out.h.get('set-cookie')!.includes('Max-Age=0'));
  ver('cookie antigo não vale mais', (await req('/api/admin/me', { cookie: velho })).s === 401);

  console.log('bloqueio por tentativas');
  await zerarLimites();
  const conta: number[] = [];
  for (let i = 0; i < 7; i++) conta.push((await login({ senha: 'x' })).s); // IP diferente a cada vez
  ver('conta: 5 erros e depois 429, mesmo trocando de IP', conta.join() === '401,401,401,401,401,429,429', conta);
  ver('senha certa também espera', (await login({ codigo: cod(1) })).s === 429);
  const fant: number[] = [];
  for (let i = 0; i < 6; i++) fant.push((await login({ email: 'fantasma@exemplo.test' })).s);
  ver('e-mail inexistente bloqueia igual', fant.join() === '401,401,401,401,401,429', fant);
  const porIp: number[] = [];
  for (let i = 0; i < 12; i++) porIp.push((await login({ email: `p${i}@exemplo.test` }, '10.9.9.9')).s);
  ver('IP: 10 tentativas e depois 429', porIp.slice(0, 10).every((s) => s === 401) && porIp[10] === 429 && porIp[11] === 429, porIp);
  ver('trilha de auditoria registra falhas e logins', (await sql.query("SELECT count(*) FILTER (WHERE event='login')::int l, count(*) FILTER (WHERE event='falha')::int f FROM auth_log")).rows[0].l === 1);

  console.log('falha fechada e erros');
  await zerarLimites();
  const chave = process.env.TOTP_KEY;
  delete process.env.TOTP_KEY;
  const orig = console.error; console.error = () => {};
  const sem = await login();
  console.error = orig;
  process.env.TOTP_KEY = chave;
  ver('sem TOTP_KEY: 500 genérico, sem sessão', sem.s === 500 && !sem.h.get('set-cookie') && !/TOTP|env|stack/i.test(JSON.stringify(sem.j)), sem.j);
  ver('JSON quebrado: 400', (await req('/api/admin/login', { cru: '{' })).s === 400);
  ver('método errado: 405', (await req('/api/admin/login')).s === 405);
  ver('_lib não é rota', (await req('/api/_lib/auth')).s === 404);
} finally {
  await sql.end().catch(() => {});
  api.close();
  const { getPool } = await import('../api/_lib/db');
  if (process.env.DATABASE_URL) await getPool().end().catch(() => {});
  await banco.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${ok} passaram, ${falhas} falharam`);
process.exitCode = falhas ? 1 : 0;
