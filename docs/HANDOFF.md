# Handoff — Scarlet-Table

Atualizado: 03/12/2026, fim das Fases 01 e 02.

## Onde está
- Branch local `feature/scarlet-table` (não enviada ao GitHub). `main` = site original.
- Banco Storm-Breakers limpo: nenhuma tabela da tentativa anterior.
- Feito: auditoria (`docs/FEATURE_MATRIX.md`), arquitetura (`docs/SCARLET_TABLE_ARCHITECTURE.md`),
  decisões (`docs/DECISIONS.md`), `CLAUDE.md`, `.gitignore` corrigido.

## Bloqueios
1. **Login com Google em produção dá "OAuth state parameter missing"** e o login por e-mail está desligado.
   Ninguém entra no site. Precisa da configuração ou dos logs de Auth do Supabase (dono, ou o Supabase MCP
   conectado à conta dona do Storm-Breakers).
2. Supabase MCP sem acesso ao Storm-Breakers: migrations vão como SQL para o dono colar.
3. Variáveis do LiveKit (`VITE_LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) ainda não estão na Vercel.

## Próximo
Fase 03 (identidade visual) + Fase 04 (lobby e sessões): rota `/table`, item no menu, botão "Entrar na Mesa"
na campanha, primeira migration (`table_sessions` + `table_role`), testes PGlite/Vitest/Playwright.
