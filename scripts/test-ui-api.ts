/// <reference lib="dom" />
// npm run test:ui-api — modo real no navegador: login com TOTP, publicar e ver no
// site. Sobe Postgres temporário, API e a build com VITE_PAINEL=api; apaga no fim.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { chromium } from 'playwright';
import { codigo, passoDe } from '../api/_lib/totp';
import { servidorApi } from './api-local';
import { criarDono, migrar } from './banco';
// @ts-expect-error módulo .mjs sem tipos
import { servir } from './servir.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'brasa-ui-'));
const fotos = process.env.CAPTURAS ?? 'shots/painel';
mkdirSync(fotos, { recursive: true });
execFileSync('npx', ['vite', 'build', '--outDir', path.join(dir, 'dist'), '--logLevel', 'error'], { env: { ...process.env, VITE_PAINEL: 'api' }, stdio: 'inherit' });

const banco = new EmbeddedPostgres({ databaseDir: path.join(dir, 'pg'), user: 'postgres', password: 'postgres', port: 5492, persistent: false, onLog: () => {} });
const api = servidorApi();
let web: { close(): void } | undefined, b: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let ok = 0, falhas = 0;
const ver = (nome: string, c: boolean, d: unknown = '') => { if (c) ok++; else falhas++; console.log(c ? '  ok    ' : '  FALHOU', nome, c ? '' : d); };
try {
  await banco.initialise();
  await banco.start();
  await banco.createDatabase('brasa');
  process.env.DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5492/brasa';
  process.env.TOTP_KEY = randomBytes(32).toString('hex');
  process.env.RATE_LIMIT_SALT = randomBytes(32).toString('hex');
  await migrar();
  const senha = randomBytes(12).toString('hex');
  const { segredo } = await criarDono('dono@exemplo.test', senha);
  await new Promise<void>((r) => api.listen(0, '127.0.0.1', r));
  web = await servir(path.join(dir, 'dist'), 5340, `http://127.0.0.1:${(api.address() as AddressInfo).port}`);

  b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
  const erros: string[] = [];
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR', reducedMotion: 'reduce' });
    c.setDefaultTimeout(12000);
    // o 401 de "ainda não entrou" aparece no console do Chrome e é esperado
    c.on('console', (m) => m.type() === 'error' && !/status of 401/.test(m.text()) && erros.push(m.text()));
    c.on('weberror', (e) => erros.push(String(e.error())));
    const p = await c.newPage();
    await p.goto('http://localhost:5340/painel/');
    await p.getByRole('button', { name: 'Entrar' }).waitFor();
    await p.screenshot({ path: `${fotos}/${w}-0-login.png` });
    await p.getByLabel('E-mail').fill('dono@exemplo.test');
    await p.getByLabel('Senha').fill('errada-errada');
    await p.getByLabel(/Código/).fill('000000');
    await p.getByRole('button', { name: 'Entrar' }).click();
    await p.locator('.erro', { hasText: 'incorretos' }).waitFor();
    ver(`${w}: senha errada mostra erro`, true);
    await p.getByLabel('Senha').fill(senha);
    // passos diferentes: um código não vale duas vezes
    await p.getByLabel(/Código/).fill(codigo(segredo, passoDe() + (w === 390 ? 0 : 1)));
    await p.getByRole('button', { name: 'Entrar' }).click();
    await p.locator('.it').first().waitFor();
    const cookie = (await c.cookies())[0];
    ver(`${w}: entrou; cookie __Host- HttpOnly Secure Strict`, cookie?.name === '__Host-brasa' && cookie.httpOnly && cookie.secure && cookie.sameSite === 'Strict');
    const preco = w === 390 ? '41,00' : '42,00';
    await p.locator('.it a', { hasText: 'Arretado Duplo' }).click();
    await p.locator('#f-preco').fill(preco);
    await p.locator('input[type=file]').setInputFiles('public/img/photo-f35051528.webp');
    await p.waitForFunction(() => document.querySelector<HTMLImageElement>('.foto img')!.src.startsWith('data:'));
    await p.getByRole('button', { name: 'Publicar no site' }).click();
    await p.locator('.publicado').waitFor();
    const site = await c.newPage();
    await site.goto('http://localhost:5340/?gl=0');
    await site.waitForFunction((v) => document.querySelector('.price[data-add=b2]')!.textContent!.includes(v), preco.slice(0, 2));
    await site.waitForFunction(() => (document.querySelector('.mi__foto') as HTMLImageElement | null)?.naturalWidth! > 0);
    ver(`${w}: site mostra preço e foto vindos da API`, true);
    await p.goto('http://localhost:5340/painel/#/historico');
    await p.getByRole('button', { name: /Desfazer/ }).first().click();
    await p.locator('.publicado', { hasText: 'Desfeito' }).waitFor();
    ver(`${w}: desfazer pelo histórico`, true);
    await p.getByRole('button', { name: 'Sair' }).click();
    await p.getByRole('button', { name: 'Entrar' }).waitFor();
    await p.reload();
    await p.getByRole('button', { name: 'Entrar' }).waitFor();
    ver(`${w}: sair volta ao login`, true);
    await c.close();
  }
  ver('zero erro de console/CSP', !erros.length, erros);
} finally {
  await b?.close();
  web?.close();
  api.close();
  const { getPool } = await import('../api/_lib/db');
  if (process.env.DATABASE_URL) await getPool().end().catch(() => {});
  await banco.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${ok} passaram, ${falhas} falharam`);
process.exitCode = falhas ? 1 : 0;
