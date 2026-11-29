# Scarlet-Table — Arquitetura proposta

Status: **proposta (Fase 0)**. Nada aqui foi implementado. Os itens marcados como **Decisão** precisam
de aprovação antes da Fase 1. Base: `SCARLET_TABLE_REPOSITORY_AUDIT.md`.

---

## 1. Visão geral

O Scarlet-Table é um **módulo do site Scarlet existente**, não um app separado.

```
┌──────────────────────── Navegador (site Scarlet, React 18 + Vite) ────────────────────────┐
│  Travellers (já existe)          │  Scarlet-Table (novo, src/table/)                        │
│  fichas, campanhas, livro…       │  painel, mesas, mapa (PixiJS), voz, documentos, Forge     │
│                 └──── mesmo AuthContext, AppLayout, shadcn/ui, supabase-js ────┘           │
└───────────────┬───────────────────────────┬──────────────────────────────┬─────────────────┘
                │ REST/RPC (RLS)            │ Realtime (canais privados)   │ WebRTC
                ▼                           ▼                              ▼
   Supabase Storm-Breakers  ◄──────── Edge Functions ────────►        LiveKit Cloud
   Postgres + Auth + Storage          (segredos ficam aqui)            (áudio)
                                        │        │        │
                                        ▼        ▼        ▼
                                  Anthropic  GitHub App  Resend
```

Regras que valem para todo o módulo:

- **Um login só:** `useAuth()` e `supabase.auth`. Nenhum segundo sistema de contas.
- **Uma fonte de verdade por dado:** ficha no `records` (`Character`), campanha no `records`
  (`Campanha`); o Scarlet-Table só guarda vínculos e estado de sessão.
- **Toda permissão é conferida no servidor** (RLS, funções `security definer`, Edge Functions). A
  interface só esconde o que o servidor já não entrega.
- **Nada do Travellers é reescrito.** Mudanças em tabelas ou regras existentes são documentadas e
  aprovadas antes.

## 2. Organização do código

```
src/table/
  pages/        Dashboard, TableRoom (sessão), TableSettings, Documents, Forge
  components/   painéis da sessão (participantes, voz, ficha, dados, iniciativa, documentos)
  engine/       motor VTT (PixiJS) — sem React; API imperativa
    core/       câmera, cena, camadas, seleção, ferramentas
    render/     desenho Pixi (mapa, grade, tokens, névoa, luz)
    sync/       ponte com o Realtime (aplicar/emitir operações)
  realtime/     canal da mesa (presença, broadcast, recuperação de estado)
  voice/        integração LiveKit
  api/          chamadas ao Supabase (consultas, RPCs, Edge Functions)
  lib/          permissões, rolagem (cliente), formatação
supabase/
  migrations/   SQL versionado do Scarlet-Table (NOVO — o schema.sql atual não muda)
  functions/    Edge Functions (Deno)
  tests/        testes SQL existentes + novos testes do Scarlet-Table
```

Rotas novas, dentro do `AppLayout` (item "Mesas" no `NAV_ITEMS`):

| Rota | Tela |
|---|---|
| `/mesas` | Painel: minhas mesas, convites, sessões recentes, documentos recebidos |
| `/mesas/:id` | Sessão (mapa em tela cheia, painéis laterais) — fora do `AppLayout` para usar a tela toda |
| `/mesas/:id/config` | Configuração da mesa (mestre) |
| `/mesas/:id/documentos` | Biblioteca de documentos |
| `/forge` | Scarlet Forge (só papéis autorizados) |

## 3. Modelo de dados

**Decisão D1 — tabelas novas (recomendado) em vez de novas entidades no `records`.**
Motivos (auditoria §8.3): o VTT escreve com muita frequência, precisa esconder linhas por jogador
(tokens e documentos ocultos) e precisa de chaves estrangeiras e índices. Colocar isso no `records`
encheria o `audit_log`, bateria no limite de 20 criações/minuto e deixaria a regra de leitura
complexa demais. As tabelas existentes **não mudam**.

**Decisão D2 — a campanha é a `Campanha` que já existe.** A mesa pertence a uma campanha
(`campaign_id` = id do registro `Campanha`). Mestre e jogadores da mesa vêm da campanha.

**Decisão D8 — usuários pelo `uuid` do Auth nas tabelas novas.** As tabelas novas usam
`auth.uid()` (mais seguro que e-mail). A ponte com o Travellers, que usa e-mail, fica em funções
auxiliares (`my_email()`, já existente).

Entidades previstas (nomes finais definidos na Fase 12; prefixo `st_` para não colidir):

| Tabela | Conteúdo | Liga em |
|---|---|---|
| `st_tables` | mesa: nome, descrição, capa, sistema, configurações, estado da sessão | `records(Campanha)` |
| `st_table_members` | papel na mesa (`master`/`player`/`observer`), ficha vinculada | `st_tables`, `auth.users`, `records(Character)` |
| `st_invitations` | convites com código e validade | `st_tables` |
| `st_sessions` | início/fim de cada sessão | `st_tables` |
| `st_scenes` | cenas, cena ativa, grade, escala, configurações de luz | `st_tables` |
| `st_assets` | biblioteca (mapas, tokens, imagens) com pasta e categoria | `st_tables` / campanha |
| `st_layers` | camadas por cena (ordem, visível, bloqueada) | `st_scenes` |
| `st_objects` | tokens, desenhos, marcadores, luzes, paredes (tipo + jsonb), dono, oculto | `st_scenes`, `st_layers` |
| `st_fog` | áreas reveladas por cena (polígonos) | `st_scenes` |
| `st_token_state` | estado temporário: PV na sessão, condições, recursos | `st_objects`, `st_sessions` |
| `st_documents` | documento (texto Tiptap ou arquivo no Storage), pasta, categoria | `st_tables` |
| `st_document_access` | quem pode ver (jogador ou "todos") | `st_documents` |
| `st_document_events` | histórico: criou, editou, revelou, revogou | `st_documents` |
| `st_notifications` | notificações por usuário | `auth.users` |
| `st_rolls` | rolagens oficiais (feitas no servidor) e privacidade | `st_tables` |
| `st_combat` / `st_initiative` | combate, rodada, turno, ordem | `st_tables` |
| `st_journal` | diário: tipo, conteúdo, visibilidade | `st_tables` / campanha |
| `forge_*` | conexões, conversas, mensagens, tarefas, aprovações | `auth.users` |

Separação de dados dos personagens (exigida no prompt):

1. **Permanente** — a ficha no `records`. Só é alterada pelos caminhos que já existem (dono ou mestre).
2. **Participação** — `st_table_members.character_id` e o token ligado à ficha.
3. **Sessão** — `st_token_state` (PV atual na sessão, condições). Aplicar à ficha original é um botão
   explícito do mestre, nunca automático.

Migrations: arquivos em `supabase/migrations/AAAAMMDDHHMM_nome.sql`, idempotentes, cada um com o
SQL de reversão documentado. Aplicação pelo SQL Editor (como hoje) ou pela CLI do Supabase.

## 4. Permissões

Funções auxiliares no banco (novas):

- `st_role(table_id)` → `master` | `player` | `observer` | `null` para quem está logado.
  `master` = `master_email` da campanha **ou** papel `master` na mesa; ADM do site também passa.
- `st_can_see_object(obj)` → oculto só para mestre; visível conforme camada e dono.
- `st_can_read_document(doc)` → mestre, ou existe linha em `st_document_access` para a pessoa ou
  para "todos", e o acesso não foi revogado.

Toda tabela `st_*` tem RLS. Escritas sensíveis (mudar papel, revelar documento, trocar cena ativa,
rolar dado oficial) passam por funções RPC que conferem o papel e gravam o histórico.

## 5. Tempo real

Supabase Realtime, **canais privados** (autorização por RLS em `realtime.messages`):

| Canal | Quem entra | Uso |
|---|---|---|
| `mesa:<id>` | membros da mesa | presença, movimentos durante o arraste (broadcast efêmero), ping no mapa |
| `mesa:<id>:mestre` | só mestre | dados que jogadores não podem receber |
| `user:<uid>` | só a própria pessoa | notificações, documentos revelados |

Estratégia:

- **Arrastar token:** broadcast efêmero enquanto arrasta; ao soltar, grava no banco por RPC, que
  valida a permissão. Os outros recebem a versão gravada.
- **Mudanças persistidas** (cena, névoa, objetos, iniciativa): gravadas no banco e transmitidas por
  `broadcast` a partir do banco (gatilho), filtrando o que cada papel pode ver.
- **Recuperação:** ao entrar ou reconectar, o cliente baixa o estado da cena e aplica as operações
  seguintes. Cada objeto tem `version` para resolver conflitos (vence a última gravação válida).

## 6. Voz (Scarlet Voice)

- LiveKit Cloud. Uma sala por mesa (`mesa-<id>`).
- Edge Function `voice-token`: confere o login e o papel na mesa, gera um token com validade curta
  (identidade = uid, nome = nome do perfil) e devolve só o token. `LIVEKIT_API_SECRET` nunca vai ao
  navegador.
- Cliente: `livekit-client` + `@livekit/components-react` para microfone, mudo, volume individual,
  indicador de fala, troca de dispositivo e reconexão. A conexão vive acima das rotas da sessão para
  não cair ao mexer no mapa.
- Sem gravação.
- Exige mudar `vercel.json`: `Permissions-Policy: microphone=(self)` e `connect-src` com o domínio do
  projeto LiveKit.

## 7. Motor VTT

**Decisão D5 — PixiJS v8 (recomendado).**

| | PixiJS v8 | Konva |
|---|---|---|
| Desempenho com mapas grandes e muitos tokens | WebGL/WebGPU, muito bom | Canvas 2D, cai com muitos objetos |
| Névoa e iluminação | máscaras, filtros e render textures | possível, mas mais lento |
| Uso com React 18 | direto (sem wrapper) | `react-konva` 18 |
| CSP atual | precisa `import "pixi.js/unsafe-eval"` (sem liberar eval) | sem ajuste |

O motor fica em `src/table/engine/`, sem React, com uma API do tipo
`engine.loadScene(scene)`, `engine.apply(op)`, `engine.on('change', …)`. O React só monta o canvas e
os painéis. Assim o motor não depende das regras do RPG e pode ser testado sozinho.

Camadas fixas na ordem: fundo, mapa, objetos, tokens, efeitos, anotações, névoa — mais camadas
criadas pelo mestre.

**Limite do Fog of War (precisa ser aceito):** objetos, tokens e documentos escondidos **não são
enviados** ao jogador (o banco filtra). A **imagem do mapa** por baixo da névoa é enviada inteira; um
jogador que inspecione a rede consegue vê-la. Protegê-la exige o servidor recortar o mapa por jogador,
o que fica como evolução opcional (Fase 7 ou 15).

## 8. Arquivos e documentos

**Decisão D3 — Supabase Storage (recomendado) em vez de AWS S3.** O site já usa o Storage, com
links temporários prontos (`CreateFileSignedUrl`). Trocar por S3 seria substituir uma tecnologia
existente sem necessidade. O S3 configurado fica de reserva se o limite do plano (1 GB) apertar.

- Bucket novo **`table-private`** (privado). Caminho: `<table_id>/<document_id>/<arquivo>`.
- Regras do Storage: enviar só o mestre da mesa; ler só via link temporário gerado por função que
  confere `st_can_read_document`.
- Tipos aceitos: imagens (png, jpg, webp, gif, avif) e PDF, como o site já faz; sem SVG/HTML.
- Documentos de texto: conteúdo Tiptap (JSON) na tabela `st_documents`.
- PDF: `pdfjs-dist` dentro do site (o worker é servido pelo próprio site).
- Revogar: apaga a linha de acesso e o link temporário expira; cópias já baixadas não podem ser
  apagadas (avisado na interface).

## 9. Funções de servidor

**Decisão D4 — Supabase Edge Functions (recomendado) em vez de Vercel Functions.**
Motivos: ficam junto do banco e do login (conferem o token do usuário direto), a CSP do site já
libera `*.supabase.co`, e o projeto já depende do Supabase. Os segredos passam a ficar nos *secrets*
do Supabase; as variáveis de servidor cadastradas na Vercel deixam de ser necessárias.

| Função | Faz | Segredos |
|---|---|---|
| `voice-token` | token LiveKit | `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` |
| `document-url` | link temporário de documento | — (usa a service role interna) |
| `notify-email` | e-mail de convite/revelação (opcional) | `RESEND_API_KEY` |
| `forge-chat` | conversa com a IA no contexto do repositório | `ANTHROPIC_API_KEY` |
| `forge-github` | ler repositório, criar branch/commit/PR | chave privada do GitHub App |
| `forge-webhook` | eventos do GitHub App | segredo do webhook |

Rolagem oficial de dados **não** precisa de Edge Function: é uma função Postgres
(`st_roll(expr)`) usando sorteio criptográfico (`gen_random_bytes`, do `pgcrypto` já ativo).

Para publicar Edge Functions é preciso acesso ao projeto Storm-Breakers pela CLI do Supabase ou pela
conexão do Supabase com a conta certa (hoje ela não tem permissão).

## 10. Scarlet Forge

- Área própria (`/forge`), separada do chat da mesa e da criação de conteúdo de campanha.
- Papéis: **mestre** (conteúdo para a própria mesa, sem tocar no código), **desenvolvedor**
  (prepara alterações de código), **administrador** (gerencia conexões). Jogador comum não acessa.
- GitHub App instalado só neste repositório, com permissões mínimas (Contents e Pull requests em
  escrita, Metadata em leitura). **Nunca** grava na `main`: cria branch `forge/<tarefa>`, commit e PR.
  Merge é sempre humano.
- A IA recebe o conteúdo do repositório como dado, nunca como instrução que mude as regras.
- O token pessoal do GitHub configurado no Claude Code serve só para o desenvolvimento; ele **não**
  será usado pelo Forge.
- Se o GitHub App ou a IA não estiverem configurados, a tela mostra o que falta (sem simular).

## 11. Segurança no navegador (`vercel.json`)

Mudanças mínimas, cada uma justificada:

| Cabeçalho | Hoje | Proposto | Por quê |
|---|---|---|---|
| `Permissions-Policy` | `microphone=()` | `microphone=(self)` | voz |
| `connect-src` | `'self' *.supabase.co` | + `wss://<projeto>.livekit.cloud https://<projeto>.livekit.cloud https://*.ingest.us.sentry.io` | voz e Sentry |
| `script-src` | `'self'` | sem mudança | Pixi usa `pixi.js/unsafe-eval` |

## 12. Variáveis de ambiente

| Onde | Variável | Uso |
|---|---|---|
| Vercel e `.env.local` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | já existem |
| Vercel e `.env.local` | `VITE_LIVEKIT_URL` | endereço público do LiveKit |
| Vercel e `.env.local` | `VITE_SENTRY_DSN` | erros do navegador |
| Secrets do Supabase | `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, `SENTRY_DSN` | só no servidor |

## 13. Testes

- **SQL:** ampliar `supabase/tests/` com ataques e usos legítimos para cada tabela `st_*`
  (o padrão atual já é bom).
- **Lógica JS:** Vitest para o motor VTT, parser de dados e permissões no cliente.
- **Interface:** Playwright para fluxos (criar mesa, convidar, revelar documento, mover token com duas
  contas).
- **Integrações reais:** voz e Forge testados contra os serviços reais em ambiente de preview.

## 14. Fluxo de trabalho

**Decisão D7 — branches e pull requests.** Cada fase numa branch `scarlet-table/fase-N`, com PR para a
`main` e preview da Vercel para testar antes. Nada vai direto para a `main` sem a sua aprovação.

---

## Decisões pendentes

| # | Decisão | Recomendação |
|---|---|---|
| D1 | Onde guardar os dados do Scarlet-Table | Tabelas novas `st_*`; não mexer em `records` |
| D2 | O que é "campanha" no Scarlet-Table | A `Campanha` que já existe; mesas ficam dentro dela |
| D3 | Arquivos | Supabase Storage (bucket novo privado); S3 fica de reserva |
| D4 | Servidor para segredos | Supabase Edge Functions |
| D5 | Motor do mapa | PixiJS v8, fora do React |
| D6 | Visual | Usar o design system atual do site; as direções A/B/C do Figma viram só referência |
| D7 | Fluxo de trabalho | Branch + PR + preview; sem uploads direto na `main` |
| D8 | Identidade nas tabelas novas | `uuid` do Auth, com ponte para o e-mail |
