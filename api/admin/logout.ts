// POST /api/admin/logout — apaga a sessão no servidor e o cookie.
import { exigirDono, sair } from '../_lib/auth.js';
import { route } from '../_lib/http.js';

export default route({
  async POST(req, res) {
    await exigirDono(req);
    await sair(req, res);
    res.status(200).json({ ok: true });
  },
});
