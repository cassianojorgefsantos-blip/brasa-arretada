// npm run admin:create — ADMIN_EMAIL e ADMIN_PASSWORD no ambiente. Também serve
// para trocar a senha ou o autenticador. O segredo aparece uma única vez.
import './env';
import { criarDono } from './banco';

const email = process.env.ADMIN_EMAIL ?? '';
const { texto } = await criarDono(email, process.env.ADMIN_PASSWORD ?? '');
console.log('Dono pronto. Cadastre no aplicativo autenticador (mostrado só agora):');
console.log(`  otpauth://totp/Brasa%20Arretada:${encodeURIComponent(email.trim().toLowerCase())}?secret=${texto}&issuer=Brasa%20Arretada`);
