// npm run test:ui — fluxo do modo demonstração no Chrome do sistema, em 390 e 1440,
// servindo dist/ com os cabeçalhos do vercel.json. Rode `npm run build` antes.
// CAPTURAS=pasta guarda as imagens.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { servir } from './servir.mjs';

const porta = 5340, base = `http://localhost:${porta}`;
const fotos = process.env.CAPTURAS ?? 'shots/painel';
mkdirSync(fotos, { recursive: true });
const srv = await servir('dist', porta);
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
let ok = 0, falhas = 0;
const ver = (nome, cond, det = '') => { cond ? ok++ : falhas++; if (!cond || process.env.VERBOSO) console.log(cond ? '  ok    ' : '  FALHOU', nome, cond ? '' : det); };
const erros = [], apis = [];

async function contexto(w, h, parado = true) {
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 700, isMobile: w < 700, locale: 'pt-BR', timezoneId: 'America/Recife', reducedMotion: parado && process.env.CAPTURAS ? 'reduce' : 'no-preference' });
  c.on('console', (m) => (m.type() === 'error' || /Content Security Policy/i.test(m.text())) && erros.push(`${w}: ${m.text()}`));
  c.on('weberror', (e) => erros.push(`${w}: ${e.error()}`));
  c.on('request', (r) => r.url().includes('/api/') && apis.push(r.url()));
  c.setDefaultTimeout(12000);
  return c;
}
const semRolagem = (p) => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const texto = (p, s) => p.locator(s).first().innerText();
const cartao = (p, nome) => p.locator('.mi', { has: p.locator('h3', { hasText: nome }) });
async function irCardapio(p) {
  await p.evaluate(() => document.querySelector('#cardapio').scrollIntoView({ behavior: 'instant' }));
  await p.waitForTimeout(900);
}

try {
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    console.log(`— ${w}px`);
    const c = await contexto(w, h);
    const site = await c.newPage(), painel = await c.newPage();
    await site.goto(base + '/?gl=0');
    // item no carrinho antes de o dono mexer
    await irCardapio(site);
    await cartao(site, 'Fornalha Bacon').locator('.add').click();
    await cartao(site, 'Arretado Duplo').locator('.add').click();

    const r = await painel.goto(base + '/painel/');
    ver('painel com noindex e no-store', r.headers()['x-robots-tag']?.includes('noindex') && r.headers()['cache-control'] === 'no-store');
    await painel.locator('.it').first().waitFor();
    ver('abre sem login, com a faixa de demonstração', (await texto(painel, '.faixa p')).includes('só neste navegador'));
    await painel.screenshot({ path: `${fotos}/${w}-1-lista.png` });

    // preço
    await painel.locator('.it a', { hasText: 'Arretado Duplo' }).click();
    for (let i = 0; i < 2; i++) await painel.getByRole('button', { name: 'Aumentar R$ 1,00' }).click();
    ver('+ sobe de 1 em 1 real', (await painel.locator('#f-preco').inputValue()) === '40,00');
    await painel.screenshot({ path: `${fotos}/${w}-2-edicao.png` });
    await painel.getByRole('button', { name: 'Ver antes' }).click();
    ver('"Ver antes" mostra o preço novo', (await texto(painel, '.previa strong')) === 'R$ 40');
    await painel.screenshot({ path: `${fotos}/${w}-2b-ver-antes.png` });
    await painel.getByRole('button', { name: 'Voltar', exact: true }).click();
    // aviso ao sair sem publicar
    await painel.evaluate(() => (location.hash = '#/horarios'));
    await painel.getByRole('button', { name: 'Continuar editando' }).click();
    ver('sair sem publicar pergunta antes', (await painel.locator('#f-preco').inputValue()) === '40,00' && painel.url().includes('#/item/b2'));
    await painel.getByRole('button', { name: 'Publicar no site' }).click();
    await painel.locator('.publicado').waitFor();
    ver('aviso de publicado', (await texto(painel, '.publicado')).includes('Arretado Duplo agora custa R$ 40,00'));
    await site.bringToFront();
    await site.waitForTimeout(300);
    ver('outra aba do site atualiza o preço', (await cartao(site, 'Arretado Duplo').locator('.mi__price span').innerText()) === '40');
    ver('destaque atualiza o preço', (await site.locator('.price[data-add=b2]').innerText()).includes('40'));

    // preço digitado inválido
    await painel.bringToFront();
    await painel.goto(base + '/painel/#/item/b1');
    await painel.locator('#f-preco').fill('0');
    await painel.getByRole('button', { name: 'Publicar no site' }).click();
    ver('preço inválido é recusado', (await texto(painel, '.erro')).includes('entre R$ 1,00'));
    await painel.locator('#f-preco').fill('28,00');

    // reabrir o item logo depois de publicar não pode dar conflito nem mostrar valor velho
    await painel.goto(base + '/painel/#/item/b2');
    ver('reabre com o valor publicado', (await painel.locator('#f-preco').inputValue()) === '40,00');

    // esgotar
    await painel.goto(base + '/painel/#/cardapio');
    const sw = painel.getByRole('switch', { name: 'Fornalha Bacon à venda' });
    await sw.click();
    await painel.locator('.it--off').waitFor();
    ver('lista mostra quando volta', /Volta .+, \d\dh/.test(await texto(painel, '.it--off em')));
    await painel.screenshot({ path: `${fotos}/${w}-1b-lista-esgotado.png` });
    await site.bringToFront();
    await site.waitForTimeout(300);
    const botao = cartao(site, 'Fornalha Bacon').locator('.add');
    ver('site: "Esgotado hoje" sem poder adicionar', (await botao.innerText()) === 'Esgotado hoje' && (await botao.isDisabled()));
    ver('carrinho tirou o esgotado, avisou e atualizou o preço', await site.evaluate(() => {
      const t = document.querySelector('#cartList').textContent, a = document.querySelector('#cartNotice').textContent;
      return !t.includes('Fornalha') && t.includes('R$ 40,00') && a.includes('Fornalha Bacon') && a.includes('R$ 40,00');
    }));
    ver('WhatsApp usa o valor atual', await site.evaluate(() => {
      const m = decodeURIComponent(document.querySelector('#sendWa').href);
      return m.includes('Arretado Duplo - R$ 40,00') && !m.includes('Fornalha');
    }));
    await site.locator('[data-cart-open]').click();
    await site.waitForTimeout(600);
    await site.screenshot({ path: `${fotos}/${w}-5b-carrinho.png` });
    await site.locator('[data-cart-close]').click();

    await irCardapio(site);
    await cartao(site, 'Fornalha Bacon').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await site.waitForTimeout(800);
    await site.screenshot({ path: `${fotos}/${w}-5c-site-esgotado.png` });

    // foto
    await painel.bringToFront();
    await painel.goto(base + '/painel/#/item/b2');
    await painel.locator('input[type=file]').setInputFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('não é imagem') });
    await painel.locator('.erro', { hasText: 'foto' }).waitFor();
    ver('arquivo que não é foto: erro amigável', (await texto(painel, '.erro')).includes('Não consegui abrir'));
    await painel.locator('input[type=file]').setInputFiles('public/img/photo-f35051528.webp');
    await painel.waitForFunction(() => document.querySelector('.foto img').src.startsWith('data:'));
    await painel.getByRole('button', { name: 'Publicar no site' }).click();
    await painel.locator('.publicado').waitFor();
    ver('foto guardada dentro do limite', await painel.evaluate(() => Object.values(JSON.parse(localStorage.getItem('brasa-painel-v1')).fotos).every((f) => f.length <= 220000)));
    await site.bringToFront();
    await site.waitForTimeout(300);
    ver('site mostra a foto nova no cardápio e no destaque', await site.evaluate(() =>
      document.querySelector('.mi__foto')?.src.startsWith('data:') && document.querySelector('.fcard--b img').src.startsWith('data:')));

    // novo item com HTML no texto
    await painel.bringToFront();
    await painel.goto(base + '/painel/#/novo');
    const mau = '<img src=x onerror=alert(1)>';
    await painel.locator('#f-nome').fill(mau);
    await painel.locator('#f-desc').fill(mau);
    await painel.locator('#f-preco').fill('31,50');
    await painel.getByRole('button', { name: 'Publicar no site' }).click();
    await painel.locator('.publicado').waitFor();
    await painel.goto(base + '/painel/#/cardapio');
    ver('painel mostra o HTML como texto', (await painel.locator('.tx b', { hasText: mau }).count()) === 1 && (await painel.locator('img[src=x]').count()) === 0);
    await site.bringToFront();
    await site.waitForTimeout(300);
    ver('site mostra o HTML como texto', (await cartao(site, mau).count()) === 1 && (await site.locator('img[src=x]').count()) === 0
      && (await cartao(site, mau).locator('.mi__price span').innerText()) === '31,50');
    await irCardapio(site);
    ver('sem rolagem lateral no site com item novo', await semRolagem(site));
    await site.screenshot({ path: `${fotos}/${w}-5-site.png` });

    // tirar do cardápio e desfazer
    await painel.bringToFront();
    await painel.goto(base + '/painel/#/item/b7');
    await painel.getByRole('button', { name: 'Tirar do cardápio' }).click();
    await painel.locator('.dlg').getByRole('button', { name: 'Tirar do cardápio' }).click();
    await painel.locator('.publicado').waitFor();
    await painel.screenshot({ path: `${fotos}/${w}-3-historico.png` });
    await painel.getByRole('button', { name: /Desfazer: Veggie Brasa/ }).click();
    await painel.locator('.publicado', { hasText: 'Desfeito' }).waitFor();
    await painel.goto(base + '/painel/#/cardapio');
    ver('desfazer traz o item de volta', (await painel.locator('.it', { hasText: 'Veggie Brasa' }).count()) === 1);

    // horários
    await painel.goto(base + '/painel/#/horarios');
    await painel.getByRole('switch', { name: 'Segunda: aberto' }).click();
    await painel.screenshot({ path: `${fotos}/${w}-4-horarios.png`, fullPage: w < 900 });
    await painel.getByRole('button', { name: 'Publicar horários' }).click();
    await painel.locator('.publicado').waitFor();
    await site.bringToFront();
    await site.waitForTimeout(300);
    const tabela = (await texto(site, '.hours')).replace(/\s+/g, ' ');
    ver('tabela do site acompanha (segunda abre, junta com a semana)', tabela.includes('Segunda a quinta 18h às 23h') && !tabela.includes('Fechado'), tabela);

    // recarregar mantém; restaurar volta ao original
    await site.reload();
    ver('mudanças continuam ao recarregar', (await site.locator('.price[data-add=b2]').innerText()).includes('40'));
    await painel.bringToFront();
    await painel.goto(base + '/painel/#/cardapio');
    await painel.getByRole('button', { name: 'Restaurar cardápio' }).click();
    await painel.getByRole('button', { name: 'Restaurar', exact: true }).click();
    await painel.waitForFunction(() => !localStorage.getItem('brasa-painel-v1'));
    await site.bringToFront();
    await site.waitForTimeout(300);
    ver('restaurar volta ao original no site', (await site.locator('.price[data-add=b2]').innerText()).includes('38')
      && (await site.locator('.mi__foto').count()) === 0 && (await texto(site, '.hours')).includes('Fechado')
      && (await site.locator('.fcard--b img').getAttribute('srcset')) !== null);

    // dados estragados no armazenamento não quebram
    await painel.evaluate(() => localStorage.setItem('brasa-painel-v1', '{"itens":[{"id":"b1","preco":"x"},null],"horarios":[1],"fotos":{"a":"javascript:1"},"historico":[{}]}'));
    await painel.reload();
    ver('armazenamento estragado cai no original', (await painel.locator('.it').count()) === 7);

    // cota cheia
    await painel.evaluate(() => { localStorage.removeItem('brasa-painel-v1'); Storage.prototype.setItem = () => { throw new DOMException('cheio', 'QuotaExceededError'); }; });
    await painel.getByRole('switch', { name: 'Brasa Clássico à venda' }).click();
    ver('sem espaço: erro amigável', (await painel.locator('#toast').innerText()).includes('sem espaço'));
    await c.close();
  }

  console.log('— larguras, alvos de toque, teclado');
  for (const w of [320, 390, 768, 1440]) {
    const c = await contexto(w, 800);
    const p = await c.newPage();
    for (const rota of ['cardapio', 'item/b2', 'novo', 'horarios', 'historico']) {
      await p.goto(`${base}/painel/#/${rota}`);
      await p.reload();
      await p.locator(rota === 'historico' ? '.historico' : '.it').first().waitFor({ state: 'attached' });
      ver(`${w} painel ${rota} sem rolagem lateral`, await semRolagem(p));
      const pequenos = await p.evaluate(() => [...document.querySelectorAll('button, a[href], input:not([type=file]), select, textarea')]
        .filter((e) => e.offsetParent && !e.closest('.sub, .campo .preco, .busca'))
        .map((e) => [e.outerHTML.slice(0, 60), e.getBoundingClientRect()]).filter(([, r]) => r.width < 43.9 || r.height < 43.9).map(([h, r]) => `${h} ${r.width}x${r.height}`));
      ver(`${w} painel ${rota} alvos >= 44`, !pequenos.length, pequenos);
    }
    await p.goto(base + '/?gl=0');
    ver(`${w} site sem rolagem lateral`, await semRolagem(p));
    if (w === 390) {
      await p.goto(base + '/painel/');
      await p.locator('.it').first().waitFor();
      await p.getByRole('switch', { name: 'Brasa Clássico à venda' }).focus();
      await p.keyboard.press('Space');
      await p.locator('.it--off').waitFor();
      ver('chave funciona pelo teclado e o foco fica nela', await p.evaluate(() => document.activeElement?.id === 'sw-b1'));
      await c.setOffline(true);
      await p.locator('#rede').waitFor();
      ver('aviso de sem internet', true);
    }
    await c.close();
  }

  console.log('— 3D');
  {
    const c = await contexto(1440, 900, false);
    const p = await c.newPage();
    await p.goto(base + '/?gl=1&lq=1');
    await p.locator('#stage.gl-on canvas').waitFor({ timeout: 40000 });
    ver('burger 3D carrega', true);
    await c.close();
  }
  ver('nenhuma chamada à API na demonstração', !apis.length, apis);
  ver('zero erro de console/CSP', !erros.length, erros);
} finally {
  await b.close();
  srv.close();
}
console.log(`\n${ok} passaram, ${falhas} falharam`);
process.exitCode = falhas ? 1 : 0;
