// GET /api/cardapio — público, com cache curto na borda.
import { lerEstado } from './_lib/cardapio.js';
import { route } from './_lib/http.js';

export default route({
  async GET(_req, res) {
    const estado = await lerEstado(false);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15, stale-while-revalidate=30');
    res.status(200).json(estado);
  },
});
