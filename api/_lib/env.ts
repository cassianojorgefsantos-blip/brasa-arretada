// Sem as variáveis certas, nada funciona (falha fechada, sem valor padrão).
export function segredo(nome: 'TOTP_KEY' | 'RATE_LIMIT_SALT'): string {
  const v = process.env[nome];
  if (!v || v.length < 32) throw new Error(`${nome} ausente ou curta demais`);
  return v;
}

export function exigirAmbiente() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL ausente');
  segredo('TOTP_KEY');
  segredo('RATE_LIMIT_SALT');
}
