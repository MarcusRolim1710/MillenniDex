# MillenniDex — Planejamento do Projeto

> **Versão:** 1.0
> **Data:** 2026-12-11
> **Status:** alinhado — pronto para implementação
> **Diretório oficial:** `C:\DEV\MillenniDex`

PWA de coleção pessoal de **Yu-Gi-Oh! TCG**. O usuário cadastra cartas **exclusivamente escaneando a carta física** com a câmera do celular; o app identifica o passcode e o setcode por OCR, resolve a carta em um catálogo local (espelho da API YGOPRODeck) e registra a carta com preço de mercado, galeria filtrável e valor total do acervo.

---

## 1. Visão e escopo

### 1.1 Problema

Colecionador não sabe quanto o acervo vale, não tem inventário organizado e digitar dados de dezenas de cartas é lento e chato.

### 1.2 Proposta

Apontar a câmera para a carta → o app lê o código impresso → adiciona em segundos. A carta física é a fonte da verdade: nada entra no acervo sem ser escaneado.

### 1.3 Dentro do MVP

- Cadastro/login com e-mail + senha (sem verificação de e-mail)
- Home com nº de cartas, valor total do acervo e variação
- Scanner de carta pela câmera (OCR de passcode + setcode)
- Coleção: criar, editar, remover, quantidade
- Galeria com filtros e ordenação
- Detalhe da carta: dados, preço por fonte, média, lucro/prejuízo
- Valor do acervo em BRL com câmbio do dia
- Catálogo de cartas espelhado no banco (zero chamada de API em runtime)
- PWA instalável no celular

### 1.4 Fora do MVP (backlog documentado)

- Perfis públicos, explorar coleção de outros usuários, decks, follows
- Wishlist, trocas, matcher de trocas
- Alertas de preço
- Import/export CSV
- Foto própria da carta no acervo
- Preço manual de mercado brasileiro
- App nativo

---

## 2. Registro de decisões

| # | Decisão | Escolha | Justificativa |
|---|---|---|---|
| 1 | Modelo de banco | **Um banco compartilhado**, isolamento por `user_id` | Turso free = 100 bancos. "Um banco por usuário" estouraria no 101º cadastro e multiplicaria migrações. |
| 2 | Escopo social | **Fora do MVP** | App pessoal primeiro; evita construtor de decks e moderação. |
| 3 | Entrada de carta | **Somente scan ao vivo**, com correção manual do código lido | Mantém a prova de posse sem travar cartas com código gasto. |
| 4 | Foto do scan | **Não armazenar** | Reduz storage e complexidade; usa só a arte oficial da API. |
| 5 | Detalhe no cadastro | Condição obrigatória (padrão NM), edição opcional | Preço minimamente confiável sem atrito. |
| 6 | Fonte de preço | **Média de Cardmarket (€) + TCGPlayer ($)** | Duas praças reais; eBay infla e distorce a média. |
| 7 | Moeda | BRL, com cotação do dia gravada no snapshot | Histórico permanece correto quando o câmbio muda. |
| 8 | Scanner | `tesseract.js` no navegador + votação de 3 frames | Grátis, sem enviar foto a servidor, funciona offline. |
| 9 | Catálogo | Seed local + atualização incremental | API limita 20 req/s e exige armazenamento local; runtime fica rápido e imune a bloqueio. |
| 10 | Auth | Better Auth, e-mail + senha, sem verificação | Simples; reset de senha fica para a v0.2. |
| 11 | Deploy | Vercel Hobby + Turso Free | Custo total R$ 0. |

---

## 3. Regras de negócio

1. **Só entra carta escaneada.** Não existe upload de galeria nem "adicionar por nome".
2. O OCR é acelerador, não porteira: na confirmação o usuário **pode corrigir os dígitos**, e o item é marcado `verification = 'corrigida'`.
3. Condição obrigatória: `NM | LP | MP | HP | DMG` (padrão `NM`).
4. Edição opcional: `1st | unlimited | null`.
5. Escanear a mesma impressão de novo **não duplica**: pergunta "você já tem N — adicionar mais uma?" e incrementa a quantidade.
6. Idioma é inferido do setcode (`LOB-PT005` → `PT`); a resolução no catálogo ignora o miolo de idioma e casa por `abbr + número` (`LOB` + `005`).
7. Toda escrita/edição atualiza `updated_at`; exclusão é **soft delete** (`deleted_at`) e toda consulta filtra `deleted_at IS NULL`.
8. Dinheiro sempre em **centavos inteiros** — nunca `float`.

---

## 4. Stack

| Camada | Tecnologia |
|---|---|
| Framework | Next.js (App Router) + TypeScript estrito |
| UI | Tailwind CSS + shadcn/ui, mobile-first |
| Banco | Turso (libSQL/SQLite) |
| ORM | Drizzle ORM + drizzle-kit |
| Auth | Better Auth (e-mail + senha, adapter Drizzle) |
| OCR | tesseract.js (Web Worker) |
| Deploy | Vercel Hobby + Vercel Cron |
| Catálogo | API pública YGOPRODeck v7 |
| Câmbio | AwesomeAPI (USD-BRL / EUR-BRL), sem chave |

### 4.1 Limites do free tier

| Serviço | Limite |
|---|---|
| Turso Free | 100 DBs · 5 GB · 500M leituras/mês · 10M escritas/mês |
| Vercel Hobby | 100 GB banda/mês · 2 crons/dia |
| YGOPRODeck | 20 req/s · bloqueio de 1h se exceder |
| AwesomeAPI | ~sem limite relevante para 2 req/dia |

> O Turso hoje pertence ao Supabase, mas a API libSQL e o plano free continuam válidos. Reavaliar apenas se o free tier mudar.

---

## 5. Arquitetura

```
 [Celular / PWA]
   │  getUserMedia + tesseract.js
   ▼
 [Next.js no Vercel] ── Server Actions / Route Handlers
   │
   ├──► [Turso]  cards · printings · collection_items · scans
   │             price_snapshots · fx_rates · users
   │
   └──► [Cron diário] ──► YGOPRODeck (preços das cartas do acervo)
                      └─► AwesomeAPI (câmbio)
```

**Princípio central:** o app nunca chama a API de cartas em runtime. Tudo vem do SQLite. A API só é usada por scripts/cron.

### 5.1 Estrutura de pastas

```
C:\DEV\MillenniDex
├─ docs/
│  └─ PLANEJAMENTO.md
├─ scripts/
│  ├─ catalog-seed.ts        # carga inicial do catálogo
│  ├─ catalog-incremental.ts # sincroniza só novidades
│  └─ prices-refresh.ts      # preços das cartas do acervo + câmbio
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login/page.tsx
│  │  ├─ (auth)/register/page.tsx
│  │  ├─ (app)/inicio/page.tsx
│  │  ├─ (app)/escanear/page.tsx
│  │  ├─ (app)/colecao/page.tsx
│  │  ├─ (app)/carta/[passcode]/page.tsx
│  │  ├─ (app)/ajustes/page.tsx
│  │  └─ api/cron/prices/route.ts
│  ├─ components/
│  │  ├─ scanner/  (CameraView, ScanGuide, ScanResult, ManualCodeInput)
│  │  ├─ gallery/  (CardGrid, FilterBar, SortSelect)
│  │  ├─ card/     (CardDetail, PriceBreakdown)
│  │  └─ ui/
│  ├─ lib/
│  │  ├─ scan/    (capture.ts, preprocess.ts, ocr.ts, parse.ts, resolve.ts)
│  │  ├─ pricing/ (fx.ts, average.ts, snapshot.ts)
│  │  ├─ catalog/ (queries.ts, sync.ts)
│  │  └─ auth/
│  └─ db/        (client.ts, schema.ts, migrations/)
└─ .env.example
```

---

## 6. Modelo de dados

```sql
users (
  id            TEXT PK,
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  username      TEXT UNIQUE,
  display_name  TEXT,
  created_at    TEXT
)

-- Catálogo espelhado da API (chave = passcode de 8 dígitos)
cards (
  id          TEXT PK,          -- passcode, ex. '89631139'
  name        TEXT NOT NULL,
  name_pt     TEXT,
  type        TEXT,             -- 'Normal Monster', 'Spell Card', ...
  frame_type  TEXT,
  race        TEXT,
  attribute   TEXT,
  level       INTEGER,
  atk         INTEGER,
  def         INTEGER,
  linkval     INTEGER,
  scale       INTEGER,
  archetype   TEXT,
  desc        TEXT,
  tcg_date    TEXT,
  banlist_tcg TEXT,
  image_url       TEXT,
  image_url_small TEXT,
  fetched_at  TEXT
)

-- Impressão = set + número + idioma + raridade (é o que define o preço)
printings (
  id           TEXT PK,
  card_id      TEXT NOT NULL REFERENCES cards(id),
  set_name     TEXT NOT NULL,
  set_code     TEXT NOT NULL,   -- canônico inglês: 'LOB-EN005'
  set_abbr     TEXT NOT NULL,   -- 'LOB'
  card_number  INTEGER NOT NULL,-- 5
  lang_code    TEXT,            -- 'EN', 'PT', 'DE', ...
  rarity       TEXT,
  rarity_code  TEXT,
  release_date TEXT,
  price_usd_cents INTEGER
)
CREATE INDEX idx_printings_lookup ON printings (set_abbr, card_number);
CREATE UNIQUE INDEX idx_printings_set_code ON printings (set_code);

collection_items (
  id                  TEXT PK,
  user_id             TEXT NOT NULL REFERENCES users(id),
  card_id             TEXT NOT NULL REFERENCES cards(id),
  printing_id         TEXT NOT NULL REFERENCES printings(id),
  quantity            INTEGER NOT NULL CHECK (quantity > 0),
  condition           TEXT NOT NULL,  -- NM|LP|MP|HP|DMG
  edition             TEXT,           -- 1st|unlimited
  language            TEXT,
  purchase_price_cents INTEGER,
  acquired_at         TEXT,
  notes               TEXT,
  created_at          TEXT,
  updated_at          TEXT,
  deleted_at          TEXT
)
CREATE UNIQUE INDEX idx_items_unique
  ON collection_items (user_id, printing_id, condition, COALESCE(edition,''), COALESCE(language,''));

-- Trilha de auditoria de cada scan (prova/fricção, sem imagem)
scans (
  id           TEXT PK,
  user_id      TEXT NOT NULL REFERENCES users(id),
  item_id      TEXT REFERENCES collection_items(id),
  passcode_raw TEXT,
  setcode_raw  TEXT,
  confidence   REAL,
  verification TEXT NOT NULL,   -- 'auto' | 'corrigida'
  created_at   TEXT
)

price_snapshots (
  printing_id TEXT NOT NULL REFERENCES printings(id),
  source      TEXT NOT NULL,    -- 'cardmarket' | 'tcgplayer'
  price_cents INTEGER NOT NULL,
  currency    TEXT NOT NULL,    -- 'EUR' | 'USD'
  captured_at TEXT NOT NULL,
  PRIMARY KEY (printing_id, source, captured_at)
)

fx_rates (
  pair TEXT NOT NULL,           -- 'USD/BRL' | 'EUR/BRL'
  rate REAL NOT NULL,
  date TEXT NOT NULL,
  PRIMARY KEY (pair, date)
)
```

> `decks`, `follows`, `wishlist_items` saem do MVP e ficam documentados em §12.

---

## 7. Scanner — especificação técnica

### 7.1 O que é lido

O bloco no canto inferior esquerdo da carta traz duas linhas:

```
LOB-EN005      <- setcode (identifica a impressão: set + número + idioma)
89631139       <- passcode (identifica a carta)
```

Ler os dois permite **validação cruzada**: se ambos apontam para a mesma carta, a confiança é máxima.

### 7.2 Pipeline

| Etapa | Implementação |
|---|---|
| Captura | `getUserMedia({ video: { facingMode: 'environment' } })`, moldura guia sobre o bloco de código, botão de captura, `playsinline`, lanterna via `applyConstraints` quando suportada |
| Amostragem | 3 frames consecutivos |
| Pré-processamento | crop da região → upscale 3× → grayscale → threshold adaptativo → sharpen |
| OCR | `tesseract.js` em Web Worker, `tessedit_char_whitelist = A-Z0-9-`, worker pré-carregado ao abrir a tela |
| Parse | passcode `\b\d{8}\b` · setcode `\b[A-Z]{2,5}-[A-Z]{0,2}\d{3,4}\b` |
| Consenso | votação por maioria entre os 3 frames |
| Resolução | 1º setcode exato → 2º setcode normalizado (`abbr`+`número`) → 3º passcode → 4º lista de impressões para escolher |

### 7.3 Níveis de confiança

| Cenário | Comportamento |
|---|---|
| Passcode e setcode concordam | Confirma direto, destaque no botão |
| Só um dos dois lido | Mostra o resultado, pede confirmação |
| Passcode e setcode divergem | Descarta e pede nova leitura |
| Nada legível | Abre correção manual pré-preenchida com o texto bruto |

### 7.4 Correção manual

Teclado alfanumérico abaixo da foto capturada, com o texto bruto do OCR. O usuário ajusta o que está lendo na carta física. Item salvo com `verification = 'corrigida'`.

### 7.5 Normalização de setcode

Cartas em português usam `LOB-PT005`, mas a API só lista o código inglês `LOB-EN005`. A resolução extrai `set_abbr = 'LOB'` e `card_number = 5` e busca pela combinação — nunca pelo código completo.

### 7.6 Meta de qualidade

Medir com um lote real de ~30 cartas do usuário:

- ≥ **70%** de leitura automática no primeiro toque em cartas comuns
- ≥ **50%** em holográficas/foil

Se ficar abaixo, próximas alavancas: crop mais justo, segundo passe com binarização diferente, e (opcional) fallback para OCR em nuvem.

---

## 8. Preços

### 8.1 Fontes

- `card_prices.cardmarket_price` → EUR
- `card_prices.tcgplayer_price` → USD
- `card_sets[].set_price` → preço por impressão em USD

### 8.2 Cálculo

```
preco_brl(fonte) = preco_centavos(fonte) × fx_do_dia
preco_carta     = media(preco_brl(cardmarket), preco_brl(tcgplayer))  -- ignora fonte zerada
valor_acervo    = Σ preco_carta × quantity
```

O snapshot grava **preço original + moeda + câmbio do dia**, então o histórico nunca é reescrito por variação cambial.

### 8.3 Exibição

- Home: valor total + variação 7d/30d
- Detalhe: quebra por fonte, média, valor pago e lucro/prejuízo
- Fallback: se só uma fonte tiver preço, usa ela e marca "parcial"

---

## 9. Jobs e sincronização

| Job | Frequência | O que faz |
|---|---|---|
| `catalog:seed` | uma vez | Baixa `cardinfo.php` paginado (`num`/`offset`, ~1000 por página), grava `cards` + `printings` |
| `catalog:incremental` | semanal | `checkDBVer.php`; se mudou, sincroniza apenas novidades |
| `prices:refresh` | diário (Vercel Cron) | Batches de `cardinfo.php?id=a,b,c` só para cartas presentes em coleções + `fx_rates` do dia |

Cuidados: respeitar 20 req/s (intervalo entre batches), nunca hotlinkar imagens em massa, guardar `fetched_at`.

---

## 10. Telas e rotas

| Rota | Conteúdo |
|---|---|
| `/login`, `/register` | E-mail + senha; sessão em cookie |
| `/inicio` | Nome, nº de cartas, valor total, variação, CTA **Escanear** |
| `/escanear` | Câmera → leitura → confirmação → condição/edição → confirmar posse |
| `/colecao` | Grade de cartas; filtros: set, raridade, tipo, atributo, nível, faixa de preço, data; ordenação: preço, data, nome |
| `/carta/[passcode]` | Arte, dados, banlist, sets, preço por fonte, sua cópia, editar/remover |
| `/ajustes` | Perfil, moeda, fonte de preço, sair |

Mobile-first: alvos de toque ≥ 44px, safe-area do iOS, navegação inferior com 4 itens (Início · Escanear · Coleção · Ajustes).

---

## 11. Ordem de implementação

1. Scaffold Next + Tailwind + Drizzle + Turso + Better Auth
2. Schema, migrations e `catalog:seed`
3. Login/cadastro, sessão e rotas protegidas
4. Busca por código e por nome (permite testar sem câmera)
5. Coleção: CRUD, regra de duplicidade, Home com totais
6. Galeria com filtros e ordenação
7. Motor de preço: câmbio, média, snapshots e detalhe da carta
8. Scanner: captura → OCR → resolução → confirmação → correção manual
9. Ajustes, PWA (manifest + service worker), cron de preços, polimento
10. Deploy na Vercel + teste real com as cartas do usuário

---

## 12. Backlog pós-MVP

- **v0.2** — histórico/gráfico de preço, variação do acervo, preço manual BR, export CSV, estatísticas (raridade, arquétipo, set)
- **v0.3** — wishlist, "tenho/troco", matcher de trocas, alertas de preço
- **v0.4** — perfis públicos e exploração de coleções de terceiros
- **v1.0** — decks (main/extra/side) e busca de decks da comunidade

Modelo futuro de decks:

```
decks (id, user_id, name, format, visibility)
deck_cards (deck_id, card_id, zone('main'|'extra'|'side'), qty)
follows (follower_id, following_id)
wishlist_items (id, user_id, card_id, printing_id, max_price_cents)
```

---

## 13. Critérios de aceite do MVP

- [ ] Escanear uma carta comum e ela aparecer na coleção em **menos de 8 s**
- [ ] Correção manual salva com `verification = 'corrigida'`
- [ ] Escanear a mesma impressão de novo incrementa a quantidade, sem duplicar
- [ ] Galeria filtra por set, raridade e faixa de preço
- [ ] Valor total em BRL confere com a soma (média CM+TCG × câmbio do dia)
- [ ] Nenhuma chamada à YGOPRODeck em runtime
- [ ] PWA instalável e scanner funcionando em iOS Safari e Android Chrome
- [ ] Cartas com setcode `-PT`, `-DE`, `-FR` resolvem corretamente

---

## 14. Riscos

| Risco | Impacto | Mitigação |
|---|---|---|
| OCR falha em holográfica | Alto — bloqueia o cadastro | 3 frames + votação + correção manual obrigatória na UI |
| Setcode localizado não existe no catálogo | Médio | normalização por `abbr + número` |
| Preço internacional ≠ mercado BR | Médio | exibir fonte; preço manual na v0.2 |
| Rate limit / ban da API | Alto | catálogo local, batches com intervalo, imagens sob demanda |
| Câmera bloqueada no iOS | Alto | HTTPS, `playsinline`, gesto do usuário, testes reais |
| Free tier do Turso/Vercel mudar | Baixo | SQLite padrão, migração trivial para outro provedor libSQL |
| IP da Konami | Baixo | disclaimer "não afiliado", sem logos oficiais, arte via API |

---

## 15. Glossário

| Termo | Significado |
|---|---|
| **Passcode** | Código de 8 dígitos impresso na carta; identifica a carta no catálogo |
| **Setcode** | Código de impressão (`LOB-EN005`): set + idioma + número |
| **Impressão (printing)** | Versão física específica: mesmo card em set/raridade/idioma diferente |
| **NM/LP/MP/HP/DMG** | Near Mint, Lightly Played, Moderately Played, Heavily Played, Damaged |
| **Edição** | 1ª edição ou unlimited |
| **Snapshot** | Foto do preço em uma data, com câmbio do dia |
| **Seed** | Carga inicial do catálogo |

---

*Documento vivo: atualizar sempre que uma decisão de §2 mudar.*

---

## 16. Estado da implementação (v0.1.0)

Tudo o que está abaixo foi construído, verificado com `npm run db:smoke` (22/22 PASS), `npm run typecheck`, `npm run build` e navegação por `curl` contra `next start`.

### Entregue

| Área | Situação |
|---|---|
| Auth | e-mail + senha com scrypt e sessão em cookie `md_session` (hash SHA-256 no banco); sem verificação de e-mail |
| Catálogo | 14.726 cartas / 35.498 impressões locais; nenhuma chamada à API em runtime |
| Scan | câmera traseira, guia de enquadramento, 3 frames, votação por maioria, upscale 3× + grayscale/binarização, whitelist, correção manual |
| Coleção | incremento por scan repetido, soft delete/reativação, trilha em `scans` |
| Preços | média Cardmarket+TCGPlayer em BRL, câmbio cacheado, cron diário protegido |
| Galeria | filtros por texto/set/raridade/tipo/atributo/condição/nível/faixa de preço + 5 ordenações |
| Acervo | total, custo, resultado, top 5, recentes e variação 7d/30d via `portfolio_snapshots` |
| PWA | manifest, service worker (assets estáticos), ícone, tema dark/gold, nav inferior fixa |

### Desvios conscientes do plano original

1. **Auth própria em vez de Better Auth** — evita dependência e mantém o custo zero; scrypt do `node:crypto` + cookie opaco com hash no banco.
2. **Turso/libSQL em vez de Postgres** — cabe no free tier e o SQL é praticamente o mesmo do SQLite.
3. **Cardmarket por carta, não por impressão** — a API pública não detalha preço por versão; a versão usa TCGPlayer e a média da carta usa as duas fontes.
4. **Variação do acervo por snapshots diários** — em vez de histórico de preço por carta, o cron grava o valor do acervo de cada usuário; a UI só mostra variação quando existe base real (nada é inventado).
5. **`package.json` com `"type": "module"`** — necessário para top-level await nos scripts `tsx`.
6. **Sem upload de galeria ou "adicionar por nome"** — mantido como regra de produto: entrada exclusiva por scan.

### Pendências para v0.2

- Preço manual por item (cartas sem cotação internacional).
- Exportar/importar coleção (CSV/JSON).
- Testes de OCR em aparelhos reais (iOS Safari / Android Chrome) e ajuste fino do guia.
- Fila offline para scans sem rede.