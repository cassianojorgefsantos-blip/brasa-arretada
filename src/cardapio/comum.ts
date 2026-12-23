// Regras do cardápio usadas pelo site, pelo painel e pela API.
// Preço sempre em centavos inteiros; horários em minutos desde a meia-noite de Recife.
import { CATS, MENU, type Cat } from '../data.js';

export { CATS, type Cat };

export interface Item {
  id: string; cat: Cat; nome: string; desc: string; preco: number; tag: string;
  /** Foto enviada pelo dono. Vazio = a foto original do site (se houver). */
  foto: string;
  aVenda: boolean;
  /** Quando um item esgotado volta sozinho (ms). null = só quando o dono religar. */
  voltaEm: number | null;
  arquivado: boolean;
  versao: number;
}
/** Um dia: [abre, fecha] ou null (fechado). fecha > 1440 = passa da meia-noite. */
export type Dia = [number, number] | null;
/** Índice 0 = domingo. */
export type Horarios = Dia[];
export interface Estado { itens: Item[]; horarios: Horarios; versaoHorarios: number }

export interface Campos {
  cat?: Cat; nome?: string; desc?: string; preco?: number; foto?: string; aVenda?: boolean; arquivado?: boolean;
}
export interface Mudanca extends Campos { voltaEm?: number | null; horarios?: Horarios }
export interface Entrada {
  id: string; quando: number; tipo: 'item' | 'horarios' | 'desfazer';
  itemId: string | null; titulo: string; texto: string; desfeito: boolean;
}

export const LIMITES = { precoMin: 100, precoMax: 100_000, nomeMin: 2, nomeMax: 40, descMax: 160, itensMax: 100 } as const;

export const HORARIOS_PADRAO: Horarios = [
  [17 * 60, 23 * 60], null, [18 * 60, 23 * 60], [18 * 60, 23 * 60], [18 * 60, 23 * 60],
  [18 * 60, 24 * 60 + 30], [18 * 60, 24 * 60 + 30],
];

/** Fotos que já vêm no site. No cardápio público só aparecem fotos trocadas pelo dono. */
export const FOTOS_PADRAO: Record<string, string> = {
  b1: '/img/photo-f69854998-500.webp', b2: '/img/photo-f25829151-500.webp',
  b4: '/img/photo-f114142453-500.webp', p1: '/img/photo-f47090051-500.webp',
};

export function estadoInicial(): Estado {
  return {
    itens: MENU.map((m) => ({
      id: m.id, cat: m.cat, nome: m.name, desc: m.desc, preco: Math.round(m.price * 100), tag: m.tag ?? '',
      foto: '', aVenda: true, voltaEm: null, arquivado: false, versao: 1,
    })),
    horarios: structuredClone(HORARIOS_PADRAO),
    versaoHorarios: 1,
  };
}

/** Item esgotado cujo prazo já passou volta a contar como à venda. */
export function normalizar(i: Item, agora = Date.now()): Item {
  return !i.aVenda && i.voltaEm !== null && i.voltaEm <= agora ? { ...i, aVenda: true, voltaEm: null } : i;
}

export const reais = (centavos: number) => 'R$ ' + (centavos / 100).toFixed(2).replace('.', ',');
/** "28" ou "28,50": como o site escreve o preço grande. */
export const precoCurto = (c: number) => (c % 100 ? (c / 100).toFixed(2).replace('.', ',') : String(c / 100));

/* ---------- horários (Recife é UTC-3 o ano todo) ---------- */
const FUSO = -3 * 3_600_000;
const DIA = 86_400_000;
function emRecife(ms: number) {
  const d = new Date(ms + FUSO);
  return { semana: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes(), meiaNoite: Math.floor((ms + FUSO) / DIA) * DIA - FUSO };
}

export function abertoEm(h: Horarios, agora = Date.now()): boolean {
  const { semana, min } = emRecife(agora);
  const hoje = h[semana], ontem = h[(semana + 6) % 7];
  return !!((hoje && min >= hoje[0] && min < Math.min(hoje[1], 1440)) || (ontem && ontem[1] > 1440 && min < ontem[1] - 1440));
}

/** Próxima abertura depois do expediente de hoje: é quando o "esgotado hoje" acaba. */
export function proximaAbertura(h: Horarios, agora = Date.now()): number | null {
  const { semana, min, meiaNoite } = emRecife(agora);
  const ontem = h[(semana + 6) % 7];
  // De madrugada, ainda no expediente de ontem, "hoje" é o dia anterior.
  const primeiro = ontem && ontem[1] > 1440 && min < ontem[1] - 1440 ? 0 : 1;
  for (let d = primeiro; d <= 7; d++) {
    const dia = h[(semana + d) % 7];
    if (dia) return meiaNoite + d * DIA + dia[0] * 60_000;
  }
  return null;
}

export const hora = (min: number) => {
  const m = min % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
};

const NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export { NOMES as DIAS };

/** Linhas da tabela do site: agrupa dias seguidos com o mesmo horário, começando na segunda. */
export function tabelaHorarios(h: Horarios): Array<[string, string]> {
  const grupos: Array<{ dias: number[]; txt: string }> = [];
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const dia = h[d];
    const txt = dia ? `${hora(dia[0])} ${dia[1] >= 1440 ? 'à' : 'às'} ${hora(dia[1])}` : 'Fechado';
    const ult = grupos[grupos.length - 1];
    if (ult && ult.txt === txt) ult.dias.push(d); else grupos.push({ dias: [d], txt });
  }
  return grupos.map(({ dias, txt }) => {
    const [a, z] = [NOMES[dias[0]], NOMES[dias[dias.length - 1]].toLowerCase()];
    return [dias.length === 1 ? a : `${a}${dias.length === 2 ? ' e ' : ' a '}${z}`, txt];
  });
}

export function textoVolta(voltaEm: number | null, agora = Date.now()): string {
  if (voltaEm === null) return '';
  const alvo = emRecife(voltaEm), hoje = emRecife(agora);
  const dias = Math.round((alvo.meiaNoite - hoje.meiaNoite) / DIA);
  const quando = dias <= 0 ? 'hoje' : dias === 1 ? 'amanhã' : NOMES[alvo.semana].toLowerCase();
  return `Volta ${quando}, ${hora(alvo.min)}`;
}

/* ---------- histórico ---------- */
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Aplica um pedido de mudança e devolve só o que mudou (antes e depois). null = nada mudou. */
export function calcularMudanca(item: Item, pedido: Campos, h: Horarios, agora = Date.now()) {
  const novo: Item = { ...normalizar(item, agora), ...pedido };
  if (pedido.aVenda === true) novo.voltaEm = null;
  else if (pedido.aVenda === false && normalizar(item, agora).aVenda) novo.voltaEm = proximaAbertura(h, agora);
  const atual = normalizar(item, agora);
  const antes: Record<string, unknown> = {}, depois: Record<string, unknown> = {};
  for (const k of ['cat', 'nome', 'desc', 'preco', 'foto', 'aVenda', 'voltaEm', 'arquivado'] as const) {
    if (!igual(atual[k], novo[k])) { antes[k] = atual[k]; depois[k] = novo[k]; }
  }
  if (!Object.keys(depois).length) return null;
  return { novo, antes: antes as Mudanca, depois: depois as Mudanca };
}

/** O item ainda está como aquela mudança deixou? Se não, desfazer apagaria algo mais novo. */
export function podeDesfazer(item: Item, depois: Mudanca, agora = Date.now()): boolean {
  const atual = normalizar(item, agora) as unknown as Record<string, unknown>;
  return Object.entries(depois).every(([k, v]) => k === 'voltaEm' || igual(atual[k], v));
}

export function descrever(antes: Mudanca, depois: Mudanca): string {
  const p: string[] = [];
  if (depois.horarios) p.push('Horários alterados');
  if (depois.arquivado === true) p.push('Tirado do cardápio');
  if (depois.arquivado === false) p.push('De volta ao cardápio');
  if (depois.preco !== undefined) p.push(`Preço: de ${reais(antes.preco!)} para ${reais(depois.preco)}`);
  if (depois.aVenda === false) p.push('Marcado como esgotado');
  if (depois.aVenda === true) p.push('Voltou à venda');
  if (depois.foto !== undefined) p.push('Foto trocada');
  if (depois.nome !== undefined) p.push(`Nome: de ${antes.nome} para ${depois.nome}`);
  if (depois.desc !== undefined) p.push('Descrição alterada');
  if (depois.cat !== undefined) p.push(`Categoria: ${depois.cat}`);
  return p.join('; ');
}
