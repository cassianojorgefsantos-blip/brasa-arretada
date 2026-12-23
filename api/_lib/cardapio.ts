// Leitura e escrita do cardápio no banco. Toda mudança passa por uma transação
// que trava a linha, confere a versão e grava o histórico junto.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import {
  CATS, LIMITES, calcularMudanca, descrever, normalizar, podeDesfazer,
  type Campos, type Entrada, type Estado, type Horarios, type Item, type Mudanca,
} from '../../src/cardapio/comum.js';
import { query, transacao } from './db.js';
import { HttpError, z } from './http.js';

/* ---------- validação ---------- */
// uma linha só, sem caracteres de controle
const linha = (min: number, max: number) => z.string().trim().min(min).max(max).regex(/^[^\p{Cc}]*$/u);
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const RE_FOTO = new RegExp(`^(|/api/foto/${uuid})$`);
export const RE_UUID = new RegExp(`^${uuid}$`);

export const campos = z.strictObject({
  cat: z.enum(CATS),
  nome: linha(LIMITES.nomeMin, LIMITES.nomeMax),
  desc: linha(0, LIMITES.descMax),
  preco: z.number().int().min(LIMITES.precoMin).max(LIMITES.precoMax),
  foto: z.string().regex(RE_FOTO),
  aVenda: z.boolean(),
  arquivado: z.boolean(),
});
export const versao = z.number().int().min(1).max(1_000_000_000);
export const idItem = z.string().regex(/^[a-z0-9-]{1,40}$/);

const diaSchema = z.union([
  z.null(),
  z.tuple([z.number().int().min(0).max(1439), z.number().int().min(1).max(2879)])
    .refine(([a, f]) => f > a && f - a <= 1440, 'Confira os horários.'),
]);
export const horariosSchema = z.array(diaSchema).length(7);

/* ---------- leitura ---------- */
interface Linha {
  id: string; category: Item['cat']; name: string; description: string; price_cents: number; tag: string;
  photo_id: string | null; on_sale: boolean; sold_out_until: Date | null; archived: boolean; version: number;
}
const paraItem = (r: Linha): Item => normalizar({
  id: r.id, cat: r.category, nome: r.name, desc: r.description, preco: r.price_cents, tag: r.tag,
  foto: r.photo_id ? `/api/foto/${r.photo_id}` : '', aVenda: r.on_sale,
  voltaEm: r.sold_out_until ? r.sold_out_until.getTime() : null, arquivado: r.archived, versao: r.version,
});

export async function lerEstado(comArquivados: boolean): Promise<Estado> {
  const itens = await query<Linha>('SELECT * FROM items WHERE archived = FALSE OR $1 ORDER BY sort', [comArquivados]);
  const h = await query<{ days: Horarios; version: number }>('SELECT days, version FROM hours WHERE id = 1');
  if (!h.rows[0]) throw new Error('banco sem dados iniciais (rode a migração)');
  return { itens: itens.rows.map(paraItem), horarios: h.rows[0].days, versaoHorarios: h.rows[0].version };
}

/* ---------- escrita ---------- */
const CONFLITO = () => new HttpError(409, 'conflict', 'Isso mudou em outro aparelho. Confira o valor atual e publique de novo.');

async function horarios(c: pg.PoolClient, travar = false) {
  const { rows } = await c.query<{ days: Horarios; version: number }>(`SELECT days, version FROM hours WHERE id = 1${travar ? ' FOR UPDATE' : ''}`);
  return rows[0];
}

async function travarItem(c: pg.PoolClient, id: string): Promise<Item> {
  const { rows } = await c.query<Linha>('SELECT * FROM items WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) throw new HttpError(404, 'not_found', 'Item não encontrado.');
  return paraItem(rows[0]);
}

async function conferirFoto(c: pg.PoolClient, ref: string | undefined) {
  if (!ref) return;
  const { rowCount } = await c.query('SELECT 1 FROM photos WHERE id = $1', [ref.slice('/api/foto/'.length)]);
  if (!rowCount) throw new HttpError(400, 'validation', 'Foto não encontrada. Envie de novo.');
}

const gravarItem = (c: pg.PoolClient, i: Item) => c.query(
  `UPDATE items SET category = $2, name = $3, description = $4, price_cents = $5, photo_id = $6,
   on_sale = $7, sold_out_until = $8, archived = $9, version = $10 WHERE id = $1`,
  [i.id, i.cat, i.nome, i.desc, i.preco, i.foto ? i.foto.slice('/api/foto/'.length) : null,
    i.aVenda, i.voltaEm === null ? null : new Date(i.voltaEm), i.arquivado, i.versao],
);

const registrar = (c: pg.PoolClient, admin: number, tipo: Entrada['tipo'], itemId: string | null, titulo: string, texto: string, antes: Mudanca, depois: Mudanca) =>
  c.query('INSERT INTO history (admin_id, kind, item_id, title, detail, before, after) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [admin, tipo, itemId, titulo, texto, JSON.stringify(antes), JSON.stringify(depois)]);

export function alterarItem(admin: number, id: string, v: number, pedido: Campos): Promise<Item> {
  return transacao(async (c) => {
    const item = await travarItem(c, id);
    if (item.versao !== v) throw CONFLITO();
    await conferirFoto(c, pedido.foto);
    const m = calcularMudanca(item, pedido, (await horarios(c)).days);
    if (!m) return item;
    const novo = { ...m.novo, versao: item.versao + 1 };
    await gravarItem(c, novo);
    await registrar(c, admin, 'item', id, novo.nome, descrever(m.antes, m.depois), m.antes, m.depois);
    return novo;
  });
}

export function criarItem(admin: number, d: { cat: Item['cat']; nome: string; desc: string; preco: number; foto: string; aVenda: boolean }): Promise<Item> {
  return transacao(async (c) => {
    await c.query('LOCK TABLE items IN SHARE ROW EXCLUSIVE MODE');
    const { rows } = await c.query<{ n: number }>('SELECT count(*)::int AS n FROM items');
    if (rows[0].n >= LIMITES.itensMax) throw new HttpError(400, 'validation', 'O cardápio chegou ao limite de itens.');
    await conferirFoto(c, d.foto);
    const item: Item = { ...d, id: 'n-' + randomUUID().slice(0, 13), tag: '', voltaEm: null, arquivado: false, versao: 1 };
    await c.query('INSERT INTO items (id, category, name, description, price_cents) VALUES ($1, $2, $3, $4, $5)',
      [item.id, item.cat, item.nome, item.desc, item.preco]);
    if (!d.aVenda) {
      const m = calcularMudanca({ ...item, aVenda: true }, { aVenda: false }, (await horarios(c)).days)!;
      item.voltaEm = m.novo.voltaEm;
    }
    await gravarItem(c, item);
    await registrar(c, admin, 'item', item.id, item.nome, 'Item novo no cardápio', { arquivado: true }, { arquivado: false });
    return item;
  });
}

export function alterarHorarios(admin: number, v: number, dias: Horarios) {
  return transacao(async (c) => {
    const atual = await horarios(c, true);
    if (atual.version !== v) throw CONFLITO();
    if (JSON.stringify(atual.days) === JSON.stringify(dias)) return;
    await c.query('UPDATE hours SET days = $1, version = version + 1 WHERE id = 1', [JSON.stringify(dias)]);
    await registrar(c, admin, 'horarios', null, 'Horários', 'Horários alterados', { horarios: atual.days }, { horarios: dias });
  });
}

export async function lerHistorico(): Promise<Entrada[]> {
  const { rows } = await query<{ id: string; at: Date; kind: Entrada['tipo']; item_id: string | null; title: string; detail: string; undone: boolean }>(
    'SELECT id::text, at, kind, item_id, title, detail, undone FROM history ORDER BY history.id DESC LIMIT 50');
  return rows.map((r) => ({ id: r.id, quando: r.at.getTime(), tipo: r.kind, itemId: r.item_id, titulo: r.title, texto: r.detail, desfeito: r.undone }));
}

export function desfazer(admin: number, id: string) {
  return transacao(async (c) => {
    const { rows } = await c.query<{ kind: Entrada['tipo']; item_id: string | null; title: string; detail: string; before: Mudanca; after: Mudanca; undone: boolean }>(
      'SELECT * FROM history WHERE id = $1 FOR UPDATE', [id]);
    const e = rows[0];
    if (!e || e.kind === 'desfazer') throw new HttpError(404, 'not_found', 'Mudança não encontrada.');
    const JA_MUDOU = new HttpError(409, 'conflict', 'Isso já foi alterado depois. Desfaça primeiro a mudança mais nova.');
    if (e.undone) throw new HttpError(409, 'conflict', 'Essa mudança já foi desfeita.');
    if (e.kind === 'horarios') {
      const atual = await horarios(c, true);
      if (JSON.stringify(atual.days) !== JSON.stringify(e.after.horarios)) throw JA_MUDOU;
      await c.query('UPDATE hours SET days = $1, version = version + 1 WHERE id = 1', [JSON.stringify(e.before.horarios)]);
    } else {
      const item = await travarItem(c, e.item_id!);
      if (!podeDesfazer(item, e.after)) throw JA_MUDOU;
      await gravarItem(c, { ...item, ...(e.before as Partial<Item>), versao: item.versao + 1 });
    }
    await c.query('UPDATE history SET undone = TRUE WHERE id = $1', [id]);
    await registrar(c, admin, 'desfazer', e.item_id, e.title, `Desfeito: ${e.detail}`.slice(0, 600), e.after, e.before);
  });
}
