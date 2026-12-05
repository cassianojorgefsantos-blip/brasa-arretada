// Capturas em 390 / 768 / 1440. Usa o Chrome do sistema (sem GPU, então o 3D roda em modo leve ?lq=1).
import { chromium } from 'playwright';
const base = process.env.URL || 'http://localhost:4173';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const only = process.argv[2];
for (const [w, h, name] of [[390, 844, '390'], [768, 1024, '768'], [1440, 900, '1440']]) {
  if (only && only !== name) continue;
  const mk = async (qs) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 700, isMobile: w < 700 });
    const p = await ctx.newPage(); p.setDefaultTimeout(120000);
    const errs = [];
    p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(base + qs, { waitUntil: 'networkidle' });
    return { ctx, p, errs };
  };
  let { ctx, p, errs } = await mk('?gl=1&lq=1');
  await p.waitForTimeout(6000);
  await p.screenshot({ path: `shots/${name}-hero.png` });
  const steps = 14;
  for (let i = 0; i < steps; i++) { await p.mouse.wheel(0, (h * 0.7) / steps); await p.waitForTimeout(120); }
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `shots/${name}-hero-explodido.png` });
  console.log(name, '3d errors', errs);
  await ctx.close();
  ({ ctx, p, errs } = await mk('?gl=0'));
  await p.waitForTimeout(1500);
  const H = await p.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < H; y += h * 0.6) { await p.evaluate((yy) => window.scrollTo(0, yy), y); await p.waitForTimeout(250); }
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(600);
  await p.screenshot({ path: `shots/${name}-full.png`, fullPage: true });
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(name, 'overflowX', ov, 'errors', errs);
  await p.evaluate(() => document.querySelector('#monte').scrollIntoView());
  await p.waitForTimeout(1500);
  await (await p.$('#stack')).screenshot({ path: `shots/${name}-monte-inicial.png` });
  for (const n of ['m2', 'x1', 'x3', 'x4', 'x7']) { await p.evaluate((nn) => document.querySelector(`input[name=${nn}]`).click(), n); await p.waitForTimeout(250); }
  await p.waitForTimeout(1800);
  await p.screenshot({ path: `shots/${name}-monte.png` });
  await p.evaluate(() => document.querySelector('#cardapio').scrollIntoView());
  await p.waitForTimeout(700);
  const btns = await p.$$('.add');
  await btns[0].click(); await btns[1].click(); await btns[1].click();
  await p.click('[data-cart-open]'); await p.waitForTimeout(900);
  await p.screenshot({ path: `shots/${name}-carrinho.png` });
  console.log(name, decodeURIComponent(await p.getAttribute('#sendWa', 'href')).replace(/\n/g, ' | '));
  await ctx.close();
}
await b.close();
