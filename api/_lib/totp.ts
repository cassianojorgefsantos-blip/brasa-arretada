// Código de 6 dígitos do aplicativo autenticador (RFC 6238, SHA-1, 30 s).
// O segredo vai cifrado para o banco: quem levar só o banco não gera códigos.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { segredo } from './env.js';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(b: Buffer): string {
  let bits = '';
  for (const x of b) bits += x.toString(2).padStart(8, '0');
  return (bits.match(/.{1,5}/g) ?? []).map((g) => B32[parseInt(g.padEnd(5, '0'), 2)]).join('');
}

export function codigo(chave: Buffer, passo: number, digitos = 6): string {
  const c = Buffer.alloc(8);
  c.writeBigUInt64BE(BigInt(passo));
  const h = createHmac('sha1', chave).update(c).digest();
  const n = h.readUInt32BE(h[h.length - 1] & 15) & 0x7fffffff;
  return String(n % 10 ** digitos).padStart(digitos, '0');
}

export const passoDe = (ms = Date.now()) => Math.floor(ms / 30_000);

/** Devolve o passo que bateu (tolera 30 s de relógio para cada lado) ou null. */
export function conferir(chave: Buffer, informado: string, agora = Date.now()): number | null {
  let achado: number | null = null;
  const dado = Buffer.from(informado.padEnd(6, ' ').slice(0, 6));
  // confere os três sempre, para o tempo não depender de qual bateu
  for (const p of [passoDe(agora) - 1, passoDe(agora), passoDe(agora) + 1]) {
    if (timingSafeEqual(Buffer.from(codigo(chave, p)), dado)) achado = p;
  }
  return achado;
}

const chaveCofre = () => createHash('sha256').update(segredo('TOTP_KEY')).digest();

export function cifrar(chave: Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chaveCofre(), iv);
  const dado = Buffer.concat([c.update(chave), c.final()]);
  return [iv, c.getAuthTag(), dado].map((b) => b.toString('base64')).join('.');
}

export function decifrar(guardado: string): Buffer {
  const [iv, tag, dado] = guardado.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', chaveCofre(), iv, { authTagLength: 16 });
  d.setAuthTag(tag);
  return Buffer.concat([d.update(dado), d.final()]);
}
