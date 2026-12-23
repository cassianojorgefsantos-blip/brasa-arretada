// Modo demonstração: tudo fica no localStorage deste navegador. O que é lido de
// lá é conferido campo a campo, porque o conteúdo pode ter sido editado à mão.
import { CATS, LIMITES, estadoInicial, normalizar, type Entrada, type Estado, type Horarios, type Item, type Mudanca } from './comum';

export const CHAVE = 'brasa-painel-v1';
export const MAX_FOTO = 220_000; // caracteres da foto em data URL
export const MAX_HISTORICO = 50;

export interface EntradaLocal extends Entrada { antes: Mudanca; depois: Mudanca }
export interface Guardado extends Estado { historico: EntradaLocal[]; fotos: Record<string, string> }

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texto = (v: unknown, min: number, max: number): v is string => typeof v === 'string' && v.length >= min && v.length <= max;
const inteiro = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const ID = /^[a-z0-9-]{1,40}$/;
const REF = /^(|local:[a-z0-9-]{1,40})$/;
const DATA_URL = /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/;

function lerItem(v: unknown): Item | null {
  if (!obj(v)) return null;
  const ok = texto(v.id, 1, 40) && ID.test(v.id) && CATS.includes(v.cat as Item['cat'])
    && texto(v.nome, LIMITES.nomeMin, LIMITES.nomeMax) && texto(v.desc, 0, LIMITES.descMax)
    && inteiro(v.preco, LIMITES.precoMin, LIMITES.precoMax) && texto(v.tag, 0, 30)
    && texto(v.foto, 0, 60) && REF.test(v.foto) && typeof v.aVenda === 'boolean'
    && (v.voltaEm === null || inteiro(v.voltaEm, 0, 1e14)) && typeof v.arquivado === 'boolean' && inteiro(v.versao, 1, 1e9);
  return ok ? (v as unknown as Item) : null;
}

export function lerHorarios(v: unknown): Horarios | null {
  if (!Array.isArray(v) || v.length !== 7) return null;
  const ok = v.every((d) => d === null || (Array.isArray(d) && d.length === 2 && inteiro(d[0], 0, 1439) && inteiro(d[1], d[0] + 1, d[0] + 1440)));
  return ok ? (v as Horarios) : null;
}

export function inicialLocal(): Guardado {
  return { ...estadoInicial(), historico: [], fotos: {} };
}

export function ler(): Guardado {
  const base = inicialLocal();
  let g: unknown;
  try { g = JSON.parse(localStorage.getItem(CHAVE) ?? 'null'); } catch { return base; }
  if (!obj(g)) return base;
  if (Array.isArray(g.itens)) {
    const vistos = new Set<string>();
    const itens = g.itens.slice(0, LIMITES.itensMax).map(lerItem)
      .filter((i): i is Item => !!i && !vistos.has(i.id) && !!vistos.add(i.id));
    // item original com dado estragado volta ao valor de fábrica
    for (const i of base.itens) if (!vistos.has(i.id)) itens.push(i);
    base.itens = itens.map((i) => normalizar(i));
  }
  base.horarios = lerHorarios(g.horarios) ?? base.horarios;
  if (inteiro(g.versaoHorarios, 1, 1e9)) base.versaoHorarios = g.versaoHorarios;
  if (obj(g.fotos)) {
    for (const [k, v] of Object.entries(g.fotos)) if (ID.test(k) && texto(v, 20, MAX_FOTO) && DATA_URL.test(v)) base.fotos[k] = v;
  }
  if (Array.isArray(g.historico)) {
    base.historico = g.historico.slice(0, MAX_HISTORICO).filter((e): e is EntradaLocal =>
      obj(e) && texto(e.id, 1, 40) && inteiro(e.quando, 0, 1e14) && ['item', 'horarios', 'desfazer'].includes(e.tipo as string)
      && (e.itemId === null || texto(e.itemId, 1, 40)) && texto(e.titulo, 1, 60) && texto(e.texto, 0, 600)
      && typeof e.desfeito === 'boolean' && obj(e.antes) && obj(e.depois));
  }
  return base;
}

/** Guarda tudo; apaga as fotos que ninguém usa mais. Estoura com QuotaExceededError se não couber. */
export function gravar(g: Guardado) {
  g.historico.length = Math.min(g.historico.length, MAX_HISTORICO);
  const usadas = new Set<string>();
  const marcar = (ref?: string) => ref && usadas.add(ref.slice('local:'.length));
  g.itens.forEach((i) => marcar(i.foto));
  g.historico.forEach((e) => { marcar(e.antes.foto); marcar(e.depois.foto); });
  for (const k of Object.keys(g.fotos)) if (!usadas.has(k)) delete g.fotos[k];
  localStorage.setItem(CHAVE, JSON.stringify(g));
}

export const urlFotoLocal = (ref: string, fotos: Record<string, string>) => (ref ? fotos[ref.slice('local:'.length)] ?? '' : '');

/** O que o site mostra: sem arquivados e com a foto já pronta para o <img>. */
export function publicoLocal(): Estado {
  const g = ler();
  return {
    itens: g.itens.filter((i) => !i.arquivado).map((i) => ({ ...i, foto: urlFotoLocal(i.foto, g.fotos) })),
    horarios: g.horarios,
    versaoHorarios: g.versaoHorarios,
  };
}
