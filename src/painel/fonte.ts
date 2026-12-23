// De onde o painel lê e onde ele grava. Mesma interface para os dois modos:
// demonstração (localStorage, sem rede) e real (API, ligada por VITE_PAINEL=api).
import {
  LIMITES, calcularMudanca, descrever, podeDesfazer, proximaAbertura,
  type Campos, type Cat, type Entrada, type Estado, type Horarios, type Item, type Mudanca,
} from '../cardapio/comum';
import { CHAVE, gravar, ler, urlFotoLocal, type Guardado } from '../cardapio/local';

export interface NovoItem { cat: Cat; nome: string; desc: string; preco: number; foto: string; aVenda: boolean }

/** `foto` pode chegar como data URL (foto recém-escolhida); a fonte guarda e troca pela referência. */
export interface Fonte {
  modo: 'demo' | 'api';
  logado(): Promise<boolean>;
  entrar(email: string, senha: string, codigo: string): Promise<void>;
  sair(): Promise<void>;
  carregar(): Promise<Estado>;
  urlFoto(ref: string): string;
  salvar(id: string, versao: number, campos: Campos): Promise<void>;
  criar(dados: NovoItem): Promise<void>;
  salvarHorarios(versao: number, horarios: Horarios): Promise<void>;
  historico(): Promise<Entrada[]>;
  desfazer(id: string): Promise<void>;
  restaurar(): void;
}

export class ErroFonte extends Error {
  constructor(message: string, public status = 0) { super(message); }
}

const conflito = () => new ErroFonte('Isso mudou em outra aba. Confira o valor atual e publique de novo.', 409);
const sorteio = () => Math.random().toString(36).slice(2, 10);

/* ---------- demonstração ---------- */
function fonteDemo(): Fonte {
  let fotos: Record<string, string> = {};
  const abrir = () => { const g = ler(); fotos = g.fotos; return g; };

  // Se não couber, abre mão do histórico mais antigo antes de recusar.
  function fechar(g: Guardado) {
    for (;;) {
      try { gravar(g); fotos = g.fotos; return; } catch {
        if (g.historico.length <= 1) throw new ErroFonte('O navegador ficou sem espaço. Use uma foto menor ou toque em “Restaurar cardápio”.');
        g.historico.pop();
      }
    }
  }
  const guardarFoto = (g: Guardado, v: string) => {
    if (!v.startsWith('data:')) return v;
    const k = 'f-' + sorteio();
    g.fotos[k] = v;
    return 'local:' + k;
  };
  const anotar = (g: Guardado, tipo: Entrada['tipo'], itemId: string | null, titulo: string, texto: string, antes: Mudanca, depois: Mudanca) =>
    g.historico.unshift({ id: 'h-' + sorteio(), quando: Date.now(), tipo, itemId, titulo, texto: texto.slice(0, 600), desfeito: false, antes, depois });
  const item = (g: Guardado, id: string) => {
    const i = g.itens.findIndex((x) => x.id === id);
    if (i < 0) throw new ErroFonte('Item não encontrado.', 404);
    return i;
  };

  return {
    modo: 'demo',
    logado: async () => true,
    entrar: async () => {},
    sair: async () => {},
    carregar: async () => abrir(),
    urlFoto: (ref) => urlFotoLocal(ref, fotos),
    async salvar(id, versao, campos) {
      const g = abrir(), n = item(g, id);
      if (g.itens[n].versao !== versao) throw conflito();
      const pedido = { ...campos };
      if (pedido.foto !== undefined) pedido.foto = guardarFoto(g, pedido.foto);
      const m = calcularMudanca(g.itens[n], pedido, g.horarios);
      if (!m) return;
      g.itens[n] = { ...m.novo, versao: versao + 1 };
      anotar(g, 'item', id, m.novo.nome, descrever(m.antes, m.depois), m.antes, m.depois);
      fechar(g);
    },
    async criar(d) {
      const g = abrir();
      if (g.itens.length >= LIMITES.itensMax) throw new ErroFonte('O cardápio chegou ao limite de itens.');
      const novo: Item = {
        ...d, id: 'n-' + sorteio(), tag: '', foto: guardarFoto(g, d.foto), arquivado: false, versao: 1,
        voltaEm: d.aVenda ? null : proximaAbertura(g.horarios),
      };
      g.itens.push(novo);
      anotar(g, 'item', novo.id, novo.nome, 'Item novo no cardápio', { arquivado: true }, { arquivado: false });
      fechar(g);
    },
    async salvarHorarios(versao, horarios) {
      const g = abrir();
      if (g.versaoHorarios !== versao) throw conflito();
      if (JSON.stringify(g.horarios) === JSON.stringify(horarios)) return;
      anotar(g, 'horarios', null, 'Horários', 'Horários alterados', { horarios: g.horarios }, { horarios });
      g.horarios = horarios;
      g.versaoHorarios++;
      fechar(g);
    },
    historico: async () => abrir().historico,
    async desfazer(id) {
      const g = abrir(), e = g.historico.find((x) => x.id === id);
      if (!e || e.desfeito || e.tipo === 'desfazer') throw new ErroFonte('Essa mudança não pode mais ser desfeita.', 409);
      const depois = new ErroFonte('Isso já foi alterado depois. Desfaça primeiro a mudança mais nova.', 409);
      if (e.tipo === 'horarios') {
        if (JSON.stringify(g.horarios) !== JSON.stringify(e.depois.horarios)) throw depois;
        g.horarios = e.antes.horarios!;
        g.versaoHorarios++;
      } else {
        const n = item(g, e.itemId!);
        if (!podeDesfazer(g.itens[n], e.depois)) throw depois;
        g.itens[n] = { ...g.itens[n], ...(e.antes as Partial<Item>), versao: g.itens[n].versao + 1 };
      }
      e.desfeito = true;
      anotar(g, 'desfazer', e.itemId, e.titulo, `Desfeito: ${e.texto}`, e.depois, e.antes);
      fechar(g);
    },
    restaurar() { localStorage.removeItem(CHAVE); fotos = {}; },
  };
}

/* ---------- real ---------- */
function fonteApi(): Fonte {
  async function pedir<T>(caminho: string, metodo = 'GET', corpo?: unknown): Promise<T> {
    let r: Response;
    try {
      r = await fetch('/api/admin/' + caminho, {
        method: metodo, cache: 'no-store',
        headers: corpo ? { 'Content-Type': 'application/json' } : {},
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch { throw new ErroFonte('Sem conexão com o servidor. Confira a internet e tente de novo.'); }
    const json = await r.json().catch(() => null);
    if (!r.ok) throw new ErroFonte(json?.message ?? 'Algo deu errado. Tente de novo em instantes.', r.status);
    return json as T;
  }
  const enviar = async (v: string) =>
    v.startsWith('data:') ? (await pedir<{ foto: string }>('foto', 'POST', { dados: v.slice(v.indexOf(',') + 1) })).foto : v;

  return {
    modo: 'api',
    async logado() {
      try { await pedir('me'); return true; } catch (e) { if ((e as ErroFonte).status === 401) return false; throw e; }
    },
    entrar: (email, senha, codigo) => pedir('login', 'POST', { email, senha, codigo }),
    sair: async () => { await pedir('logout', 'POST', {}); },
    carregar: () => pedir('itens'),
    urlFoto: (ref) => ref,
    async salvar(id, versao, campos) {
      const mudancas = { ...campos };
      if (mudancas.foto !== undefined) mudancas.foto = await enviar(mudancas.foto);
      await pedir('itens', 'PATCH', { id, versao, mudancas });
    },
    async criar(d) { await pedir('itens', 'POST', { ...d, foto: await enviar(d.foto) }); },
    async salvarHorarios(versao, horarios) { await pedir('horarios', 'PUT', { versao, horarios }); },
    historico: () => pedir('historico'),
    async desfazer(id) { await pedir('desfazer', 'POST', { id }); },
    restaurar() {},
  };
}

export const fonte: Fonte = import.meta.env.VITE_PAINEL === 'api' ? fonteApi() : fonteDemo();
