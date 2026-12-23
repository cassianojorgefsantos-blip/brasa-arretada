// Ajudantes de tela. Texto que vem do cardápio entra sempre como nó de texto.
import { MAX_FOTO } from '../cardapio/local';

type Filho = Node | string | null | false | undefined;
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, attrs: Record<string, unknown> = {}, ...filhos: Filho[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...filhos.filter((f): f is Node | string => !!f || f === ''));
  return el;
}

const PATHS = {
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  voltar: '<path d="M15 5l-7 7 7 7"/>',
  busca: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  ok: '<path d="M5 12l5 5 9-10"/>',
  cardapio: '<path d="M5 4h14v16H5zM9 9h6M9 13h6"/>',
  horarios: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  historico: '<path d="M4 12a8 8 0 1 0 3-6M4 4v4h4M12 8v4l3 2"/>',
};
export function icone(nome: keyof typeof PATHS): HTMLElement {
  const s = h('span', { class: 'ic', 'aria-hidden': 'true' });
  s.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PATHS[nome]}</svg>`;
  return s;
}

/** Pergunta com dois botões. Esc conta como "não". */
export function perguntar(titulo: string, corpo: Node | string, sim: string, nao = 'Cancelar'): Promise<boolean> {
  return new Promise((ok) => {
    const d = h('dialog', { class: 'dlg', 'aria-labelledby': 'dlg-t' },
      h('h2', { id: 'dlg-t' }, titulo),
      typeof corpo === 'string' ? h('p', {}, corpo) : corpo,
      h('form', { method: 'dialog', class: 'dlg__acoes' },
        h('button', { class: 'sec', value: 'nao', autofocus: true }, nao),
        h('button', { class: 'pri', value: 'sim' }, sim)),
    );
    // o formulário não é enviado a lugar nenhum: fechamos pelo clique (a CSP proíbe envio)
    d.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());
    d.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => d.close(b.value)));
    d.addEventListener('close', () => { d.remove(); ok(d.returnValue === 'sim'); });
    document.body.append(d);
    d.showModal();
  });
}

/** Reduz a foto no próprio navegador até caber no limite. */
export async function reduzirFoto(arquivo: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) throw new Error('Escolha uma foto JPG, PNG ou WebP.');
  if (arquivo.size > 15 * 1024 * 1024) throw new Error('Essa foto é grande demais (máximo de 15 MB).');
  let img: ImageBitmap;
  try { img = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); } catch { throw new Error('Não consegui abrir essa foto. Tente outra.'); }
  try {
    for (const lado of [960, 720, 520]) {
      const k = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.82, 0.68, 0.52]) {
        let url = c.toDataURL('image/webp', q);
        if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', q);
        if (url.length <= MAX_FOTO) return url;
      }
    }
    throw new Error('Não deu para deixar essa foto leve o bastante. Tente outra.');
  } finally { img.close(); }
}
