import { exigirDono } from '../_lib/auth.js';
import { alterarHorarios, horariosSchema, lerEstado, versao } from '../_lib/cardapio.js';
import { parse, route, z } from '../_lib/http.js';

const corpo = z.strictObject({ versao, horarios: horariosSchema });

export default route({
  async GET(req, res) {
    await exigirDono(req);
    const { horarios, versaoHorarios } = await lerEstado(false);
    res.status(200).json({ horarios, versaoHorarios });
  },
  async PUT(req, res) {
    const dono = await exigirDono(req);
    const d = parse(corpo, req.body);
    await alterarHorarios(dono.id, d.versao, d.horarios);
    res.status(200).json({ ok: true });
  },
});
