// GET /api/foto/:id — só imagens já recodificadas; tipo fixo.
import { RE_UUID } from '../_lib/cardapio.js';
import { query } from '../_lib/db.js';
import { HttpError, route } from '../_lib/http.js';

export default route({
  async GET(req, res) {
    const id = String(req.query.id ?? '');
    const r = RE_UUID.test(id) ? await query<{ data: Buffer }>('SELECT data FROM photos WHERE id = $1', [id]) : null;
    if (!r?.rows[0]) throw new HttpError(404, 'not_found', 'Foto não encontrada.');
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.status(200).send(r.rows[0].data);
  },
});
