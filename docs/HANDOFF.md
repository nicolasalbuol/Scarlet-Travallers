# Handoff — Scarlet-Table

Atualizado: 03/12/2026, fim das Fases 03 e 04.

## Onde está
- Branch local `feature/scarlet-table` (não enviada ao GitHub). `main` = site original.
- Fases 01–02: auditoria (`docs/FEATURE_MATRIX.md`), arquitetura, decisões, `CLAUDE.md`, `.gitignore`.
- Fase 03 (identidade): cabeçalho da Mesa com o `Sigil` e o `ScrambleText` do site; cores, fontes e
  componentes do design system existente.
- Fase 04 (lobby e sessões):
  - menu **Mesa** → `/table` (sessão em andamento, próximas sessões, suas mesas com papel e ficha);
  - `/table/:campaignId` (agendadas, em andamento, histórico; presença Vou/Talvez/Não vou; mestre cria sessão);
  - `/table/:campaignId/session/:sessionId` (mestre inicia, pausa, retoma, encerra, edita e escreve o diário;
    jogador lê o diário e confirma presença; participantes da campanha com a ficha vinculada);
  - botão **Entrar na Mesa** na página da campanha (avisa "Sessão em andamento").
- Banco: `supabase/migrations/202612030100_table_sessions.sql` — **ainda não aplicada** no Storm-Breakers.
- Testes: banco 28 (`npm run test:db`), lógica 7 (`npm test`), tela 6 (`npm run test:e2e`, Supabase simulado).
  Build ok; lint sem erros nos arquivos novos.

## Como publicar a Fase 04 (precisa de autorização)
1. Dono cola a migration no SQL Editor do Storm-Breakers.
2. Push da branch, PR para `main`, teste logado no preview da Vercel, merge.

## Bloqueios
1. **Login com Google**: o dono disse que o erro do Google foi resolvido; os logs de Auth ainda não mostraram um
   login concluído — confirmar entrando no site. Login por e-mail segue desligado no Supabase.
2. Supabase MCP sem acesso ao Storm-Breakers: migrations vão como SQL para o dono colar.
3. Variáveis do LiveKit ainda não estão na Vercel (necessárias na Fase 06).

## Fica para as próximas fases
Canal de texto, chamada, mapa ativo e documentos da sessão; co-mestre e espectador; atualização em tempo real
do estado da sessão (hoje relê ao voltar para a aba); notificações.

## Próximo
Fase 05 (chat): canais por campanha, mensagens persistidas, Realtime privado, menções, reações, edição,
exclusão, moderação básica.
