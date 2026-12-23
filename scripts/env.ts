// Carrega o .env local, se existir (o Node faz isso sozinho; nada é impresso).
import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
