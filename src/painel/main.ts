import '@fontsource/anton/400.css';
import '@fontsource-variable/inter-tight';
import './painel.css';
import {
  CATS, DIAS, FOTOS_PADRAO, LIMITES, precoCurto, reais, textoVolta,
  type Campos, type Cat, type Entrada, type Estado, type Horarios, type Item,
} from '../cardapio/comum';
import { CHAVE } from '../cardapio/local';
import { ErroFonte, fonte } from './fonte';
import { h, icone, perguntar, reduzirFoto } from './ui';

const $ = (id: string) => document.getElementById(id)!;
const lista = $('lista'), detalhe = $('detalhe'), abas = $('abas');

let estado: Estado;
let categoria: Cat = 'Burgers';
let busca = '';
let sujo = false;               // há edição não publicada na tela
let rota = '';                  // rota desenhada agora
let banner: { titulo: string; texto: string } | null = null;
let focarTitulo = false;

/* ---------- avisos ---------- */
function anunciar(texto: string, visivel = false) {
  const a = $('anuncio');
  a.textContent = '';
  setTimeout(() => (a.textContent = texto), 30);
  if (!visivel) return;
  const t = $('toast');
  t.textContent = texto;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = window.setTimeout(() => (t.hidden = true), 4000);
}
let toastT = 0;

function redeMudou() {
  const el = $('rede');
  el.hidden = navigator.onLine;
  el.textContent = fonte.modo === 'demo'
    ? 'Sem internet. Na demonstração, tudo continua funcionando neste navegador.'
    : 'Sem internet. Nada será publicado até a conexão voltar.';
}
addEventListener('online', redeMudou);
addEventListener('offline', redeMudou);

/** Trata erro de qualquer ação: sessão vencida volta ao login. */
function falhou(e: unknown, onde?: HTMLElement) {
  if (e instanceof ErroFonte && e.status === 401 && fonte.modo === 'api') { sujo = false; telaLogin('Sua sessão terminou. Entre de novo.'); return; }
  const texto = e instanceof Error ? e.message : 'Algo deu errado. Tente de novo.';
  if (onde) { onde.textContent = texto; onde.hidden = false; onde.scrollIntoView({ block: 'nearest' }); anunciar(texto); }
  else anunciar(texto, true);
}

/* ---------- moldura ---------- */
function montarMoldura() {
  const faixa = $('faixa');
  faixa.hidden = false;
  faixa.replaceChildren(
    h('p', {}, fonte.modo === 'demo' ? 'Demonstração: as mudanças ficam só neste navegador' : 'Painel do dono'),
    fonte.modo === 'demo'
      ? h('button', { type: 'button', onclick: restaurar }, 'Restaurar cardápio')
      : h('button', { type: 'button', onclick: sairDaConta }, 'Sair'),
  );
  abas.hidden = false;
  abas.replaceChildren(...([['cardapio', 'Cardápio'], ['horarios', 'Horários'], ['historico', 'Histórico']] as const).map(([r, t]) =>
    h('a', { href: '#/' + r, 'data-aba': r }, icone(r), t)));
}

async function restaurar() {
  if (!(await perguntar('Restaurar o cardápio?', 'Preços, fotos, horários e histórico voltam ao original neste navegador.', 'Restaurar'))) return;
  fonte.restaurar();
  sujo = false;
  banner = null;
  await recarregar();
  location.hash = '#/cardapio';
  desenhar();
  anunciar('Cardápio restaurado', true);
}

async function sairDaConta() {
  if (sujo && !(await perguntar('Sair sem publicar?', 'O que você mudou nesta tela será perdido.', 'Sair'))) return;
  try { await fonte.sair(); } catch (e) { falhou(e); return; }
  sujo = false;
  telaLogin();
}

/* ---------- login (só no modo real) ---------- */
function telaLogin(aviso = '') {
  document.body.dataset.tela = 'login';
  abas.hidden = true;
  $('faixa').hidden = true;
  lista.hidden = true;
  const erro = h('p', { class: 'erro', role: 'alert', hidden: !aviso }, aviso);
  const campo = (rotulo: string, attrs: Record<string, unknown>) => {
    const input = h('input', { required: true, ...attrs });
    return { input, el: h('label', { class: 'campo' }, rotulo, input) };
  };
  const email = campo('E-mail', { type: 'email', autocomplete: 'username', inputmode: 'email' });
  const senha = campo('Senha', { type: 'password', autocomplete: 'current-password' });
  const codigo = campo('Código do autenticador (6 dígitos)', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, pattern: '\\d{6}' });
  const botao = h('button', { type: 'submit', class: 'pri' }, 'Entrar');
  const form = h('form', { class: 'login', novalidate: true },
    h('h1', {}, 'Painel do dono'), h('p', { class: 'sub' }, 'Brasa Arretada'), erro, email.el, senha.el, codigo.el, botao);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    erro.hidden = true;
    if (!email.input.value || !senha.input.value || !/^\d{6}$/.test(codigo.input.value.trim())) return falhou(new Error('Preencha e-mail, senha e o código de 6 dígitos.'), erro);
    botao.disabled = true;
    botao.textContent = 'Entrando…';
    try {
      await fonte.entrar(email.input.value, senha.input.value, codigo.input.value.trim());
      await abrirPainel();
    } catch (e) {
      erro.textContent = (e as Error).message;
      erro.hidden = false;
      codigo.input.value = '';
      botao.disabled = false;
      botao.textContent = 'Entrar';
    }
  });
  detalhe.replaceChildren(form);
}

/* ---------- lista ---------- */
const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Categorias' });
const itens = h('ul', { class: 'itens' });
const campoBusca = h('input', { type: 'search', placeholder: 'Procurar no cardápio', 'aria-label': 'Procurar no cardápio', maxlength: 40 });
campoBusca.addEventListener('input', () => { busca = campoBusca.value; desenharItens(); });

function montarLista() {
  lista.replaceChildren(
    h('header', { class: 'cab' },
      h('div', {}, h('h1', { tabindex: -1 }, 'Cardápio'), h('p', { class: 'sub' }, 'Brasa Arretada · ', h('a', { href: '/#cardapio', target: '_blank' }, 'Ver o site'))),
      h('a', { class: 'novo', href: '#/novo' }, icone('mais'), 'Novo item')),
    h('div', { class: 'busca' }, icone('busca'), campoBusca),
    chips, itens,
  );
}

const fotoDe = (i: Item) => fonte.urlFoto(i.foto) || FOTOS_PADRAO[i.id] || '';
const visiveis = () => estado.itens.filter((i) => !i.arquivado);

function chave(ligada: boolean, rotulo: string, aoClicar: (b: HTMLButtonElement) => void, extra: Record<string, unknown> = {}) {
  const b = h('button', { type: 'button', class: 'chave', role: 'switch', 'aria-checked': String(ligada), 'aria-label': rotulo, ...extra }, h('i'));
  b.addEventListener('click', () => aoClicar(b));
  return b;
}

function desenharItens() {
  chips.replaceChildren(...CATS.map((c) => h('button', {
    type: 'button', 'aria-pressed': String(!busca && c === categoria),
    onclick: () => { categoria = c; busca = ''; campoBusca.value = ''; desenharItens(); (chips.children[CATS.indexOf(c)] as HTMLElement).focus(); },
  }, `${c} ${visiveis().filter((i) => i.cat === c).length}`)));
  const t = semAcento(busca.trim());
  const achados = visiveis().filter((i) => (t ? semAcento(i.nome).includes(t) : i.cat === categoria));
  const atual = rota.startsWith('item/') ? rota.slice(5) : '';
  itens.replaceChildren(...achados.map((i) => {
    const foto = fotoDe(i);
    const esgotado = !i.aVenda;
    return h('li', { class: (esgotado ? 'it it--off' : 'it') + (i.id === atual ? ' it--atual' : '') },
      h('a', { href: '#/item/' + i.id, 'aria-current': i.id === atual ? 'true' : undefined },
        foto ? h('img', { src: foto, alt: '', width: 62, height: 62, loading: 'lazy' }) : h('span', { class: 'semfoto' }, icone('camera')),
        h('span', { class: 'tx' }, h('b', {}, i.nome), h('span', {}, reais(i.preco)),
          esgotado && i.voltaEm !== null && h('em', {}, textoVolta(i.voltaEm)))),
      h('div', { class: 'sw' },
        chave(i.aVenda, `${i.nome} à venda`, (b) => alternar(i, b), { id: 'sw-' + i.id }),
        h('small', { 'aria-hidden': 'true' }, esgotado ? 'Esgotado' : 'À venda')));
  }));
  if (!achados.length) {
    itens.append(h('li', { class: 'vazio' }, t ? `Nada encontrado para “${busca.trim()}”.` : 'Nenhum item nesta categoria. Toque em “Novo item”.'));
  }
}
const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

async function alternar(i: Item, b: HTMLButtonElement) {
  const ligar = !i.aVenda;
  b.disabled = true;
  b.setAttribute('aria-checked', String(ligar));
  try {
    await fonte.salvar(i.id, i.versao, { aVenda: ligar });
    await new Promise((ok) => setTimeout(ok, 180)); // deixa a chave terminar de correr
    await recarregar();
    editor?.atualizarBase();
    desenharItens();
    anunciar(ligar ? `${i.nome} voltou à venda no site` : `${i.nome} aparece como esgotado no site`, true);
  } catch (e) {
    await recarregar().catch(() => {});
    desenharItens();
    falhou(e);
  }
  document.getElementById('sw-' + i.id)?.focus({ preventScroll: true });
}

/* ---------- edição ---------- */
interface Form { cat: Cat; nome: string; desc: string; preco: string; aVenda: boolean; foto: string }
let editor: { atualizarBase(): void } | null = null;

const lerPreco = (t: string): number | null => {
  const n = t.replace(/R\$|\s/g, '');
  if (!/^\d{1,4}([.,]\d{1,2})?$/.test(n)) return null;
  const c = Math.round(Number(n.replace(',', '.')) * 100);
  return c >= LIMITES.precoMin && c <= LIMITES.precoMax ? c : null;
};
const paraCampo = (c: number) => (c / 100).toFixed(2).replace('.', ',');
const formDe = (i: Item | null): Form => i
  ? { cat: i.cat, nome: i.nome, desc: i.desc, preco: paraCampo(i.preco), aVenda: i.aVenda, foto: i.foto }
  : { cat: categoria, nome: '', desc: '', preco: '20,00', aVenda: true, foto: '' };

/** Só o que o dono realmente mexeu em relação ao item aberto. */
function diferencas(f: Form, base: Form): Campos {
  const d: Campos = {};
  if (f.cat !== base.cat) d.cat = f.cat;
  if (f.nome.trim() !== base.nome) d.nome = f.nome.trim();
  if (f.desc.trim() !== base.desc) d.desc = f.desc.trim();
  if (lerPreco(f.preco) !== lerPreco(base.preco)) d.preco = lerPreco(f.preco) ?? -1;
  if (f.aVenda !== base.aVenda) d.aVenda = f.aVenda;
  if (f.foto !== base.foto) d.foto = f.foto;
  return d;
}

function telaEditor(id: string | null) {
  let item = id ? estado.itens.find((i) => i.id === id && !i.arquivado) ?? null : null;
  if (id && !item) { location.replace('#/cardapio'); return; }
  let base = formDe(item);
  let f: Form = { ...base };

  const erro = h('p', { class: 'erro', role: 'alert', hidden: true });
  const img = h('img', { alt: 'Foto do item' });
  const semFoto = h('span', { class: 'foto__vazia' }, 'Sem foto');
  const arquivo = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'sr', tabindex: -1, 'aria-hidden': 'true' });
  const trocar = h('button', { type: 'button', class: 'trocar', onclick: () => arquivo.click() });
  const nome = h('input', { type: 'text', maxlength: LIMITES.nomeMax, autocomplete: 'off', id: 'f-nome' });
  const preco = h('input', { type: 'text', inputmode: 'decimal', maxlength: 9, autocomplete: 'off', id: 'f-preco' });
  const era = h('p', { class: 'dica' });
  const desc = h('textarea', { rows: 3, maxlength: LIMITES.descMax, id: 'f-desc' });
  const cat = h('select', { id: 'f-cat' }, ...CATS.map((c) => h('option', { value: c }, c)));
  const venda = chave(f.aVenda, 'À venda', () => { f.aVenda = !f.aVenda; mudou(); });

  function pintar() {
    nome.value = f.nome; preco.value = f.preco; desc.value = f.desc; cat.value = f.cat;
    mudou();
  }
  function mudou() {
    const url = f.foto.startsWith('data:') ? f.foto : fonte.urlFoto(f.foto) || (item ? FOTOS_PADRAO[item.id] : '') || '';
    if (url) img.src = url;
    img.hidden = !url;
    semFoto.hidden = !!url;
    trocar.replaceChildren(icone('camera'), url ? 'Trocar foto' : 'Escolher foto');
    venda.setAttribute('aria-checked', String(f.aVenda));
    era.textContent = item ? `Hoje no site: ${reais(item.preco)}` : 'Use os botões ou digite o valor';
    preco.classList.toggle('mudado', !!item && lerPreco(f.preco) !== item.preco);
    sujo = Object.keys(diferencas(f, base)).length > 0;
  }
  nome.addEventListener('input', () => { f.nome = nome.value; mudou(); });
  desc.addEventListener('input', () => { f.desc = desc.value; mudou(); });
  preco.addEventListener('input', () => { f.preco = preco.value; mudou(); });
  preco.addEventListener('blur', () => { const c = lerPreco(preco.value); if (c !== null) { f.preco = preco.value = paraCampo(c); mudou(); } });
  cat.addEventListener('change', () => { f.cat = cat.value as Cat; mudou(); });
  const passo = (d: number) => {
    const c = Math.min(LIMITES.precoMax, Math.max(LIMITES.precoMin, (lerPreco(f.preco) ?? item?.preco ?? 2000) + d));
    f.preco = preco.value = paraCampo(c);
    mudou();
    anunciar(reais(c));
  };
  arquivo.addEventListener('change', async () => {
    const a = arquivo.files?.[0];
    arquivo.value = '';
    if (!a) return;
    erro.hidden = true;
    trocar.disabled = true;
    trocar.replaceChildren('Preparando foto…');
    try { f.foto = await reduzirFoto(a); anunciar('Foto pronta. Toque em Publicar no site.'); }
    catch (e) { falhou(e, erro); }
    trocar.disabled = false;
    mudou();
  });

  function invalido(): string {
    if (f.nome.trim().length < LIMITES.nomeMin) { nome.focus(); return 'Dê um nome ao item (pelo menos 2 letras).'; }
    if (lerPreco(f.preco) === null) { preco.focus(); return `O preço precisa ficar entre ${reais(LIMITES.precoMin)} e ${reais(LIMITES.precoMax)}.`; }
    return '';
  }

  const publicar = h('button', { type: 'submit', class: 'pri' }, 'Publicar no site');
  async function enviar() {
    erro.hidden = true;
    const problema = invalido();
    if (problema) return falhou(new Error(problema), erro);
    const d = diferencas(f, base);
    if (item && !Object.keys(d).length) return anunciar('Nada mudou ainda.', true);
    publicar.disabled = true;
    publicar.textContent = 'Publicando…';
    const titulo = f.nome.trim(), valor = lerPreco(f.preco)!;
    try {
      if (item) await fonte.salvar(item.id, item.versao, d);
      else await fonte.criar({ cat: f.cat, nome: titulo, desc: f.desc.trim(), preco: valor, foto: f.foto, aVenda: f.aVenda });
      sujo = false;
      categoria = f.cat;
      await concluir(!item ? `${titulo} entrou no cardápio` : d.preco !== undefined ? `${titulo} agora custa ${reais(valor)}` : `${titulo} foi atualizado`);
    } catch (e) {
      if (e instanceof ErroFonte && e.status === 409 && item) {
        await recarregar();
        atualizarBase();
        desenharItens();
      }
      falhou(e, erro);
      publicar.disabled = false;
      publicar.textContent = 'Publicar no site';
    }
  }

  // o item mudou por fora (chave da lista, outra aba): mantém só o que o dono digitou aqui
  function atualizarBase() {
    if (!item) return;
    const novo = estado.itens.find((i) => i.id === item!.id && !i.arquivado);
    if (!novo) return;
    const meu: Partial<Form> = {};
    for (const k of Object.keys(diferencas(f, base)) as (keyof Form)[]) (meu as Record<string, unknown>)[k] = f[k];
    item = novo;
    base = formDe(novo);
    f = { ...base, ...meu };
    pintar();
  }
  editor = { atualizarBase };

  function verAntes() {
    const problema = invalido();
    if (problema) return falhou(new Error(problema), erro);
    const url = img.hidden ? '' : img.src;
    // no site, a foto original aparece só nos destaques; no cardápio, só a foto que o dono enviou
    const mostraFoto = f.foto && url;
    const cartao = h('div', { class: 'previa' + (f.aVenda ? '' : ' previa--off') },
      mostraFoto ? h('img', { src: url, alt: '' }) : null,
      h('div', {}, h('b', {}, f.nome.trim()), h('p', {}, f.desc.trim()),
        h('div', { class: 'previa__l' }, h('strong', {}, `R$ ${precoCurto(lerPreco(f.preco)!)}`), h('span', {}, f.aVenda ? '+ Adicionar' : 'Esgotado hoje'))));
    void perguntar('Como vai aparecer no site', cartao, 'Publicar no site', 'Voltar').then((s) => { if (s) void enviar(); });
  }

  async function tirar() {
    if (!(await perguntar(`Tirar ${item!.nome} do cardápio?`, 'Ele some do site. Dá para desfazer no Histórico.', 'Tirar do cardápio'))) return;
    try {
      await fonte.salvar(item!.id, item!.versao, { arquivado: true });
      sujo = false;
      await concluir(`${item!.nome} saiu do cardápio`);
    } catch (e) { falhou(e, erro); }
  }

  const form = h('form', { class: 'edicao', novalidate: true },
    h('header', { class: 'cab cab--volta' },
      h('a', { class: 'voltar', href: '#/cardapio', 'aria-label': 'Voltar ao cardápio' }, icone('voltar')),
      h('h2', { tabindex: -1 }, item ? item.nome : 'Novo item')),
    h('div', { class: 'foto' }, img, semFoto, trocar, arquivo),
    h('div', { class: 'campos' },
      !item && h('label', { class: 'campo' }, 'Categoria', cat),
      h('label', { class: 'campo' }, 'Nome', nome),
      h('div', { class: 'campo' }, h('label', { for: 'f-preco' }, 'Preço'),
        h('div', { class: 'preco' },
          h('button', { type: 'button', 'aria-label': 'Diminuir R$ 1,00', onclick: () => passo(-100) }, '−'),
          h('div', {}, h('small', { 'aria-hidden': 'true' }, 'R$'), preco),
          h('button', { type: 'button', 'aria-label': 'Aumentar R$ 1,00', onclick: () => passo(100) }, '+')),
        era),
      h('label', { class: 'campo' }, 'Descrição', desc),
      h('div', { class: 'linha' }, h('div', {}, h('b', {}, 'À venda'), h('p', {}, 'Desligue quando acabar')), venda),
      item && h('button', { type: 'button', class: 'tirar', onclick: tirar }, 'Tirar do cardápio'),
      erro),
    h('div', { class: 'barra' }, h('button', { type: 'button', class: 'sec', onclick: verAntes }, 'Ver antes'), publicar));
  form.addEventListener('submit', (e) => { e.preventDefault(); void enviar(); });
  detalhe.replaceChildren(form);
  pintar();
}

/** Depois de publicar: histórico com o aviso verde. */
async function concluir(texto: string) {
  // sem isto a tela seguiria com o valor e a versão antigos
  await recarregar().catch(() => {});
  banner = { titulo: 'Publicado no site', texto };
  location.hash = '#/historico';
  anunciar(`Publicado no site. ${texto}`);
}

/* ---------- horários ---------- */
function telaHorarios() {
  let versao = estado.versaoHorarios;
  const original = JSON.stringify(estado.horarios);
  const relogio = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const minutos = (t: string) => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
  const erro = h('p', { class: 'erro', role: 'alert', hidden: true });

  const linhas = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const dia = estado.horarios[d];
    let aberto = !!dia;
    const abre = h('input', { type: 'time', value: relogio(dia?.[0] ?? 18 * 60), 'aria-label': `${DIAS[d]}: abre` });
    const fecha = h('input', { type: 'time', value: relogio(dia?.[1] ?? 23 * 60), 'aria-label': `${DIAS[d]}: fecha` });
    const dica = h('p', { class: 'dica' });
    const campos = h('div', { class: 'dia__h' }, h('label', {}, 'Abre', abre), h('label', {}, 'Fecha', fecha));
    const sw = chave(aberto, `${DIAS[d]}: aberto`, () => { aberto = !aberto; mudou(); });
    const atualizar = () => {
      sw.setAttribute('aria-checked', String(aberto));
      campos.hidden = !aberto;
      dica.hidden = !aberto || !(fecha.value < abre.value);
      dica.textContent = 'Fecha depois da meia-noite, no dia seguinte';
    };
    const mudou = () => { atualizar(); sujo = JSON.stringify(ler()) !== original; };
    abre.addEventListener('input', mudou);
    fecha.addEventListener('input', mudou);
    atualizar();
    return {
      d,
      el: h('li', { class: 'dia' }, h('div', { class: 'dia__t' }, h('b', {}, DIAS[d]), sw), campos, dica),
      valor(): Horarios[number] | 'erro' {
        if (!aberto) return null;
        if (!abre.value || !fecha.value || abre.value === fecha.value) return 'erro';
        const a = minutos(abre.value), z = minutos(fecha.value);
        return [a, z > a ? z : z + 1440];
      },
    };
  });
  function ler(): Horarios {
    const r: Horarios = Array(7).fill(null);
    for (const l of linhas) r[l.d] = l.valor() as Horarios[number];
    return r;
  }

  const publicar = h('button', { type: 'submit', class: 'pri' }, 'Publicar horários');
  const form = h('form', { class: 'horarios', novalidate: true },
    h('header', { class: 'cab' }, h('div', {}, h('h1', { tabindex: -1 }, 'Horários'), h('p', { class: 'sub' }, 'Mudam o “Aberto agora” e a tabela do site'))),
    h('ul', {}, ...linhas.map((l) => l.el)), erro, h('div', { class: 'barra' }, publicar));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    erro.hidden = true;
    const ruim = linhas.find((l) => l.valor() === 'erro');
    if (ruim) return falhou(new Error(`${DIAS[ruim.d]}: preencha abertura e fechamento com horas diferentes.`), erro);
    if (!sujo) return anunciar('Nada mudou ainda.', true);
    publicar.disabled = true;
    try {
      await fonte.salvarHorarios(versao, ler());
      sujo = false;
      await concluir('Os novos horários já estão no site');
    } catch (ex) {
      if (ex instanceof ErroFonte && ex.status === 409) { await recarregar(); versao = estado.versaoHorarios; }
      falhou(ex, erro);
      publicar.disabled = false;
    }
  });
  detalhe.replaceChildren(form);
}

/* ---------- histórico ---------- */
const FUSO = { timeZone: 'America/Recife' } as const;
const diaDe = (ms: number) => new Intl.DateTimeFormat('pt-BR', { ...FUSO, day: '2-digit', month: '2-digit', year: 'numeric' }).format(ms);

async function telaHistorico() {
  const titulo = h('header', { class: 'cab' }, h('div', {}, h('h1', { tabindex: -1 }, 'Histórico'), h('p', { class: 'sub' }, 'Tudo o que mudou no site')));
  const aviso = banner && h('div', { class: 'publicado' }, icone('ok'), h('div', {}, h('b', {}, banner.titulo), h('p', {}, banner.texto),
    h('a', { href: '/#cardapio', target: '_blank' }, 'Ver no site')));
  banner = null;
  const corpo = h('div', {}, h('p', { class: 'vazio' }, 'Carregando histórico…'));
  const erro = h('p', { class: 'erro', role: 'alert', hidden: true });
  detalhe.replaceChildren(h('div', { class: 'historico' }, titulo, aviso, erro, corpo));
  let entradas: Entrada[];
  try { entradas = await fonte.historico(); } catch (e) { corpo.replaceChildren(tentarDeNovo()); falhou(e, erro); return; }
  if (rota !== 'historico') return;
  if (!entradas.length) { corpo.replaceChildren(h('p', { class: 'vazio' }, 'Nada mudou ainda. Quando você publicar, aparece aqui.')); return; }

  const hoje = diaDe(Date.now()), ontem = diaDe(Date.now() - 86_400_000);
  const grupos = new Map<string, Entrada[]>();
  for (const e of entradas) {
    const d = diaDe(e.quando), nome = d === hoje ? 'Hoje' : d === ontem ? 'Ontem' : d;
    grupos.set(nome, [...(grupos.get(nome) ?? []), e]);
  }
  corpo.replaceChildren(...[...grupos].flatMap(([nome, es]) => [
    h('h3', {}, nome),
    h('ul', {}, ...es.map((e) => {
      const botao = e.tipo !== 'desfazer' && !e.desfeito
        ? h('button', { type: 'button', 'aria-label': `Desfazer: ${e.titulo}, ${e.texto}` }, 'Desfazer') : null;
      botao?.addEventListener('click', async () => {
        botao.disabled = true;
        erro.hidden = true;
        try {
          await fonte.desfazer(e.id);
          await recarregar();
          banner = { titulo: 'Desfeito', texto: `${e.titulo} voltou como era antes` };
          anunciar(banner.texto);
          await telaHistorico();
          detalhe.querySelector('h1')?.focus();
        } catch (ex) { botao.disabled = false; falhou(ex, erro); }
      });
      return h('li', { class: 'hi' },
        h('time', { datetime: new Date(e.quando).toISOString() }, new Intl.DateTimeFormat('pt-BR', { ...FUSO, hour: '2-digit', minute: '2-digit' }).format(e.quando)),
        h('div', {}, h('b', {}, e.titulo), h('p', {}, e.texto)),
        botao ?? (e.desfeito ? h('span', { class: 'feito' }, 'Desfeito') : null));
    })),
  ]));
}

/* ---------- rotas ---------- */
const tentarDeNovo = () => h('p', { class: 'vazio' }, 'Não deu para carregar. ', h('button', { type: 'button', class: 'sec', onclick: () => location.reload() }, 'Tentar de novo'));
const rotaDoHash = () => location.hash.replace(/^#\//, '') || 'cardapio';

function desenhar() {
  rota = rotaDoHash();
  editor = null;
  sujo = false;
  const [tela, id] = rota.split('/');
  const conhecida = tela === 'item' || tela === 'novo' || tela === 'horarios' || tela === 'historico' ? tela : 'cardapio';
  document.body.dataset.tela = conhecida;
  lista.hidden = false;
  abas.querySelectorAll('a').forEach((a) => {
    const marcada = a.getAttribute('data-aba') === (conhecida === 'item' || conhecida === 'novo' ? 'cardapio' : conhecida);
    if (marcada) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  desenharItens();
  if (conhecida === 'item') telaEditor(id);
  else if (conhecida === 'novo') telaEditor(null);
  else if (conhecida === 'horarios') telaHorarios();
  else if (conhecida === 'historico') void telaHistorico();
  else detalhe.replaceChildren(h('p', { class: 'vazio vazio--escolha' }, 'Escolha um item ao lado para editar.'));
  if (focarTitulo) {
    const alvo = conhecida === 'cardapio' ? lista : detalhe;
    alvo.querySelector<HTMLElement>('h1, h2')?.focus({ preventScroll: true });
    if (conhecida !== 'cardapio') scrollTo(0, 0);
  }
  focarTitulo = true;
}

addEventListener('hashchange', async () => {
  if (document.body.dataset.tela === 'login' || rotaDoHash() === rota) return;
  if (sujo) {
    const destino = location.hash;
    history.replaceState(null, '', '#/' + rota);
    if (await perguntar('Sair sem publicar?', 'O que você mudou nesta tela será perdido.', 'Sair sem publicar', 'Continuar editando')) {
      sujo = false;
      location.hash = destino;
    }
    return;
  }
  desenhar();
});
addEventListener('beforeunload', (e) => { if (sujo) e.preventDefault(); });

async function recarregar() { estado = await fonte.carregar(); }

// outra aba mudou a demonstração
addEventListener('storage', async (e) => {
  if (fonte.modo !== 'demo' || (e.key !== CHAVE && e.key !== null)) return;
  await recarregar();
  desenharItens();
  if (editor) editor.atualizarBase();
  else if (!sujo) desenhar();
});

async function abrirPainel() {
  await recarregar();
  montarMoldura();
  montarLista();
  focarTitulo = false;
  desenhar();
}

async function iniciar() {
  redeMudou();
  try {
    if (await fonte.logado()) await abrirPainel();
    else telaLogin();
  } catch (e) {
    detalhe.replaceChildren(tentarDeNovo());
    falhou(e);
  }
}
void iniciar();
