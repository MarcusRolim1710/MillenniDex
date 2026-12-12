# MillenniDex

PWA de coleção de **Yu-Gi-Oh! TCG** onde a carta entra no acervo **apenas escaneando a carta física**. O passcode (8 dígitos) e o setcode (`LOB-EN005`) são lidos por OCR, resolvidos em um catálogo local e confirmados por você antes de gravar.

- Catálogo local com **14.7k cartas / 35.5k impressões** (YGOPRODeck), zero chamada de API em runtime.
- Preço em BRL pela **média Cardmarket (€) + TCGPlayer ($)** convertida pelo câmbio do dia.
- Galeria com filtros (set, raridade, tipo, atributo, condição, nível, faixa de preço) e valor total do acervo, com variação de 7 e 30 dias.
- Login por e-mail + senha (scrypt), sessão em cookie `md_session`.

## Stack

| Camada | Escolha |
|---|---|
| App | Next.js 15 (App Router) + React 19 + TypeScript |
| Estilo | Tailwind CSS v4 |
| Banco | libSQL / Turso (`@libsql/client`, SQL puro) |
| OCR | `tesseract.js` 5 (worker + core via CDN) |
| Deploy | Vercel + Turso free tier |

## Rodando localmente

```bash
npm install

# .env.local (opcional em dev)
# TURSO_DATABASE_URL=file:local.db
# TURSO_AUTH_TOKEN=
# CRON_SECRET=um-segredo

npm run db:migrate          # cria as tabelas (idempotente)
npm run db:seed             # baixa o catálogo da YGOPRODeck (~10 min)
npm run demo                # usuário demo@millennidex.local / demo123456 + 20 cartas
npm run prices:refresh      # câmbio + preços + snapshots do acervo

npm run dev                 # http://localhost:3000
```

> O OCR usa a câmera, então o scanner precisa de **HTTPS ou localhost**. Para testar no celular na rede local, use um túnel (`ngrok http 3000`, `cloudflared tunnel --url http://localhost:3000`) ou publique na Vercel.

### Conta de demonstração

`npm run demo` cria `demo@millennidex.local` / `demo123456` e imprime um cookie de sessão pronto para `curl`. Use `npm run demo -- --reset` para limpar o acervo e recriar.

## Scripts

| Script | O que faz |
|---|---|
| `npm run dev` / `build` / `start` | ciclo Next.js |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:migrate` | aplica `src/db/schema.sql` no banco configurado |
| `npm run db:seed` | importa cartas, sets e impressões da API (`-- --num=500`, `-- --pages=N`) |
| `npm run db:smoke` | 22 verificações da camada de dados (usa um usuário temporário e apaga) |
| `npm run prices:refresh` | atualiza câmbio/preços e grava snapshot diário por usuário |
| `npm run demo` | cria/atualiza a conta de demonstração |

## Como o scan funciona

1. `getUserMedia` abre a câmera traseira em `playsinline`.
2. Um guia fixo cobre o bloco impresso no canto inferior esquerdo da carta.
3. Cada frame do guia é recortado, ampliado 3×, convertido para escala de cinza (com uma passada binarizada) e enviado ao Tesseract com whitelist `A-Z0-9-`.
4. São lidos **3 frames**; passcode e setcode vêm de **votação por maioria**, com mapa de confusão (`O→0`, `I/L→1`, `S→5`…) aplicado ao passcode.
5. O resultado é resolvido no catálogo local (`resolveScan`), comparando setcode e passcode para sinalizar divergência.
6. A tela de confirmação mostra arte oficial, versão/raridade, condição (padrão NM) e edição opcional. Nada é salvo antes do seu "Confirmar".
7. Se o OCR falhar, a **correção manual** aceita os dígitos e registra a entrada como `verification = 'corrigida'`.

Escaneamentos repetidos da mesma impressão **incrementam a quantidade** (mesma condição/edição) em vez de duplicar a linha. Remover é soft delete (`deleted_at`); escanear de novo reativa a linha. Cada scan fica registrado na tabela `scans` para auditoria.

## Modelo de dados

`users`, `sessions`, `cards`, `card_sets`, `printings`, `collection_items`, `scans`, `price_snapshots`, `fx_rates`, `portfolio_snapshots`, `meta` — DDL completo em `src/db/schema.sql`.

Banco único compartilhado com isolamento por `user_id` (o free tier do Turso limita a 100 bancos, então "um banco por usuário" não escala).

### Normalização de setcode

`LOB-PT005` → `abbr = LOB`, `number = 005` → resolve `LOB-EN005`. O idioma do setcode não bloqueia a identificação; a versão escolhida na confirmação é a que fica salva.

### Preços

| Fonte | Escopo | Uso |
|---|---|---|
| TCGPlayer (`price_usd_cents`) | carta e impressão | preço da versão; fallback para o da carta |
| Cardmarket (`price_cm_eur_cents`) | só carta (API não abre por impressão) | compõe a média no nível da carta |
| AwesomeAPI | USD→BRL e EUR→BRL | conversão do dia, cacheada em `fx_rates` |

`cardValue` = média das fontes disponíveis; `printingValue` usa o preço da impressão com o câmbio do dia.

## Estrutura

```
src/
  app/
    (auth)/{login,register}   # fora do layout do app
    (app)/inicio              # valor do acervo, top 5, recentes, variação 7d/30d
    (app)/escanear            # Scanner client
    (app)/colecao             # galeria + filtros via searchParams
    (app)/carta/[passcode]    # ficha, suas cópias (editar/remover), versões
    (app)/ajustes             # perfil, cotações, estatísticas, logout
    api/cron/prices           # refresh protegido por CRON_SECRET
  components/                 # Scanner, BottomNav, CardTile, FilterBar…
  lib/                        # db, auth, catalog, collection, pricing, portfolio, format
  db/schema.sql
scripts/                      # migrate, seed, smoke, demo, prices-refresh
public/                       # manifest, service worker, ícone
```

## Deploy (custo zero)

1. **Turso**: `turso db create millennidex` → guarde a URL e o token.
2. **Vercel**: importe o repositório e defina `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` e `CRON_SECRET`.
3. `vercel.json` já agenda `/api/cron/prices` às **06:00 UTC** (03:00 BRT); o endpoint exige `x-cron-secret` (a Vercel envia `Authorization: Bearer $CRON_SECRET` automaticamente).
4. Rode `npm run db:migrate`, `db:seed` e `prices:refresh` apontando para o banco de produção (variáveis no ambiente).
5. Abra no celular e instale como PWA (Adicionar à tela de início).

## Limites conhecidos

- **Sem upload de galeria / busca por nome para adicionar**: a entrada é só por scan ao vivo, por decisão de produto. Os filtros da coleção buscam por nome.
- Cardmarket não expõe preço por impressão na API pública; a média por versão usa TCGPlayer e o Cardmarket entra na média da carta.
- Imagens usam `<img>` direto do CDN da YGOPRODeck (sem `next/image` e sem cache local).
- OCR depende de luz e foco: a correção manual existe para isso, não é um fallback escondido.
- Escopo social/decks/troca está fora do MVP.

Dados e imagens de cartas via [YGOPRODeck](https://ygoprodeck.com). Projeto pessoal, não afiliado à Konami.
