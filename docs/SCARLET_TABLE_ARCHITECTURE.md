# Scarlet-Table — arquitetura

Expansão dentro do próprio site. Mesmo login, mesmo banco (Storm-Breakers), mesmo design system.
Decisões e motivos: `docs/DECISIONS.md`.

## Mapa

```
Navegador (React 18 + Vite)
  /table                                lobby: campanhas, sessões, avisos, documentos recebidos
  /table/:campaignId                    central da campanha: sessões, canais, documentos, mapas
  /table/:campaignId/session/:sessionId modo sessão: mapa + ficha + chat + chamada + docs
        │ supabase-js (RLS)       │ Realtime (canais privados)     │ WebRTC
        ▼                         ▼                                ▼
  Supabase Storm-Breakers  ◄─── /api (Vercel Functions) ───►  LiveKit (projeto "scarlet-table")
  Postgres + Auth + Storage      /api/livekit/token
```

## Código

```
src/features/scarlet-table/
  pages/        Lobby, CampaignTable, SessionMode
  sessions/ chat/ calls/ vtt/ documents/ initiative/   (cada pasta só quando a fase chegar)
  lib/          permissões na interface, formatação
api/livekit/token.js                    função de servidor (Node), única com segredo
supabase/migrations/                    uma migration por fase, incremental
supabase/tests/                         testes SQL (PGlite) no padrão dos existentes
```

PixiJS e LiveKit só carregam nas rotas que usam (import dinâmico).

## Dados

- **Campanha = mesa.** Tudo novo aponta para o `id` do registro `Campanha` em `records`.
- **Ficha = `records` (`Character`).** Token e ficha compacta guardam só o `id` da ficha; ler e editar passa
  pelo caminho que já existe (dono ou mestre, regras do Travellers).
- Tabelas novas com prefixo `table_` (ex.: `table_sessions`), usuários pelo `uuid` do login.
- Papel na campanha calculado no banco por uma função (`table_role(campaign)`):
  - `master`: `master_email` da campanha;
  - `comaster` / `spectator`: concedidos pelo mestre numa tabela própria;
  - `player`: está em `members[]` da campanha;
  - ADM do site **não** ganha acesso automático a chats privados nem documentos.
- Cada fase cria só as tabelas que usa.

## Segurança

- RLS em toda tabela nova, negando por padrão; escrita sensível por RPC `security definer` com `search_path` fixo.
- Realtime: canais privados; a permissão vem do banco, não do nome do canal.
- Documentos: bucket privado próprio; a variante de cada jogador é uma linha com permissão própria. O
  navegador só recebe o que a pessoa pode ver. Links assinados curtos.
- `/api/livekit/token`: confere o login do Supabase, pergunta ao banco (com o token do próprio usuário) se ele
  pode entrar na sala, decide a identidade no servidor e devolve um token curto. Limite por `rate_events`.
- `vercel.json`: `/api/*` fora do rewrite da SPA; CSP e `Permissions-Policy` liberam só o domínio do LiveKit,
  microfone, câmera e tela, quando a fase de chamadas chegar.
- Limite real da neblina: imagem do mapa enviada inteira pode ser inspecionada. Tokens, anotações e
  documentos ocultos não saem do banco para quem não pode ver.

## Variáveis

| Onde | Nome |
|---|---|
| Vercel + `.env.local` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (já existem), `VITE_LIVEKIT_URL` |
| Só servidor (Vercel) | `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` |
