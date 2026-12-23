// GET lista tudo (inclusive arquivados); POST cria; PATCH altera.
import { exigirDono } from '../_lib/auth.js';
import { alterarItem, campos, criarItem, idItem, lerEstado, versao } from '../_lib/cardapio.js';
import { parse, route, z } from '../_lib/http.js';

const novo = campos.omit({ arquivado: true });
const edicao = z.strictObject({ id: idItem, versao, mudancas: campos.partial() });

export default route({
  async GET(req, res) {
    await exigirDono(req);
    res.status(200).json(await lerEstado(true));
  },
  async POST(req, res) {
    const dono = await exigirDono(req);
    res.status(201).json(await criarItem(dono.id, parse(novo, req.body)));
  },
  async PATCH(req, res) {
    const dono = await exigirDono(req);
    const d = parse(edicao, req.body);
    res.status(200).json(await alterarItem(dono.id, d.id, d.versao, d.mudancas));
  },
});
