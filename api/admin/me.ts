import { exigirDono } from '../_lib/auth.js';
import { route } from '../_lib/http.js';

export default route({
  async GET(req, res) {
    const { email } = await exigirDono(req);
    res.status(200).json({ email });
  },
});
