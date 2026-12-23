import '@fontsource/anton/400.css';
import '@fontsource-variable/inter-tight';
import './styles.css';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { BUILD, CATS, WA_NUMBER, brl, type Cat } from './data';
import { abertoEm, estadoInicial, precoCurto, reais, tabelaHorarios, type Estado, type Item } from './cardapio/comum';
import { acompanharCardapio } from './cardapio/publico';
import credits from './credits.json';

gsap.registerPlugin(ScrollTrigger);
const $ = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const $$ = <T extends HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll<T>(s));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;

/* ---------- estado do cardápio (painel do dono muda; src/data.ts é o valor inicial) ---------- */
let estado: Estado = estadoInicial();
const INICIAL = new Map(estadoInicial().itens.map((i) => [i.id, i]));
const achar = (id: string | undefined) => estado.itens.find((i) => i.id === id);

/* ---------- rolagem suave ---------- */
let lenis: Lenis | null = null;
if (!reduced) {
  lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis!.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
$$('a[href^="#"]').forEach((a) =>
  a.addEventListener('click', (e) => {
    const id = a.getAttribute('href')!;
    const t = id.length > 1 ? document.querySelector(id) : null;
    if (!t) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(t as HTMLElement, { offset: id === '#cardapio' ? -60 : -20 });
    else t.scrollIntoView({ behavior: 'auto' });
  }),
);

/* ---------- carrinho ---------- */
interface CartLine { id: string; name: string; price: number; qty: number; note?: string }
const KEY = 'brasa-cart-v1';
let cart: CartLine[] = [];
try { cart = (JSON.parse(localStorage.getItem(KEY) || '[]') as CartLine[]).filter((l) => l && typeof l.price === 'number' && l.qty > 0).slice(0, 40); } catch { cart = []; }
const total = () => cart.reduce((s, l) => s + l.price * l.qty, 0);
const count = () => cart.reduce((s, l) => s + l.qty, 0);

const cartEl = $('#cart'), scrim = $('#scrim'), list = $('#cartList'), empty = $('#cartEmpty');
const nameIn = $<HTMLInputElement>('#custName'), addrIn = $<HTMLInputElement>('#custAddr'), addrField = $('#addrField');
let lastFocus: HTMLElement | null = null;

function message(): string {
  const how = ($('input[name="how"]:checked') as HTMLInputElement).value;
  const lines = cart.map((l) => `${l.qty}x ${l.name}${l.note ? ' (' + l.note + ')' : ''} - ${brl(l.price * l.qty)}`);
  let m = `Olá, Brasa Arretada! Quero fazer um pedido:\n\n${lines.join('\n')}\n\nTotal: ${brl(total())}`;
  if (nameIn.value.trim()) m += `\nNome: ${nameIn.value.trim()}`;
  m += `\nReceber: ${how}`;
  if (how === 'Entrega' && addrIn.value.trim()) m += `\nEndereço: ${addrIn.value.trim()}`;
  return m;
}
function sync() {
  localStorage.setItem(KEY, JSON.stringify(cart));
  const n = count();
  $$('[data-cart-count]').forEach((e) => { e.textContent = n ? String(n) : ''; e.dataset.n = String(n); });
  $('#cartTotal').textContent = brl(total());
  empty.hidden = n > 0;
  list.replaceChildren(
    ...cart.map((l, i) => {
      const li = document.createElement('li');
      li.className = 'ci';
      const b = document.createElement('b'); b.textContent = l.name;
      const sum = document.createElement('span'); sum.className = 'ci__sum'; sum.textContent = brl(l.price * l.qty);
      const q = document.createElement('div'); q.className = 'qty';
      const minus = document.createElement('button'); minus.type = 'button'; minus.textContent = '−'; minus.setAttribute('aria-label', `Diminuir ${l.name}`);
      const qn = document.createElement('span'); qn.textContent = String(l.qty);
      const plus = document.createElement('button'); plus.type = 'button'; plus.textContent = '+'; plus.setAttribute('aria-label', `Aumentar ${l.name}`);
      minus.onclick = () => change(i, -1); plus.onclick = () => change(i, 1);
      q.append(minus, qn, plus);
      li.append(b, sum);
      if (l.note) { const s = document.createElement('small'); s.textContent = l.note; li.append(s); }
      li.append(q);
      return li;
    }),
  );
  const link = $<HTMLAnchorElement>('#sendWa');
  link.href = n ? `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(message())}` : `https://wa.me/${WA_NUMBER}`;
  link.setAttribute('aria-disabled', n ? 'false' : 'true');
  $('[data-orderlabel]').textContent = n ? `Pedir no WhatsApp · ${n} ${n > 1 ? 'itens' : 'item'} · ${brl(total())}` : 'Pedir no WhatsApp';
}
function change(i: number, d: number) {
  cart[i].qty += d;
  if (cart[i].qty <= 0) cart.splice(i, 1);
  sync();
}
function add(it: { id: string; name: string; price: number; note?: string }) {
  const f = cart.find((l) => l.id === it.id);
  if (f) f.qty++; else cart.push({ ...it, qty: 1 });
  sync();
  const b = $('.cartbtn');
  b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
}
function openCart() {
  lastFocus = document.activeElement as HTMLElement;
  scrim.hidden = false;
  requestAnimationFrame(() => scrim.classList.add('on'));
  cartEl.classList.add('open');
  cartEl.setAttribute('aria-hidden', 'false');
  lenis?.stop();
  document.body.style.overflow = 'hidden';
  setTimeout(() => $<HTMLElement>('[data-cart-close]').focus(), 50);
}
function closeCart() {
  limparAvisos();
  cartEl.classList.remove('open');
  cartEl.setAttribute('aria-hidden', 'true');
  scrim.classList.remove('on');
  setTimeout(() => (scrim.hidden = true), 300);
  lenis?.start();
  document.body.style.overflow = '';
  lastFocus?.focus();
}
$$('[data-cart-open]').forEach((b) => b.addEventListener('click', openCart));
$('[data-cart-close]').addEventListener('click', closeCart);
scrim.addEventListener('click', closeCart);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && cartEl.classList.contains('open')) closeCart();
  if (e.key === 'Tab' && cartEl.classList.contains('open')) {
    const f = $$<HTMLElement>('button, a[href], input:not([hidden])', cartEl).filter((x) => !x.closest('[hidden]') && x.getAttribute('aria-disabled') !== 'true');
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});
$('#clearCart').addEventListener('click', () => { cart = []; limparAvisos(); sync(); });
[nameIn, addrIn].forEach((i) => i.addEventListener('input', sync));
$$('input[name="how"]').forEach((r) => r.addEventListener('change', () => {
  addrField.hidden = ($('input[name="how"]:checked') as HTMLInputElement).value !== 'Entrega';
  sync();
}));
// "Pedir no WhatsApp": com itens no carrinho abre o resumo; vazio vai direto ao WhatsApp
$$('[data-order]').forEach((a) => a.addEventListener('click', (e) => {
  if (count() > 0) { e.preventDefault(); openCart(); }
}));
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-add]');
  if (!b) return;
  const it = achar(b.dataset.add);
  if (it?.aVenda) add({ id: it.id, name: it.nome, price: it.preco / 100 });
});

/* ---------- cardápio com filtro ---------- */
const tabs = $('#tabs'), menu = $('#menu');
let current: Cat = 'Burgers';
function card(it: Item): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'mi' + (it.foto ? ' mi--foto' : '') + (it.aVenda ? '' : ' mi--esgotado');
  li.innerHTML = `${it.foto ? '<img class="mi__foto" alt="" decoding="async">' : ''}${it.tag ? '<span class="mi__tag"></span>' : ''}<h3></h3><p></p><div class="mi__buy"><span class="mi__price" data-assumed><small>R$</small><span></span></span><button type="button" class="add"></button></div>`;
  if (it.foto) $<HTMLImageElement>('.mi__foto', li).src = it.foto;
  if (it.tag) $('.mi__tag', li).textContent = it.tag;
  $('h3', li).textContent = it.nome;
  $('p', li).textContent = it.desc;
  $('.mi__price span', li).textContent = precoCurto(it.preco);
  const btn = $<HTMLButtonElement>('.add', li);
  if (it.aVenda) {
    btn.dataset.add = it.id;
    btn.textContent = '+ Adicionar';
    btn.setAttribute('aria-label', `Adicionar ${it.nome} ao carrinho, ${reais(it.preco)}`);
  } else {
    btn.disabled = true;
    btn.textContent = it.voltaEm === null ? 'Esgotado' : 'Esgotado hoje';
    btn.setAttribute('aria-label', `${it.nome}: esgotado`);
  }
  return li;
}
function renderMenu(animate: boolean) {
  menu.replaceChildren(...estado.itens.filter((m) => m.cat === current).map(card));
  tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === current)));
  if (animate && !reduced) gsap.from('.mi', { y: 24, opacity: 0, duration: 0.5, stagger: 0.05, ease: 'power3.out', clearProps: 'all' });
}
CATS.forEach((c) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'tab'; b.dataset.cat = c; b.textContent = c;
  b.addEventListener('click', () => { if (current !== c) { current = c; renderMenu(true); ScrollTrigger.refresh(); } });
  tabs.append(b);
});

/* ---------- destaques (os três cartões fixos do HTML) ---------- */
const destaques = $$('.fcard').map((el) => {
  const img = $<HTMLImageElement>('img', el);
  return {
    el, img, btn: $<HTMLButtonElement>('.price', el), id: $('.price', el).dataset.add!,
    h3: $('h3', el).textContent!, p: $('p', el).textContent!,
    src: img.getAttribute('src')!, srcset: img.getAttribute('srcset')!, alt: img.alt,
  };
});
function renderDestaques() {
  for (const d of destaques) {
    const it = achar(d.id), ini = INICIAL.get(d.id)!;
    d.el.hidden = !it;
    if (!it) continue;
    $('h3', d.el).textContent = it.nome === ini.nome ? d.h3 : it.nome;
    $('p', d.el).textContent = it.desc === ini.desc ? d.p : it.desc;
    if (it.foto) { d.img.removeAttribute('srcset'); d.img.src = it.foto; d.img.alt = it.nome; }
    else if (d.img.getAttribute('src') !== d.src) { d.img.setAttribute('srcset', d.srcset); d.img.src = d.src; d.img.alt = d.alt; }
    const rs = document.createElement('small'); rs.textContent = 'R$';
    const acao = document.createElement('span');
    acao.textContent = it.aVenda ? '+ pedir' : it.voltaEm === null ? 'Esgotado' : 'Esgotado hoje';
    d.btn.replaceChildren(rs, precoCurto(it.preco), acao);
    d.btn.disabled = !it.aVenda;
    d.btn.setAttribute('aria-label', it.aVenda ? `Adicionar ${it.nome} ao carrinho, ${reais(it.preco)}` : `${it.nome}: esgotado, ${reais(it.preco)}`);
  }
}

/* ---------- carrinho salvo acompanha o cardápio ---------- */
// os avisos se somam até o carrinho ser fechado ou esvaziado
const avisos = new Set<string>();
function limparAvisos() { avisos.clear(); $('#cartNotice').hidden = true; }
function conciliarCarrinho() {
  const sairam: string[] = [], mudaram: string[] = [];
  cart = cart.filter((l) => {
    if (l.id.startsWith('custom:')) return true;
    const it = achar(l.id);
    if (!it || !it.aVenda) { sairam.push(l.name); return false; }
    if (Math.round(l.price * 100) !== it.preco) mudaram.push(`${it.nome} agora custa ${reais(it.preco)}`);
    l.name = it.nome;
    l.price = it.preco / 100;
    return true;
  });
  sairam.forEach((n) => avisos.add(`${n} saiu do pedido (esgotado).`));
  mudaram.forEach((m) => avisos.add(`${m}.`));
  if (sairam.length || mudaram.length) {
    const el = $('#cartNotice');
    el.textContent = [...avisos].join(' ');
    el.hidden = false;
  }
  sync();
}

/* ---------- monte seu burger ---------- */
const form = $<HTMLFormElement>('#build');
const extras = $('#extras'), sauces = $('#sauces');
BUILD.extras.forEach((x) => {
  extras.insertAdjacentHTML('beforeend', `<label class="chip"><input type="checkbox" name="${x.id}" value="${x.price}" data-name="${x.name}"><span>${x.name} <em data-assumed>+ R$ ${x.price}</em></span></label>`);
});
BUILD.sauces.forEach((s, i) => {
  sauces.insertAdjacentHTML('beforeend', `<label class="chip"><input type="radio" name="sauce" value="${s}" ${i === 0 ? 'checked' : ''}><span>${s}</span></label>`);
});
const stack = $('#stack');
function readBuild() {
  const inputs = $$<HTMLInputElement>('input[type=checkbox]', form).filter((i) => i.checked);
  const meat2 = inputs.find((i) => i.name === 'm2');
  const ex = inputs.filter((i) => i.name !== 'm2');
  const price = BUILD.base + inputs.reduce((s, i) => s + Number(i.value), 0);
  const sauce = ($('input[name=sauce]:checked', form) as HTMLInputElement).value;
  return { meat2: !!meat2, ex, price, sauce };
}
const KINDS: Record<string, string> = { x1: 'cheddar', x2: 'coalho', x3: 'bacon', x4: 'ovo', x5: 'cebola', x6: 'picles', x7: 'salad' };
const SAUCE_COLOR: Record<string, string> = { 'Maionese da casa': '#f4ecd8', 'Barbecue de rapadura': '#5a2410', 'Molho defumado': '#a4521f', 'Maionese de alho': '#efe6c8' };
// ordem de baixo para cima
const ORDER = ['bunb', 'meat', 'meat2', 'cheddar', 'coalho', 'bacon', 'ovo', 'cebola', 'picles', 'salad', 'sauce', 'bunt'];
const live = new Map<string, HTMLElement>();
function drawStack() {
  const { meat2, ex, sauce } = readBuild();
  $('#buildTotal').textContent = brl(readBuild().price);
  const want = new Set<string>(['bunb', 'meat', 'sauce', 'bunt']);
  if (meat2) want.add('meat2');
  ex.forEach((i) => want.add(KINDS[i.name] || 'salad'));
  // sai o que foi desmarcado
  for (const [k, el] of live) {
    if (want.has(k)) continue;
    live.delete(k);
    if (reduced) el.remove();
    else gsap.to(el, { height: 0, marginTop: 0, opacity: 0, y: -50, duration: 0.35, ease: 'power2.in', onComplete: () => el.remove() });
  }
  // entra o que foi marcado: queda curta com mola
  ORDER.forEach((k, idx) => {
    if (!want.has(k)) return;
    let el = live.get(k);
    const isNew = !el;
    if (!el) {
      el = document.createElement('div');
      el.className = `sl sl--${k === 'meat2' ? 'meat' : k}`;
      stack.append(el);
      live.set(k, el);
    }
    el.style.order = String(idx);
    if (k === 'sauce') el.style.setProperty('--sc', SAUCE_COLOR[sauce] || '#f4ecd8');
    if (isNew && built && !reduced) gsap.from(el, { y: -120, opacity: 0, scaleY: 0.4, duration: 0.8, ease: 'elastic.out(1, 0.55)', clearProps: 'transform,opacity' });
  });
}
let built = false;
form.addEventListener('change', drawStack);
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const { meat2, ex, price, sauce } = readBuild();
  const parts = [meat2 ? 'carne extra' : '', ...ex.map((i) => i.dataset.name!.toLowerCase())].filter(Boolean);
  const note = `${parts.length ? 'com ' + parts.join(', ') + '; ' : ''}molho: ${sauce}`;
  add({ id: 'custom:' + note, name: 'Burger montado', price, note });
  openCart();
});
drawStack();
built = true;

/* ---------- aberto agora e tabela de horários (Recife) ---------- */
function openNow() {
  const open = abertoEm(estado.horarios);
  const el = $('#openNow');
  el.className = 'nowopen ' + (open ? 'is-open' : 'is-closed');
  el.textContent = open ? 'Aberto agora' : 'Fechado agora';
}
function renderHoras() {
  $('.hours').replaceChildren(...tabelaHorarios(estado.horarios).map(([dias, horas]) => {
    const div = document.createElement('div');
    const dt = document.createElement('dt'); dt.textContent = dias;
    const dd = document.createElement('dd'); dd.textContent = horas;
    div.append(dt, dd);
    return div;
  }));
}

/* ---------- liga o site ao cardápio ---------- */
let desenhado = false;
acompanharCardapio((novo, confirmado) => {
  estado = novo;
  renderMenu(false);
  renderDestaques();
  renderHoras();
  openNow();
  if (confirmado) conciliarCarrinho();
  if (desenhado) ScrollTrigger.refresh();
  desenhado = true;
});
// a casa abre ou fecha com a página parada
setInterval(openNow, 60_000);

/* ---------- mapa: cartão desenhado, interativo sob demanda ---------- */
$('#mapLoad').addEventListener('click', () => {
  const f = $<HTMLIFrameElement>('#mapFrame');
  f.src = f.dataset.src!;
  f.hidden = false;
  $('#mapCard').hidden = true;
});

/* ---------- créditos ---------- */
const cl = $('#creditsList');
credits.forEach((c) => {
  const li = document.createElement('li');
  const a = document.createElement('a'); a.href = c.page; a.rel = 'noopener'; a.textContent = c.alt;
  li.append(a, document.createTextNode(` — ${c.by}, `));
  const l = document.createElement('a'); l.href = c.licenceUrl; l.rel = 'noopener'; l.textContent = c.licence;
  li.append(l, document.createTextNode(', via Wikimedia Commons (foto ilustrativa; a casa usaria fotos próprias)'));
  cl.append(li);
});

/* ---------- movimento ---------- */
sync();
const stageEl = $('#stage');
const weak = (() => {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const q = new URLSearchParams(location.search).get('gl'); // ?gl=1 força 3D, ?gl=0 força foto
  if (q === '0' || reduced) return true;
  if (q !== '1' && ((nav.deviceMemory ?? 8) <= 2 || (coarse && (nav.hardwareConcurrency ?? 8) <= 2) || nav.connection?.saveData)) return true;
  try { const c = document.createElement('canvas'); return !(c.getContext('webgl2') || c.getContext('webgl')); } catch { return true; }
})();

if (!reduced) {
  // título do hero em letras
  $$('.hero__title .line').forEach((line) => {
    const txt = line.textContent || '';
    line.setAttribute('aria-label', txt);
    line.textContent = '';
    [...txt].forEach((ch) => { const s = document.createElement('span'); s.className = 'ch'; s.textContent = ch; s.setAttribute('aria-hidden', 'true'); line.append(s); });
  });
  const tl = gsap.timeline({ defaults: { ease: 'power4.out' } });
  tl.from('.hero__title .ch', { yPercent: 110, duration: 1, stagger: 0.04 }, 0.1)
    .from('.hero__kick span', { opacity: 0, y: 12, duration: 0.6, stagger: 0.1 }, 0.5)
    .from('.hero__copy > *', { opacity: 0, y: 24, duration: 0.8, stagger: 0.12 }, 0.9)
    .from('.top > *', { opacity: 0, y: -14, duration: 0.6, stagger: 0.08 }, 0.2);

  // revelação na rolagem
  gsap.utils.toArray<HTMLElement>('.sec__head').forEach((h) => {
    gsap.from(h.children, { y: 36, opacity: 0, duration: 0.8, stagger: 0.1, ease: 'power3.out', scrollTrigger: { trigger: h, start: 'top 85%', once: true } });
  });
  gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((el, i) => {
    gsap.from(el, { y: 60, opacity: 0, rotate: i % 2 ? 1.5 : -1.5, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } });
  });
  gsap.from('.mi', { y: 24, opacity: 0, duration: 0.6, stagger: 0.05, ease: 'power3.out', clearProps: 'all', scrollTrigger: { trigger: '#menu', start: 'top 88%', once: true } });
  gsap.from('.build > *', { y: 40, opacity: 0, duration: 0.8, stagger: 0.15, ease: 'power3.out', scrollTrigger: { trigger: '.build', start: 'top 85%', once: true } });
  gsap.from('.facts li', { x: -30, opacity: 0, duration: 0.7, stagger: 0.12, ease: 'power3.out', scrollTrigger: { trigger: '.facts', start: 'top 90%', once: true } });
  gsap.fromTo('.mosaic__a img', { yPercent: 0 }, { yPercent: -12, ease: 'none', scrollTrigger: { trigger: '.mosaic', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.fromTo('.mosaic__b img', { yPercent: -10 }, { yPercent: 2, ease: 'none', scrollTrigger: { trigger: '.mosaic', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.set('.marquee', { willChange: 'transform' });
}

if (weak) {
  document.documentElement.classList.add('no3d');
  $('#layers').remove();
  $('.hero__hint').remove();
} else {
  // Three.js sob demanda: só depois do primeiro desenho da página
  let progress = 0;
  const loadGL = async () => {
    const { createBurger } = await import('./burger3d');
    const api = await createBurger({ container: $('#gl'), labels: $$('#layers li'), coarse });
    stageEl.classList.add('gl-on');
    api.setProgress(progress);
    ScrollTrigger.create({
      trigger: '.hero', start: 'top top', end: '+=140%', pin: '.hero__pin', scrub: 0.6,
      onUpdate: (s) => { progress = s.progress; api.setProgress(progress); },
    });
    ScrollTrigger.refresh();
  };
  const go = () => loadGL().catch(() => { document.documentElement.classList.add('no3d'); });
  if (document.readyState === 'complete') setTimeout(go, 50); else addEventListener('load', () => setTimeout(go, 50), { once: true });
}
