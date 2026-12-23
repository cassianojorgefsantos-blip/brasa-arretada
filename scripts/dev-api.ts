// npm run dev:api — API local na porta 3001 (o Vite repassa /api para cá).
import './env';
import { servidorApi } from './api-local';

const porta = Number(process.env.API_PORT ?? 3001);
servidorApi().listen(porta, '127.0.0.1', () => console.log(`API local em http://localhost:${porta}/api`));
