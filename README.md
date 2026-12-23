# Brasa Arretada Burger (demo)

Marca fictícia, projeto de portfólio. É o modelo de cardápio online para hamburguerias, com pedido pelo WhatsApp.

- O que tem: hambúrguer 3D procedural (Three.js) que se monta com a rolagem, cardápio com filtro, carrinho, "monte o seu" e horário com "aberto agora".
- No ar: https://burger.cassianjo.com.br
- Stack: Vite + TypeScript, Three.js, GSAP, Lenis
- Fotos: Wikimedia Commons (créditos no rodapé)
- Painel do dono em `/painel/` (ver abaixo)
- Rodar: `npm install && npm run dev`

## Painel do dono (`/painel/`)

Cardápio (busca, categorias, chave À venda/Esgotado), edição com foto e preço, novo item, tirar do cardápio, horários e histórico com Desfazer. O dono não mexe em cores nem layout. `src/data.ts` é só o valor inicial.

### Dois modos

| | Demonstração (padrão) | Real (`VITE_PAINEL=api` na build) |
|---|---|---|
| Login | não tem | e-mail, senha e código do autenticador |
| Onde grava | `localStorage` deste navegador | PostgreSQL, pela API em `api/` |
| Quem vê a mudança | só este navegador | todos os visitantes (em até ~1 min) |
| Chamadas à API | nenhuma | `/api/cardapio`, `/api/foto/:id`, `/api/admin/*` |

O `.vercelignore` deixa `api/`, `db/` e `scripts/` fora do site de demonstração.

### Variáveis de ambiente (só no servidor, nunca no git)

- `DATABASE_URL`: PostgreSQL (com TLS quando não for local)
- `TOTP_KEY`: 32+ caracteres aleatórios; cifra o segredo do autenticador. Trocar obriga a recriar o dono
- `RATE_LIMIT_SALT`: 32+ caracteres aleatórios
- `VITE_PAINEL`: `api`, na build
- Só nos scripts: `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `API_PORT`, `LOCAL_PG_PORT`, `LOCAL_PG_PASSWORD`

Sem `DATABASE_URL`, `TOTP_KEY` ou `RATE_LIMIT_SALT` o painel real não deixa ninguém entrar.

### Rodar o modo real na máquina

Crie um `.env` com as variáveis (a URL local é `postgresql://postgres:<senha>@127.0.0.1:5434/brasa`) e rode:

```
npm run db:local        # terminal 1
npm run db:migrate      # cria as tabelas e o cardápio inicial
ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create   # mostra o otpauth:// uma única vez
npm run dev:api         # terminal 2
VITE_PAINEL=api npm run dev
```

### Ligar num cliente

1. Copie o projeto, troque marca, textos, fotos e `src/data.ts`.
2. Crie o PostgreSQL do cliente (de preferência na mesma região das funções) e gere `TOTP_KEY` e `RATE_LIMIT_SALT` (`openssl rand -hex 32`).
3. No `.vercelignore`, apague a linha `api`.
4. Cadastre as variáveis no projeto da Vercel, com `VITE_PAINEL=api`.
5. Na sua máquina, com a `DATABASE_URL` do cliente: `npm run db:migrate` e `npm run admin:create` (com o mesmo `TOTP_KEY` da Vercel). Cadastre o código no celular do dono.
6. Publique e confira: login, troca de preço, foto, desfazer e sair.
7. Ative backup do banco.

O limite de tentativas usa o IP informado pela Vercel; em outra hospedagem, revise `clientIp`. Se o dono perder o celular ou a senha, rode `admin:create` de novo.

### Testes

```
npm run build && npm run test:ui   # demonstração no Chrome (porta 5340)
npm run test:api                   # API e segurança, com Postgres temporário
npm run test:ui-api                # modo real no navegador
npm run typecheck:api
```
