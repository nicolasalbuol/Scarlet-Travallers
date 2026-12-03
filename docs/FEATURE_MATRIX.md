# Matriz de funcionalidades — Scarlet-Travellers × Scarlet-Table

Auditoria da Fase 01 (03/12/2026). Repositório: `main` em `fdad3cf`, idêntica ao original `b9bb5e7`.
Banco Storm-Breakers sem nenhum resto da tentativa anterior (`st_*` removidas).

## O que já existe e será reaproveitado

| Área | Onde | Uso no Scarlet-Table |
|---|---|---|
| Login (e-mail/senha e Google) | `src/lib/AuthContext.jsx`, `src/pages/Login.jsx` | mesmo login; nada de cadastro extra |
| Perfil | `base44.auth.me()` (`profiles` + `user_metadata`) | nome e avatar na mesa e no chat |
| Campanhas | `records` (`Campanha`): `master_email`, `members[]` por e-mail; `join_campaign`/`leave_campaign` | a campanha **é** a mesa; sessões, canais, mapas e documentos pertencem a ela |
| Helpers de campanha | `src/lib/campaigns.js` (`isMaster`, `memberOf`, `canAccess`, `campaignOfCharacter`) | só na interface; a autorização real fica no banco |
| Fichas | `records` (`Character`), `CharacterSheet.jsx`, `components/sheet/*` | tokens e ficha compacta leem a ficha real; editar pelo mecanismo existente (`Character.update`) |
| Ficha só leitura | `SharedCharacter.jsx` (código dentro da página) | extrair para componente quando a ficha compacta precisar |
| Rolagens e críticos | `src/lib/diceRoller.js`, `DiceRollModal.jsx`, `CritFx.jsx`, `RollingsTab.jsx` | mesmas regras; rolagem compartilhada roda o **mesmo** `diceRoller.js` no servidor |
| Efeitos visuais | `components/fx/*` (Sigil, ScarletField, RiftTransition, ScrambleText, GreenTraces, TiltCard, CountUp) | entrada na mesa, revelações, transições |
| Design system | `components/ui/*` (shadcn/Radix), `src/index.css` (paletas por matiz `--h`), fontes Cinzel/Cormorant/Inter | todas as telas novas |
| Painéis redimensionáveis | `react-resizable-panels` 2.1.9 (`components/ui/resizable`) | modo sessão |
| Arquivos | Storage `uploads` (público, só imagens) e `private` (só ADM), `CreateFileSignedUrl` | mapas/tokens públicos da mesa: `uploads`; documentos: bucket privado novo |
| PDF | `components/books/PdfViewer.jsx` (iframe) | documentos PDF, com link assinado |
| Auditoria | `audit_log` + `AuditLogPanel` | modelo para histórico de revelações |
| Limite de abuso | tabela `rate_events` | limites de mensagens, convites, tokens de voz |
| Testes de banco | `supabase/tests/*.sql` (psql local) | ampliar no mesmo padrão; rodar no PGlite (não há Postgres nesta máquina) |

## O que não existe e precisa ser criado

Sessões, chat (canais, DMs, reações, moderação), chamadas (LiveKit), mesa virtual (mapas, tokens, camadas,
neblina, paredes, luz), documentos com variantes e dossiês, iniciativa, áudio ambiente, painel do mestre da
mesa, modo sessão integrado, funções de servidor (`/api`), testes de lógica e de interface.

## Riscos de regressão e pontos de atenção

| # | Risco | Mitigação |
|---|---|---|
| 1 | **Login com Google quebrado em produção** ("OAuth state parameter missing"), e login por e-mail **desligado** no Supabase | não é do código (nenhum arquivo de login mudou). Precisa ver a configuração/os logs de Auth no Supabase. Bloqueia qualquer teste logado |
| 2 | `main` publica direto na Vercel | trabalhar em `feature/scarlet-table`; PR só com autorização |
| 3 | `.gitignore` se chamava `download` (não valia) | corrigido nesta branch; necessário antes de usar `.env.local` dentro do repositório |
| 4 | Hash da senha da Área do Mestre público (`masterAccess.js`, achado do Gitleaks) | é só trava de tela; nada novo depende dela. Se a senha for fraca, dá para descobri-la a partir do hash: trocar por uma senha forte resolve |
| 5 | Mestres e membros identificados por **e-mail** dentro do JSON da campanha | tabelas novas usam o `uuid` do login; ponte por e-mail com a campanha. Trocar o e-mail da conta quebra a posse (já é assim hoje) |
| 6 | CSP e `Permissions-Policy` bloqueiam microfone, câmera, tela e o LiveKit; o rewrite manda `/api/*` para o `index.html` | ajustar `vercel.json` só na fase de chamadas, com domínios exatos |
| 7 | Netlify também está ligado ao repositório (gera previews) | manter `netlify.toml` igual ao `vercel.json` nos cabeçalhos; Vercel Functions não existem lá (documentar) |
| 8 | Sem `package-lock.json` no repositório: a Vercel instala a versão mais nova permitida a cada build | adicionar o lockfile junto com as dependências novas (decisão D9) |
| 9 | Supabase MCP sem permissão no Storm-Breakers | migrations entregues como SQL para o dono colar; testes no PGlite |
| 10 | Plano grátis (Supabase Realtime/Storage, LiveKit, Vercel) | medir na fase de performance; documentar em `COSTS.md` |

## Ferramentas

| Ferramenta | Situação |
|---|---|
| GitHub MCP | ok (leitura e PRs) |
| Context7 | ok |
| Playwright | ok (navegadores instalados, v1.65) |
| Gitleaks | ok (8.30.1): 1 achado, item 4 acima |
| Supabase MCP | **sem acesso** ao Storm-Breakers (conectado a outra conta) |
| Vercel MCP | disponível (não usado ainda) |
| Serena | não conecta |
