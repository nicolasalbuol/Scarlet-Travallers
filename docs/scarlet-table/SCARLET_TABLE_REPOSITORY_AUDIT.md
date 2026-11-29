# Scarlet-Table — Auditoria do repositório (Fase 0)

Data: 29/11/2026 · Repositório: `nicolasalbuol/Scarlet-Travallers` · Branch lida: `main` (commit `b9bb5e7`)
Escopo: somente leitura. Nada foi instalado, alterado ou enviado ao repositório nesta fase.

Como foi feito: cópia local do repositório (`git clone`), leitura do código, do banco (`supabase/*.sql`),
da configuração de hospedagem e do histórico; consulta ao GitHub (PRs e issues); e testes de leitura
no Supabase de produção usando só a chave pública (sem login, sem escrita).

---

## 1. Arquitetura encontrada

O Scarlet hoje é **um único site**, o Scarlet Travellers: uma SPA em React servida pela Vercel, sem
servidor próprio. Todo o "backend" é o **Supabase** (Postgres + Auth + Storage), e toda a segurança
está **dentro do banco** (RLS, gatilhos e funções `security definer`).

```
Navegador (React SPA, Vite)
   │  supabase-js (chave pública)
   ▼
Supabase "Storm-Breakers" (gyvkmxpyxbjhstzfqnbp, us-east-2)
   ├─ Auth: e-mail/senha + Google
   ├─ Postgres: profiles, records (jsonb), audit_log, rate_events
   │    └─ RLS + gatilho guard_records + funções RPC
   └─ Storage: buckets "uploads" (público) e "private"
```

Pontos centrais:

- **Origem Base44.** O site foi gerado no Base44 e depois migrado para o Supabase. O arquivo
  `src/api/base44Client.js` é uma camada de compatibilidade: o código chama `base44.entities.X.*`,
  e por baixo tudo vai para o Supabase.
- **Uma tabela para tudo.** Fichas, campanhas, livros, conteúdo do construtor e "passados" ficam na
  tabela `records`, com uma coluna `entity` (`Character`, `Campanha`, `Book`, `BuilderContent`,
  `Passado`, `AppSettings`) e os dados em `data jsonb`.
- **Identidade por e-mail.** O dono de um registro é `records.created_by` (texto com o e-mail). As
  regras comparam `lower(created_by)` com o e-mail do token (`my_email()`). Os perfis usam o `uuid` do
  Auth (`profiles.id`).
- **Papéis:** `profiles.role` = `user` ou `admin`. O "mestre" não é um papel global: é o
  `master_email` de cada campanha.
- **Não existe servidor de aplicação.** Não há pasta `api/` (Vercel Functions) nem Supabase Edge
  Functions no repositório. Não há nenhum ponto onde guardar segredos hoje.

## 2. Tecnologias existentes

| Área | Tecnologia | Versão (package.json) |
|---|---|---|
| Linguagem | JavaScript (JSX); 1 arquivo TS (`src/utils/index.ts`) | — |
| Framework | React | ^18.2.0 |
| Build | Vite + @vitejs/plugin-react | ^6.1.0 |
| Rotas | react-router-dom | ^6.26.0 |
| Dados no cliente | @tanstack/react-query | ^5.84.1 |
| Backend | @supabase/supabase-js | ^2.45.4 |
| UI | shadcn/ui (estilo new-york) + Radix UI + Tailwind CSS 3 | tailwind ^3.4.17 |
| Animação | framer-motion | ^11.16.4 |
| Ícones | lucide-react | ^0.475.0 |
| Formulários | react-hook-form | ^7.54.2 |
| Notificações | sonner + toast do shadcn | — |
| Arrastar e soltar | @hello-pangea/dnd | ^17.0.0 |
| Gráficos | recharts | ^2.15.4 |
| Lint | ESLint 9 | — |
| Hospedagem | Vercel (produção) e Netlify (também ligado ao repositório: gera previews dos PRs) | — |

Não existem hoje: tempo real, voz, motor de mapas, editor de texto rico, leitor de PDF próprio
(o `PdfViewer` usa `<iframe>`), envio de e-mail, IA, Sentry, testes de interface.

## 3. Estrutura do projeto

```
index.html, public/theme-init.js   tema aplicado antes de carregar (CSP proíbe script embutido)
vercel.json                        rotas SPA + cabeçalhos de segurança (CSP, HSTS, Permissions-Policy)
netlify.toml                       mesmos cabeçalhos para o Netlify (ligado ao repositório; gera previews dos PRs)
download                           ⚠ é o .gitignore com o nome errado (ver Riscos)
env.example                        VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
supabase/schema.sql                banco inteiro (idempotente, colado no SQL Editor)
supabase/audit_log.sql             log de auditoria com reversão
supabase/tests/                    testes de segurança SQL num Postgres local (run.sh)
src/
  main.jsx, App.jsx                entrada e rotas
  api/supabase.js                  cliente Supabase (URL e chave pública com valor padrão no código)
  api/base44Client.js              camada de compatibilidade (entidades, auth, upload, RPCs)
  lib/                             regras do jogo (atributos, perícias, magias, vínculos, dados),
                                   AuthContext, tema, campanhas, versão
  pages/                           13 páginas (Home, Fichas, Ficha, Construtor, Campanhas, Mestre, ADM…)
  components/ui/                   50 componentes shadcn/ui (design system)
  components/fx/                   efeitos visuais da marca (Sigil, ScarletField, RiftTransition…)
  components/{sheet,builder,campaigns,characters,dice,books,admin,layout}/
```

**Rotas atuais** (`src/App.jsx`):

| Rota | Página | Observação |
|---|---|---|
| `/` | Home | dentro do `AppLayout` |
| `/characters`, `/character/:id` | Fichas e ficha | dentro do `AppLayout` |
| `/character/new` | Construtor | tela cheia |
| `/campaigns`, `/campaigns/:id` | Campanhas | dentro do `AppLayout` |
| `/book`, `/magias` | Livro e magias | dentro do `AppLayout` |
| `/mestre` | Área do Mestre | trava de tela por senha (hash SHA-256 no código) |
| `/profile` | Perfil | dentro do `AppLayout` |
| `/admin` | ADM | só `role = admin` |
| `/shared/:token` | Ficha compartilhada | funciona sem login |

Todas, menos `/shared/*`, exigem login (o `App.jsx` mostra o `Login` se não houver usuário).
A navegação fica em `src/components/layout/AppLayout.jsx` (lista `NAV_ITEMS`, barra lateral no
desktop e barra inferior no celular).

## 4. Estado do Scarlet Travellers

### 4.1 Fichas (`entity = 'Character'`)
- **Cadastro:** pelo Construtor (`/character/new`), que monta e grava um objeto completo; ou criação
  rápida em `/characters`; ou importação do site antigo (ADM, `ImportOldCharacters`).
- **Armazenamento:** uma linha em `records` com tudo dentro de `data`. Campos principais:
  `name, origin, passado, race, race_advantage, race_disadvantage, char_class, power_technique,
  elemental_bond, vinculos[], level, alignment, mental_state, age, rank, deslocamento, lore, lore_image,
  attributes{FOR,DES,CON,INT,SAB,CAR}, skills[], abilities[], inventory, ca_physical, ca_magical,
  pv{total,current,temp}, pe{…}, ps{…}`, além de `exp, inspiration_points, exhaustion, despair_hope`
  e os tokens `share_token` / `edit_token`.
- **Atributos:** seis (FOR, DES, CON, INT, SAB, CAR). Perícias com `attribute`, `training`, `bonus`.
- **Inventário e habilidades:** listas dentro do jsonb (`inventory`, `abilities`), sem tabela própria.
- **Imagem:** `lore_image` (URL do bucket público `uploads`).
- **Quem vê/edita:** o dono, o ADM e o mestre de uma campanha em que **o próprio dono** colocou a ficha
  (`masters_character()`). Link público só de leitura (`character_by_token`) e link de edição
  (`character_for_edit` / `update_character_with_token`).

### 4.2 Campanhas (`entity = 'Campanha'`)
- Campos: `title, description, cover_image, master_email, invite_code, members[]` e, nas campanhas do
  ADM, arquivos privados (`file_uri` no bucket `private`).
- `members[]` = `{ user_email, user_name, character_id, character_name, joined_date }`, guardado
  **dentro do jsonb da campanha**.
- Entrar: `join_campaign(code)` (RPC no servidor, com limite de 10 erros a cada 10 min). Sair:
  `leave_campaign(id)`.
- O gatilho `guard_records` garante: só o mestre edita a campanha; o participante só mexe na própria
  linha; só o dono da ficha pode colocá-la numa campanha; ninguém troca o dono de um registro;
  registros de até 2 MB; no máximo 20 registros novos por minuto por conta.

### 4.3 Dados (rolagens)
- `src/lib/diceRoller.js` e `RollingsTab.jsx` usam `Math.random()` **no navegador**. Não há rolagem
  oficial no servidor nem histórico compartilhado.

### 4.4 APIs existentes
Só funções do Postgres chamadas por RPC: `merge_record`, `character_by_token`, `character_for_edit`,
`update_character_with_token`, `join_campaign`, `leave_campaign`, `revert_audit`,
`masters_character`, `is_admin`, `my_email`, `is_campaign_member`.

### 4.5 Permissões implementadas
RLS em `profiles`, `records`, `audit_log`, `rate_events` e `storage.objects`. Testes de ataque e de uso
legítimo em `supabase/tests/` (rodam num Postgres local).

## 5. Infraestrutura disponível

| Serviço | Situação | Observação |
|---|---|---|
| Supabase Storm-Breakers | ✅ em produção | Conferido ao vivo com a chave pública: as tabelas e permissões batem com o `schema.sql` (anônimo não lê nada; `rate_events` e `join_campaign` negados ao anônimo). |
| Supabase Realtime | ✅ disponível, sem uso | Conexão testada no projeto. |
| Supabase Storage | ✅ em uso | `uploads` (público, só imagens para jogadores) e `private` (só ADM). Limite de 50 MB por arquivo. |
| Vercel | ✅ em produção | Site responde (HTTP 200). Faz deploy direto da `main`. |
| LiveKit Cloud | ✅ chave criada e testada | Ainda não usado pelo site. |
| Anthropic | ✅ chave testada | Ainda não usado. |
| AWS S3 | ✅ bucket e usuário testados | Ainda não usado. Ver decisão D3 na arquitetura. |
| Resend | ✅ chave válida | Sem domínio próprio verificado: só envia para o e-mail da conta. |
| Sentry | ✅ dois projetos recebendo eventos | Ainda não instalado no site. |
| GitHub | ✅ acesso de leitura confirmado | Repositório público, só a branch `main`, 53 commits, nenhum PR, nenhuma issue. |

**Não foi possível** listar tabelas, Edge Functions ou alertas de segurança do Storm-Breakers pelo
painel: a conexão do Supabase usada aqui está ligada a outra conta e recebeu "sem permissão". A auditoria
do banco foi feita pelo `schema.sql` e pelos testes de leitura acima.

## 6. Serviços reutilizáveis

- **Autenticação:** `AuthContext` (`useAuth()`), login por e-mail/senha e Google, recuperação de senha.
  O Scarlet-Table deve usar exatamente isso.
- **Perfil do usuário:** `base44.auth.me()` devolve `id, email, full_name, role, avatar_url`.
- **Campanhas:** `Campanha` + `join_campaign` / `leave_campaign` + `src/lib/campaigns.js`
  (`isMaster`, `memberOf`, `canAccess`, `inviteLink`, `generateInviteCode`).
- **Fichas:** entidade `Character`, componentes de `src/components/sheet/*` (atributos, perícias,
  pontos vitais, inventário) para mostrar a ficha dentro da mesa.
- **Arquivos:** `UploadFile`, `UploadPrivateFile`, `CreateFileSignedUrl` (links temporários).
- **Auditoria:** `audit_log` + `AuditLogPanel` (modelo para o histórico de revelações).
- **Design system:** shadcn/ui em `components/ui`, tokens em `src/index.css` (matiz `--h`, 7 paletas,
  escuro como padrão), fontes Cinzel / Cormorant Garamond / Inter / JetBrains Mono, efeitos em
  `components/fx`, `AppLayout`.
- **Rolagem:** `DiceRollModal` e `CritFx` (visual reaproveitável; a lógica precisa ir para o servidor).

## 7. Dependências necessárias (a instalar só a partir da Fase 1, com autorização)

O site usa **React 18**. Isso limita algumas versões:

| Pacote | Uso | Compatível com React 18? |
|---|---|---|
| `pixi.js` v8 | motor do mapa | ✅ (não depende do React). Com a CSP atual é preciso `import "pixi.js/unsafe-eval"` antes de iniciar (o nome engana: ele **evita** o eval). |
| `@pixi/react` v8 | — | ❌ exige React 19. Não usar: o motor fica fora do React. |
| `react-konva` v19 | — | ❌ exige React 19. Se Konva for escolhido, seria a linha 18. |
| `livekit-client`, `@livekit/components-react` | voz | ✅ |
| `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit` v3 | documentos e diário | ✅ |
| `pdfjs-dist` | leitor de PDF dentro do site | ✅ (o worker precisa ser servido pelo próprio site, a CSP já permite `worker-src 'self' blob:`) |
| `@sentry/react` | erros do navegador | ✅ |
| `livekit-server-sdk`, `@anthropic-ai/sdk`, `resend`, `@sentry/node` | **servidor** | Não vão para o site; vão para as funções de servidor (ver arquitetura). |
| `@aws-sdk/*` | arquivos | Só se a decisão D3 escolher S3. |
| `socket.io` | — | Já descartado: substituído pelo Supabase Realtime. |
| Testes: `vitest`, `@playwright/test` | testes | ✅ |

Os pacotes instalados antes desta fase ficaram numa pasta fora do repositório
(`Documents/Scarlet-Travellers`) e com React 19; eles **não** estão no projeto e não serão copiados
como estão.

## 8. Limitações encontradas

1. **Sem lugar para segredos.** Voz (token LiveKit), IA (Anthropic), GitHub App e e-mail precisam de um
   servidor. Hoje não existe nenhum.
2. **A CSP e a Permissions-Policy bloqueiam o que o Scarlet-Table precisa:** `microphone=()` impede a
   voz; `connect-src` só libera `*.supabase.co`, então LiveKit e Sentry seriam bloqueados.
3. **`records` não serve para o VTT.** Cada movimento de token geraria uma linha no `audit_log`, bateria
   no limite de 20 criações por minuto, e a regra de leitura por `entity` não consegue esconder tokens
   ou documentos por jogador com eficiência.
4. **Participação mora no jsonb da campanha.** Não há chave estrangeira nem índice por jogador; consultas
   "minhas mesas" precisam varrer as campanhas.
5. **Identidade por e-mail.** Se alguém trocar o e-mail da conta, perde a posse das fichas e campanhas.
6. **Imagens de jogador são públicas para sempre** (bucket `uploads`). Documentos secretos não podem
   usar esse caminho.
7. **Fog of War tem limite físico:** se a imagem inteira do mapa vai para o navegador, um jogador
   técnico consegue vê-la. Tokens, objetos e documentos ocultos podem ser realmente escondidos pelo
   banco; a imagem por baixo da névoa só fica protegida se o servidor recortar o mapa (custo alto).
8. **Rolagens são feitas no navegador** e podem ser manipuladas.
9. **Sem testes de interface nem de lógica JS**; só os testes SQL locais.
10. **Não consegui ver o painel do Storm-Breakers** (plano, uso, alertas, funções) por falta de permissão
    na conexão do Supabase.

## 9. Riscos de integração

| # | Risco | Impacto | Mitigação |
|---|---|---|---|
| R1 | **Não há `.gitignore` de verdade** (o arquivo se chama `download`). Um `.env` com chaves pode ir para o GitHub, e o repositório é **público**. | Alto | Renomear para `.gitignore` na Fase 1. |
| R2 | **Tudo vai direto para a `main`**, por upload no site do GitHub, e a Vercel publica a `main` na hora. | Alto | Trabalhar em branches + PR + preview da Vercel. |
| R3 | Mudanças no `schema.sql` afetam o Travellers em produção. | Alto | Só tabelas novas e funções novas; `records`, `profiles` e regras atuais não mudam. Testes SQL antes de aplicar. |
| R4 | Abrir a CSP demais para a voz e os mapas. | Médio | Liberar só os domínios exatos (LiveKit do projeto, ingest do Sentry) e `microphone=(self)`. |
| R5 | Limites do plano grátis (Realtime, Storage 1 GB, Edge Functions). | Médio | Medir na Fase 6; o mapa manda movimentos efêmeros por broadcast e grava só a posição final. |
| R6 | Repositório público + Scarlet Forge com permissão de escrita. | Alto | GitHub App só com branches/PRs, sem merge, aprovação humana. |
| R7 | Direções visuais do Figma (pasta Scarlet-Table) foram feitas para um produto independente e conflitam com "reutilizar o design system". | Baixo | Decisão D6. |
| R8 | Chaves que passaram pelo chat (LiveKit, Anthropic, AWS, Resend, GitHub) seguem ativas. | Médio | Decisão do dono; registrado aqui. |
| R9 | As variáveis `VITE_SUPABASE_*` da Vercel têm prioridade sobre o endereço escrito no código. Em 29/11/2026 a produção ficou fora do ar por ter `VITE_SUPABASE_URL` de outro projeto com a key do Storm-Breakers (corrigido no mesmo dia). | Alto | URL e key sempre do mesmo projeto; conferir o build publicado depois de mudar variáveis. |

## 10. Plano técnico de implementação

Resumo (detalhes em `SCARLET_TABLE_ARCHITECTURE.md` e `SCARLET_TABLE_IMPLEMENTATION_ROADMAP.md`):

1. O Scarlet-Table entra **neste repositório** como um módulo (`src/table/`), com rotas `/mesas/*`
   dentro do `AppLayout`, usando o mesmo login, o mesmo perfil e o mesmo design system.
2. **Campanhas não são duplicadas:** a campanha do Scarlet-Table é a `Campanha` que já existe. Mesas,
   cenas, tokens, documentos etc. ficam em **tabelas novas** ligadas ao id da campanha.
3. **Fichas não são duplicadas:** a mesa guarda só o vínculo (id da ficha) e o estado temporário da
   sessão; a ficha continua no `records`.
4. **Tempo real:** Supabase Realtime com canais privados por mesa.
5. **Servidor:** Supabase Edge Functions para tudo que usa segredo (LiveKit, IA, GitHub, e-mail).
6. **Mapa:** PixiJS v8 como motor, fora do React.
7. Uma fase por vez, cada uma com testes, começando por: corrigir `.gitignore`, criar o fluxo de
   branches e a base do módulo (Fase 1).

Antes da Fase 1, há **8 decisões** para o dono do projeto aprovar, listadas em
`SCARLET_TABLE_ARCHITECTURE.md` → "Decisões pendentes".
