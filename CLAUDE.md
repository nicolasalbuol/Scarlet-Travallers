# Scarlet-Travellers — guia rápido

Site de RPG (sistema autoral). React 18 + Vite 6 em JS/JSX, Supabase (projeto **Storm-Breakers**,
`gyvkmxpyxbjhstzfqnbp`), Vercel (a `main` vai direto para produção). **O repositório é público.**

Ao retomar o trabalho, leia `docs/HANDOFF.md` antes de tudo.

## Regras
- Nada de push, merge ou deploy sem autorização explícita do dono. Branch de trabalho: `feature/scarlet-table`.
- Banco: nunca aplicar SQL no Supabase. Entregar a migration (`supabase/migrations/`) para o dono colar no
  SQL Editor. Nunca rodar `schema.sql` inteiro em produção, nunca recriar o banco, nunca desligar RLS.
- Não mudar mecânicas, fórmulas, fichas ou regras do Travellers para facilitar a expansão.
- Segredos só no `.env.local` (fora do git) e nas variáveis da Vercel. Nunca com prefixo `VITE_`.
- Autorização sempre no banco (RLS/RPC) ou na função de servidor. `src/lib/masterAccess.js` é só trava de tela.
- Reutilizar o que existe: `src/components/{fx,sheet,dice,ui}`, `src/lib/campaigns.js`, `base44Client.js`.
- Menor mudança completa (Ponytail full).

## Comandos
- `npm run dev` · `npm run build` · `npm run lint` (8 erros antigos conhecidos, em arquivos fora da expansão)
