// npm run db:migrate
import './env';
import { migrar } from './banco';

await migrar();
console.log('banco em dia');
