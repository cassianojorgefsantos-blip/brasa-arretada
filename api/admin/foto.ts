// POST /api/admin/foto — { dados: base64 }. Confere o tipo real e recodifica com
// sharp, o que joga fora EXIF (inclusive localização) e qualquer coisa escondida.
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { exigirDono } from '../_lib/auth.js';
import { query } from '../_lib/db.js';
import { HttpError, parse, route, z } from '../_lib/http.js';

// 3 MB de arquivo viram ~4 MB em base64, abaixo dos 4,5 MB de corpo da Vercel.
const MAX_ARQUIVO = 3 * 1024 * 1024;
const corpo = z.strictObject({ dados: z.string().min(16).max(Math.ceil(MAX_ARQUIVO / 3) * 4).regex(/^[A-Za-z0-9+/]+={0,2}$/) });

export default route({
  async POST(req, res) {
    await exigirDono(req);
    const bytes = Buffer.from(parse(corpo, req.body).dados, 'base64');
    const invalida = new HttpError(400, 'validation', 'Essa foto não serve. Use JPG, PNG ou WebP.');
    if (bytes.length > MAX_ARQUIVO) throw invalida;
    // assinatura do arquivo, antes de entregar a qualquer decodificador
    const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    const webp = bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';
    if (!jpg && !png && !webp) throw invalida;
    let saida: Buffer;
    try {
      saida = await sharp(bytes, { limitInputPixels: 24_000_000, failOn: 'error' })
        .rotate().resize(960, 960, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    } catch { throw invalida; }
    // envios que nunca foram publicados não ficam ocupando o banco
    await query(`DELETE FROM photos p WHERE created_at < now() - interval '1 day'
      AND NOT EXISTS (SELECT 1 FROM items i WHERE i.photo_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM history h WHERE h.before->>'foto' = '/api/foto/' || p.id OR h.after->>'foto' = '/api/foto/' || p.id)`);
    const id = randomUUID();
    await query('INSERT INTO photos (id, data) VALUES ($1, $2)', [id, saida]);
    res.status(201).json({ foto: `/api/foto/${id}` });
  },
}, 4_300_000);
