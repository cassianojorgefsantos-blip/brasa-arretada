// POST /api/admin/login — e-mail, senha (argon2id) e código do autenticador.
import { hash, verify } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';
import { criarSessao } from '../_lib/auth.js';
import { query } from '../_lib/db.js';
import { exigirAmbiente } from '../_lib/env.js';
import { HttpError, clientIp, parse, route, z } from '../_lib/http.js';
import { contar, hashDe, limpar, zerar } from '../_lib/rate-limit.js';
import { conferir, decifrar } from '../_lib/totp.js';

const corpo = z.strictObject({
  email: z.string().trim().toLowerCase().min(3).max(120),
  senha: z.string().min(1).max(200),
  codigo: z.string().regex(/^\d{6}$/),
});

// Para e-mail inexistente fazemos o mesmo trabalho, e a resposta demora o mesmo.
let falso: Promise<string> | undefined;
const hashFalso = () => (falso ??= hash(randomBytes(32).toString('hex')));

export default route({
  async POST(req, res) {
    exigirAmbiente();
    const ip = hashDe('ip:' + clientIp(req));
    await contar('ip:' + ip, 10);
    const d = parse(corpo, req.body);
    const conta = 'conta:' + hashDe('email:' + d.email);
    await contar(conta, 5); // vale também para e-mail que não existe

    const { rows } = await query<{ id: number; password_hash: string; totp_secret: string }>(
      'SELECT id, password_hash, totp_secret FROM admins WHERE email = $1', [d.email]);
    const dono = rows[0];
    const senhaOk = await verify(dono?.password_hash ?? (await hashFalso()), d.senha).catch(() => false);
    const passo = conferir(dono ? decifrar(dono.totp_secret) : randomBytes(20), d.codigo);
    let ok = !!dono && senhaOk && passo !== null;
    // consome o código: o mesmo (ou um mais antigo) não entra de novo
    const uso = await query('UPDATE admins SET totp_last_step = $1 WHERE id = $2 AND totp_last_step < $1', [ok ? passo : 0, ok ? dono!.id : 0]);
    ok = ok && uso.rowCount === 1;

    await query('INSERT INTO auth_log (admin_id, event, ip_hash) VALUES ($1, $2, $3)', [dono?.id ?? null, ok ? 'login' : 'falha', ip]);
    if (!ok) throw new HttpError(401, 'unauthorized', 'E-mail, senha ou código incorretos.');
    await zerar(conta);
    await limpar();
    await criarSessao(req, res, dono!.id);
    res.status(200).json({ ok: true });
  },
});
