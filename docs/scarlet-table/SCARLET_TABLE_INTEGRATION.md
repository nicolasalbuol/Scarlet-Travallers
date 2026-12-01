# Scarlet-Table — Integração com o Scarlet (Fase 1)

Status: **implementado na branch `scarlet-table/fase-1`**, testado localmente. Ainda **não** está no
banco de produção nem no site publicado (veja "Como publicar").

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
