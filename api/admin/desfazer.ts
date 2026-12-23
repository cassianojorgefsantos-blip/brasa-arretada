import { exigirDono } from '../_lib/auth.js';
import { desfazer } from '../_lib/cardapio.js';
import { parse, route, z } from '../_lib/http.js';

const corpo = z.strictObject({ id: z.string().regex(/^\d{1,18}$/) });

export default route({
  async POST(req, res) {
    const dono = await exigirDono(req);
    await desfazer(dono.id, parse(corpo, req.body).id);
    res.status(200).json({ ok: true });
  },
});
