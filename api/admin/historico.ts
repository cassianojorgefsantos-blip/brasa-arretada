import { exigirDono } from '../_lib/auth.js';
import { lerHistorico } from '../_lib/cardapio.js';
import { route } from '../_lib/http.js';

export default route({
  async GET(req, res) {
    await exigirDono(req);
    res.status(200).json(await lerHistorico());
  },
});
