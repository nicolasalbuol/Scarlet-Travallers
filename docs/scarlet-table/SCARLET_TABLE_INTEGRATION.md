# Scarlet-Table — Integração com o Scarlet (Fase 1)

Status: **publicado** (PR #1, 29/11/2026). Migration aplicada no Storm-Breakers e testada no preview.

---

## 1. O que a Fase 1 entrega

- Item **"Mesas"** no menu do site (barra lateral e barra do celular), rota `/mesas`.
- **Painel do Scarlet-Table** com dados reais:
  - minhas mesas (nome, campanha, meu papel, participantes, arquivada);
  - minhas campanhas, com quantas mesas cada uma tem e o botão "Criar mesa" nas campanhas em que sou mestre;
  - entrar numa mesa com código de convite.
- **Criar mesa** (só o mestre da campanha).
- **Banco:** mesas, participantes e convites, com papéis e regras de acesso conferidos no servidor.
- **Testes:** banco (46), lógica (7) e interface (7).

O que **não** entra nesta fase (fica na Fase 2): editar, arquivar, excluir e duplicar mesas; tela de
participantes; gerar e cancelar convites pela interface; transferir o mestre; histórico de atividades;
página da mesa. As funções do banco para convites, papéis e saída **já existem e estão testadas**; falta
a interface.

## 2. Como o módulo se liga ao Scarlet

| Parte do Scarlet | Como o Scarlet-Table usa | Mudou algo no Scarlet? |
|---|---|---|
| Login (`AuthContext`, `supabase.auth`) | a mesma sessão; a rota `/mesas` fica atrás do mesmo login | Não |
| Perfil (`profiles`) | nome mostrado na mesa (`st_my_name()`) | Não |
| Navegação (`AppLayout`) | novo item "Mesas" depois de "Campanhas" | 1 linha + ícone |
| Rotas (`App.jsx`) | rota `/mesas` dentro do `AppLayout` | 2 linhas |
| Campanhas (`records`, `Campanha`) | a mesa aponta para a campanha; mestre e jogadores vêm dela | Não |
| Entrar na campanha | convite de **jogador** da mesa também coloca a pessoa na campanha (sem ficha), do mesmo jeito que o `join_campaign` | Não (mesma regra, nova função) |
| Design system | `components/ui`, fontes e cores do site, mesmo padrão da página de Campanhas | Não |
| Supabase | mesmas credenciais públicas do site | Não |

Nenhuma tabela, regra ou função existente foi alterada. A migration só **cria** coisas novas.

## 3. Papéis

Calculados pelo banco na função `st_role(mesa)`:

| Papel | Quem é |
|---|---|
| `master` | mestre da campanha (`master_email`), co-mestre da mesa, ou ADM do site |
| `player` | participante da mesa **que também está na campanha**. Quem sai da campanha deixa de ser jogador da mesa automaticamente |
| `observer` | convidado só para assistir; não entra na campanha e não enxerga os dados dela |
| `null` | sem acesso |

## 4. Contrato das funções (API)

Todas exigem login. Quem não tem permissão recebe erro com mensagem em português.

| Função | Quem pode | Faz | Devolve |
|---|---|---|---|
| `st_list_my_tables()` | qualquer logado | lista as mesas em que a pessoa está ou que são de campanhas dela como mestre | linhas com `id, campaign_id, campaign_title, name, description, cover_image, session_state, archived_at, created_at, my_role, members` |
| `st_create_table(p_campaign, p_name, p_description)` | mestre da campanha, ADM | cria a mesa; quem cria vira `master` | id da mesa |
| `st_create_invitation(p_table, p_role, p_hours)` | mestre da mesa | cria convite (`player`/`observer`), válido de 1 h a 30 dias, até 20 usos | código de 8 caracteres |
| `st_revoke_invitation(p_invitation)` | mestre da mesa | cancela o convite | — |
| `st_accept_invitation(p_code)` | qualquer logado | entra na mesa; convite de jogador também coloca na campanha | id da mesa, ou `null` se o código não vale |
| `st_set_member_role(p_table, p_user, p_role)` | mestre da mesa | muda o papel de outra pessoa | — |
| `st_remove_member(p_table, p_user)` | mestre da mesa | tira outra pessoa da mesa | — |
| `st_leave_table(p_table)` | a própria pessoa | sai da mesa (não sai da campanha) | — |
| `st_role(p_table)` | qualquer logado | papel na mesa | `master`/`player`/`observer`/`null` |

Leitura direta (RLS): `st_tables` e `st_table_members` para quem tem papel na mesa; `st_invitations`
só para o mestre. Escrita direta em qualquer tabela `st_*` é **sempre bloqueada**.

Limites contra abuso: 5 mesas criadas por minuto por pessoa; 20 convites ativos por mesa; 10 códigos
errados a cada 10 minutos por pessoa (usa a mesma tabela `rate_events` do Travellers).

## 5. Como publicar

A ordem importa: **primeiro o banco, depois o site.** Se o site for publicado antes, a página "Mesas"
mostra o aviso "O Scarlet-Table ainda não foi ativado" (não quebra nada do Travellers).

1. Supabase → projeto Storm-Breakers → SQL Editor → New query.
2. Colar todo o arquivo `supabase/migrations/202611291200_scarlet_table_base.sql` e clicar em Run.
   Pode rodar de novo sem problema. Para desfazer, use o bloco "REVERTER" no fim do arquivo.
3. Abrir o PR da branch `scarlet-table/fase-1`, conferir no preview da Vercel e só então juntar na `main`.

## 6. Como rodar os testes

```
npm run test:db    # banco: regras de acesso e ataques (PGlite, sem Postgres e sem tocar no Supabase)
npm test           # lógica (Vitest)
npm run test:e2e   # interface (Playwright; o Supabase é simulado, sem contas reais)
```

Os testes SQL antigos (`supabase/tests/run.sh`) continuam valendo, mas precisam de um Postgres local
com `psql`, que não existe nesta máquina; eles **não** foram rodados nesta fase. Nenhuma regra antiga
foi alterada.

## 7. Arquivos

Criados:

- `supabase/migrations/202611291200_scarlet_table_base.sql`
- `supabase/tests/scarlet_table.sql`, `supabase/tests/run-pglite.mjs`
- `src/table/api/tables.js`, `src/table/lib/tables.js`, `src/table/lib/tables.test.js`
- `src/table/pages/TablesDashboard.jsx`, `src/table/components/CreateTableDialog.jsx`
- `e2e/scarlet-table.spec.js`, `e2e/supabase-mock.js`, `playwright.config.js`
- `docs/scarlet-table/SCARLET_TABLE_INTEGRATION.md`

Alterados:

- `download` → renomeado para `.gitignore` (+ pastas de resultado de teste)
- `src/App.jsx` (rota), `src/components/layout/AppLayout.jsx` (item do menu)
- `eslint.config.js` (passa a conferir `src/table/`), `vite.config.js` (onde o Vitest procura testes)
- `package.json` (scripts de teste; dependências de desenvolvimento `vitest`, `@playwright/test`,
  `@electric-sql/pglite`). Nenhuma dependência nova vai para o site publicado.

## 8. Pendências e limites conhecidos

1. **Co-mestre não lê fichas.** Um `master` da mesa que não é o mestre da campanha ainda não consegue
   abrir as fichas dos jogadores (a regra `masters_character` do Travellers só reconhece o mestre da
   campanha). Resolver na Fase 3, com aprovação, porque mexe numa regra do Travellers.
2. **ADM do site é mestre em todas as mesas** (consistente com o Travellers, onde o ADM vê tudo), mas
   o painel do ADM só lista as mesas dele.
3. **Menu do celular:** com o novo item, a barra inferior tem 8 itens (9 para o ADM) e os últimos ficam
   para o lado, com rolagem, como já acontecia com o ADM.
4. **`package-lock.json` não foi incluído.** O repositório nunca teve um; incluir muda como a Vercel
   instala as dependências. Fica como decisão sua.
5. **Testes de interface usam o Supabase simulado.** Eles conferem a tela e as chamadas, não o banco
   real; o banco é conferido pelos testes SQL. O teste de ponta a ponta com o banco real fica para o
   preview da Vercel, depois de aplicar a migration.

---

# Fase 2 — Gerenciar mesas

Status: **publicado** (PR #2). Migration aplicada no Storm-Breakers e testada no preview.

## 9. O que a Fase 2 entrega

- **Página da mesa** (`/mesas/:id`), aberta pelos cartões do painel, com abas:
  - **Participantes** (todos): lista com papel e selo de dono. O mestre muda papéis, tira pessoas e
    (se for o dono) transfere a mesa. Quem não é dono pode **sair da mesa**.
  - **Convites** (mestre): criar convite de jogador ou observador, válido por 1, 7 ou 30 dias; copiar o
    link; cancelar; ver os antigos (vencidos, esgotados, cancelados).
  - **Configurações** (mestre): nome, descrição, sistema de RPG e capa (link https ou envio de imagem);
    arquivar/reabrir; duplicar e excluir (só o dono).
  - **Histórico** (mestre): tudo o que aconteceu na mesa, em frases, com data.
- **Sessão**: o mestre inicia, encerra e reabre a sessão. Por enquanto é só o estado da mesa (aparece no
  painel como "Sessão em andamento"); a tela da sessão com o mapa vem nas Fases 5 e 6.
- **Link de convite**: `/mesas?convite=CÓDIGO` abre o painel com o código preenchido; ao entrar, a
  pessoa vai direto para a mesa.
- Campanhas: criar, editar e apagar continuam nas telas do Travellers (`/campaigns`), sem duplicação.
  Apagar uma campanha apaga as mesas dela (com participantes, convites e histórico).

## 10. Regras novas

| Quem | Pode |
|---|---|
| **Dono** (quem criou a mesa, ou quem a recebeu por transferência; o mestre da campanha e o ADM também valem como dono) | tudo do mestre + **excluir, duplicar e transferir** |
| **Mestre** (inclui co-mestre) | editar, arquivar/reabrir, iniciar/encerrar sessão, convidar, mudar papéis, tirar participantes, ver o histórico |
| Jogador / observador | ver a mesa e os participantes; sair da mesa |

- O dono **não pode ser tirado, rebaixado nem sair** sem antes transferir a mesa.
- Mesa arquivada não inicia sessão; arquivar encerra a sessão em andamento.
- A capa só aceita link `https://` (nada de `javascript:` ou `data:`).
- O histórico é escrito sozinho pelo banco (gatilhos); ninguém escreve nele direto, e só mestres leem.

## 11. Funções novas (API)

| Função | Quem pode | Faz |
|---|---|---|
| `st_update_table(p_table, p_name, p_description, p_cover_image, p_rpg_system)` | mestre | edita a mesa |
| `st_set_archived(p_table, p_archived)` | mestre | arquiva ou reabre |
| `st_set_session_state(p_table, p_state)` | mestre | `live` (inicia/reabre) ou `ended` (encerra) |
| `st_duplicate_table(p_table)` | dono | cria cópia sem participantes; devolve o id |
| `st_transfer_table(p_table, p_user)` | dono | a pessoa vira mestre e dona |
| `st_delete_table(p_table)` | dono | exclui de vez |
| `st_can_own(p_table)` | qualquer logado | diz se a pessoa é dona |

Leitura nova: `st_table_events` (só mestres). As funções `st_set_member_role`, `st_remove_member` e
`st_leave_table` da Fase 1 foram ajustadas para proteger o dono.

Eventos do histórico: `table_created`, `table_duplicated`, `table_updated`, `table_archived`,
`table_unarchived`, `session_started`, `session_ended`, `owner_transferred`, `member_joined`,
`member_role_changed`, `member_removed`, `member_left`, `invite_created`, `invite_revoked`.

## 12. Como publicar a Fase 2

1. Supabase Storm-Breakers → SQL Editor → colar `supabase/migrations/202611301200_scarlet_table_fase2.sql` → Run.
2. Juntar o PR da branch `scarlet-table/fase-2`.

Se o site for publicado antes da migration, a página da mesa mostra "O Scarlet-Table ainda não foi ativado" (as funções novas
ainda não existem); o painel `/mesas` continua funcionando.

## 13. Testes da Fase 2

- Banco: **88** no total (os 46 da Fase 1 rodando sobre o banco já com a Fase 2 + 42 novos), com as
  duas migrations aplicadas duas vezes.
- Lógica: **15** (Vitest). Interface: **16** (Playwright, Supabase simulado), rodados duas vezes seguidas.

## 14. Pendências

1. **Arquivar campanha** não existe no Travellers. Fazer isso mexe nas telas de campanha do Travellers;
   fica para decisão sua.
2. A capa da mesa usa o bucket público `uploads` (como a capa da campanha): quem tiver o link da imagem
   consegue vê-la. Documentos secretos terão armazenamento privado (Fase 10).
3. O **co-mestre ainda não lê fichas** (pendência da Fase 1, resolve na Fase 3).

---

# Fase 3 — Fichas do Travellers na mesa

Status: **implementado na branch `scarlet-table/fase-3`**, testado localmente.

## 15. O que a Fase 3 entrega

- Aba **Fichas** na página da mesa (para todos os papéis):
  - **Sua ficha nesta mesa** (jogador e mestre): escolher uma ficha **sua** já existente, trocar ou tirar;
    link para abrir a ficha completa no Travellers. Sem fichas, aparece o link "Criar uma ficha".
  - **Fichas na mesa**: cartão de cada ficha (nome, imagem, raça, classe, nível, de quem é).
    **Ver ficha** abre um painel lateral só de leitura (atributos, PV/PE/PS, defesa, perícias,
    habilidades, magias, inventário), sem sair da mesa.
- A ficha somente leitura do link público (`/shared/:token`) virou o componente
  `src/components/sheet/CharacterSheetBody.jsx`, usado nos dois lugares. A página pública continua igual.

## 16. Três camadas de dados (sem duplicar a ficha)

| Camada | Onde fica | Quem muda |
|---|---|---|
| 1. Ficha (permanente) | `records` (`Character`), como sempre | o dono e o mestre da campanha, pela página da ficha (regras do Travellers) |
| 2. Participação | `st_table_members.character_id` | o próprio jogador, só com ficha dele (`st_link_character`) |
| 3. Estado da sessão | Fase 7 (vida na sessão, condições) | — |

A mesa **nunca grava na ficha**. Ela lê a versão atual a cada abertura (e ao voltar para a aba do
navegador), então o que o jogador muda no Travellers aparece na mesa.

## 17. Quem vê o quê

| Quem | Vê |
|---|---|
| Mestre da mesa (inclui co-mestre e mestre da campanha) | ficha completa de todos da mesa |
| Dono da ficha | a própria ficha completa |
| Outros jogadores e observadores | só nome, imagem, raça, classe, nível e origem |

Os tokens de compartilhamento da ficha nunca saem. Só aparecem fichas que ainda são de quem as vinculou.

**A pendência do co-mestre foi resolvida sem mudar regras do Travellers.** A leitura passa pela
função nova `st_table_characters`; a regra `masters_character` e as permissões de `records` continuam
iguais. Por isso o co-mestre **lê** as fichas pela mesa, mas continua sem acesso direto a elas e sem
poder editá-las (os testes conferem isso).

## 18. Funções novas (API)

| Função | Quem pode | Faz |
|---|---|---|
| `st_link_character(p_table, p_character)` | jogador ou mestre que está na mesa | usa uma ficha **sua** nesta mesa; `null` tira |
| `st_table_characters(p_table)` | quem tem papel na mesa | lista as fichas da mesa: `user_id, display_name, role, character_id, is_mine, summary, sheet` (`sheet` vem `null` quando a pessoa só pode ver o resumo) |

O histórico ganhou os eventos `character_linked` e `character_unlinked`. Ficha apagada no Travellers sai da
mesa sozinha.

## 19. Como publicar a Fase 3

1. Supabase Storm-Breakers → SQL Editor → colar `supabase/migrations/202612011200_scarlet_table_fase3.sql` → Run.
2. Juntar o PR da branch `scarlet-table/fase-3`.

Se alguém rodar de novo a migration da Fase 2 depois desta, o histórico deixa de registrar a troca de
ficha até a migration da Fase 3 ser rodada de novo.

## 20. Testes da Fase 3

- Banco: **111** no total (88 das fases anteriores + 23 novos), com as três migrations aplicadas duas vezes.
- Lógica: **18**. Interface: **22** (6 novos, incluindo a página pública da ficha), rodados duas vezes seguidas.

## 21. Pendências

1. Vincular a ficha **à campanha** continua na página da campanha do Travellers. Vincular à mesa não
   mexe na campanha.
2. Se um jogador for rebaixado a observador, a ficha que ele escolheu continua aparecendo na mesa até
   ele mesmo tirá-la (observador não escolhe ficha nova).

## 22. Correção da Fase 3 (revisão de 02/12/2026)

Migration `supabase/migrations/202612021200_scarlet_table_fase3_correcao.sql` (só troca a função
`st_table_characters`; nenhuma tabela muda):

1. **Jogador que sai da campanha some da lista de fichas.** Antes, o mestre da mesa continuava vendo a
   ficha completa de quem tinha saído da campanha (no Travellers o mestre perde esse acesso). Se a pessoa
   voltar para a campanha, a ficha volta a aparecer, porque o vínculo com a mesa não é apagado.
2. **O dono da ficha é conferido pelo e-mail do login** (`auth.users`), o mesmo que `st_link_character`
   usa. Antes era pelo perfil (`profiles`), e uma conta sem perfil vinculava a ficha, mas ela não aparecia.

Testes: `supabase/tests/scarlet_table_fase3_correcao.sql` (5 testes; os dois casos falham sem a correção).
Banco: **116** testes no total.

Para publicar: SQL Editor do Storm-Breakers → colar a migration → Run. O site não muda.
