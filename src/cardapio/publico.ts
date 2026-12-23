// De onde o site lê o cardápio. Demonstração: localStorage. Com VITE_PAINEL=api: a API.
import { estadoInicial, type Estado } from './comum';
import { CHAVE, publicoLocal } from './local';

/** `confirmado` = o estado veio da fonte de verdade (dá para mexer no carrinho salvo). */
export function acompanharCardapio(mostrar: (e: Estado, confirmado: boolean) => void) {
  if (import.meta.env.VITE_PAINEL === 'api') {
    mostrar(estadoInicial(), false); // primeiro desenho imediato; o valor do servidor vem em seguida
    const buscar = async () => {
      try {
        const r = await fetch('/api/cardapio');
        if (r.ok) mostrar(await r.json() as Estado, true);
      } catch { /* sem rede: fica o que já está na tela */ }
    };
    void buscar();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void buscar(); });
    return;
  }
  mostrar(publicoLocal(), true);
  addEventListener('storage', (e) => { if (e.key === CHAVE || e.key === null) mostrar(publicoLocal(), true); });
}
