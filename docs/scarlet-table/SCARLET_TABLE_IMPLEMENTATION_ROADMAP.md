# Scarlet-Table — Roteiro de implementação

Segue as fases do plano do projeto. Regra: **uma fase por vez**, cada uma numa branch
`scarlet-table/fase-N`, com testes, documentação e PR. A próxima só começa com a sua autorização.
Depende das decisões D1–D8 de `SCARLET_TABLE_ARCHITECTURE.md`.

Legenda de "Precisa de você": coisas que só o dono do projeto pode fazer (contas, chaves, painéis).

---

## Fase 0 — Auditoria ✅ (esta entrega)
Entregáveis: `SCARLET_TABLE_REPOSITORY_AUDIT.md`, `SCARLET_TABLE_ARCHITECTURE.md`, este roteiro.

## Fase 1 — Fundação e integração com o Scarlet ✅ publicada (PR #1)
Situação: decisões D1–D8 aprovadas em 29/11/2026. Migration aplicada e PR #1 juntado em 29/11/2026.
Detalhes em `SCARLET_TABLE_INTEGRATION.md`.
- Corrigir o `.gitignore` (hoje o arquivo se chama `download`).
- Instalar só o que a fase usa, em versões compatíveis com React 18.
- Criar `src/table/` e a rota `/mesas` dentro do `AppLayout`, com o item "Mesas" na navegação.
- Painel inicial com dados reais (campanhas em que a pessoa é mestre ou participante); estados de
  carregando, vazio e erro.
- Primeira migration: `st_tables`, `st_table_members`, `st_invitations` + funções `st_role()` e RLS.
- Configurar Vitest e Playwright; testes SQL novos no padrão de `supabase/tests/`.
- Entregável: `SCARLET_TABLE_INTEGRATION.md`.
- Precisa de você: aplicar a migration no Storm-Breakers (SQL Editor) ou dar acesso pela CLI;
  aprovar o PR.

## Fase 2 — Campanhas e mesas ✅ publicada (PR #2)
Depende de: Fase 1.
- Criar, editar, arquivar, excluir mesa; várias mesas por campanha.
- Convites (código e link), entrada, saída, remoção, troca de papel, transferência de mestre.
- Histórico de atividades da mesa.
- Testes: isolamento entre campanhas (um mestre não enxerga a mesa de outro), convites inválidos.

## Fase 3 — Integração com o Scarlet Travellers ✅ implementada (falta aplicar a migration e aprovar o PR)
Depende de: Fase 2.
- Escolher uma ficha existente e vinculá-la à mesa (só o dono pode).
- Painel da ficha dentro da sessão, reutilizando `components/sheet/*` em modo compacto.
- Separação: ficha (permanente) × participação × estado de sessão.
- Se precisar mudar algo no Travellers (por exemplo, uma função para o mestre ler a ficha pela mesa),
  isso é documentado e aprovado antes.
- Testes: jogador não vê ficha de outro sem permissão; mestre vê só fichas vinculadas.

## Fase 4 — Scarlet Voice
Depende de: Fase 2 (membros e papéis). Pode correr em paralelo com a Fase 5.
- Edge Function `voice-token`; canal de voz por mesa; mudo, volume, indicador de fala, dispositivos,
  reconexão, permissões de entrada.
- Ajustar `vercel.json` (microfone e domínio do LiveKit).
- Entregável: `SCARLET_TABLE_VOICE.md` (inclui custos e limites do LiveKit).
- Precisa de você: cadastrar `LIVEKIT_API_KEY` e `LIVEKIT_API_SECRET` nos secrets do Supabase;
  `VITE_LIVEKIT_URL` na Vercel.

## Fase 5 — Motor VTT e mapas
Depende de: Fase 2.
- Motor PixiJS em `src/table/engine/`: cenas, mapas (upload, escala, substituir), câmera (zoom no
  cursor, arrastar, centralizar, tela cheia), grade quadrada/hexagonal/desligada, tokens
  (criar, mover com encaixe na grade, girar, redimensionar, duplicar, bloquear, ocultar), camadas,
  ferramentas (desenho, medição, marcadores, anotações, seleção múltipla), biblioteca de recursos.
- Persistência de tudo que importa.
- Entregável: `SCARLET_TABLE_VTT_ENGINE.md`.
- Testes: unitários do motor (coordenadas, grade, encaixe), interface com Playwright.

## Fase 6 — Multiplayer e sincronização
Depende de: Fase 5.
- Canais privados por mesa, presença, broadcast durante o arraste, gravação ao soltar.
- Sincronizar tokens, cenas, desenhos, névoa, luz; reconexão e recuperação de estado; versão por
  objeto para conflitos.
- Medir uso de mensagens e conexões contra o plano do Supabase.
- Entregável: `SCARLET_TABLE_REALTIME.md`.
- Testes: duas contas no Playwright; jogador não recebe objeto oculto.

## Fase 7 — Personagens na mesa
Depende de: Fases 3 e 6.
- Atributos autorizados, recursos temporários, condições, inventário de sessão, histórico de
  mudanças, painéis do mestre e do jogador.
- Névoa dinâmica pela visão dos personagens e iluminação completa (luzes, alcance, paredes).
- Avaliar a proteção da imagem do mapa sob a névoa (recorte no servidor) e decidir com você.

## Fase 8 — Dados, combate e iniciativa
Depende de: Fase 6.
- Função `st_roll()` no banco (sorteio criptográfico), notação (`2d6+3`, d4…d100, vantagem),
  histórico compartilhado, rolagens privadas e ocultas.
- Iniciativa, turnos, rodadas, condições, histórico de combate, sem impor um sistema de RPG.
- Testes: distribuição do sorteio, parser de notação, permissão de rolagem oculta.

## Fase 9 — Diário e gerenciamento de campanha
Depende de: Fase 2.
- Diário com NPCs, locais, missões, objetivos, registros de sessão; categorias; visibilidade
  controlada pelo mestre. Editor Tiptap.

## Fase 10 — Scarlet Documents
Depende de: Fases 2 e 6.
- Bucket privado `table-private`, Edge Function `document-url`, biblioteca com pastas e categorias.
- Revelar para: só mestre, um jogador, grupo, todos; alterar e revogar; notificação em tempo real;
  histórico de auditoria; leitor de PDF.
- Entregável: `SCARLET_TABLE_DOCUMENTS.md`.
- Testes de ataque: jogador tenta abrir documento não revelado, link vencido, documento de outra mesa.
- Opcional: e-mail de revelação via Resend (precisa de domínio próprio verificado).

## Fase 11 — Scarlet Forge
Depende de: Fase 1 (papéis). Pode começar a qualquer momento depois dela.
- Área `/forge`, conversas com contexto próprio, histórico, arquivos relacionados, diff, aprovação.
- Edge Functions `forge-chat`, `forge-github`, `forge-webhook`; GitHub App com permissões mínimas;
  só branches e PRs.
- Entregável: `SCARLET_TABLE_GITHUB_FORGE.md`.
- Precisa de você: criar o GitHub App (o passo a passo vai no documento), cadastrar
  `ANTHROPIC_API_KEY` e as chaves do App nos secrets do Supabase.

## Fase 12 — Banco de dados e segurança (consolidação)
Depende de: Fases 1–11.
- Revisar todas as tabelas, índices, RLS, Storage e funções; rodar os alertas do Supabase.
- Entregáveis: `SCARLET_TABLE_DATABASE.md`, `SCARLET_TABLE_SECURITY.md`.

## Fase 13 — Testes e qualidade
- Rodar e completar os testes de todas as áreas (SQL, Vitest, Playwright), incluindo celular e tablet.
- Entregável: `SCARLET_TABLE_TESTING.md`.

## Fase 14 — Finalização e deploy
- Sentry no site e nas funções, logs, checklist de produção, backup e recuperação, verificação das
  migrations.
- Entregável: `SCARLET_TABLE_DEPLOYMENT.md` + relatório final.

## Fase 15 — Revisão final
- Auditoria geral (arquitetura, segurança, isolamento, desempenho, acessibilidade, documentação) e
  correções.

---

## Ordem e paralelismo

```
0 → 1 → 2 ─┬─→ 3 ───────────────┐
           ├─→ 4 (voz)          ├─→ 7 → …
           ├─→ 5 (mapa) → 6 ────┤
           ├─→ 9 (diário)       ├─→ 8, 10
           └─ 11 (Forge, depois da 1)
12 → 13 → 14 → 15 no final
```

## Antes de começar a Fase 1, preciso de você

1. Aprovar (ou mudar) as decisões D1–D8.
2. Dizer como as migrations serão aplicadas no Storm-Breakers: você cola no SQL Editor (como hoje),
   ou reconecta a conexão do Supabase com a conta que é dona do projeto, ou faz login na CLI do
   Supabase.
3. Confirmar que o trabalho será feito em branches com PR (e não mais por upload direto na `main`).
