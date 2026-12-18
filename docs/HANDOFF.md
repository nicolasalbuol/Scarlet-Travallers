# Handoff — Scarlet-Table

## Como usar a Mesa

- Em **Mesa**, escolha a campanha. O mestre pode criar, agendar, iniciar, pausar e encerrar sessões.
- A sala reúne ficha e diário à esquerda, mapa ao centro e chamada e conversas à direita.
  No celular, as abas alternam os painéis e mantêm a chamada conectada.
- O jogador consulta a própria ficha vinculada. O mestre pode consultar as fichas vinculadas à campanha.
  As rolagens são locais. A ficha completa abre em outra aba.
- Cada sessão tem seu mapa e suas peças. Imagens enviadas pelo mestre ficam no bucket público
  de imagens. Qualquer pessoa com o endereço pode abrir a imagem. Não envie material sigiloso.
- O chat pertence à campanha. Há um canal geral, grupos criados pelo mestre e conversas diretas entre duas pessoas.
- **Entrar na chamada** começa com microfone e câmera desligados em sessões ativas ou pausadas.
  **Adicionar música** fica disponível ao mestre. Arquivos de áudio são transmitidos pela chamada
  sem gravação no Supabase. Cada pessoa regula o volume da trilha.
- No YouTube, use um link de vídeo. O jogador escolhe **Acompanhar mestre** com o player visível.
  A reprodução depende de o vídeo permitir incorporação. Para escutar Spotify em grupo, compartilhe
  o convite de um Jam. Cada pessoa abre o Spotify e precisa de Premium para participar remotamente.

## Configuração e verificação

O projeto de produção já tem as estruturas de sessões, chat, mapa e autorização da chamada.
Em ambientes novos com o esquema base do Travellers, aplique as migrações de
`supabase/migrations` em ordem. A Mesa consulta as fichas em `records` sem atualizar seu conteúdo.
As tabelas de mensagens, canais, mapas e sessões usam a publicação `supabase_realtime`.

A Vercel executa `api/livekit/token.js`. O Vite atende a mesma rota no desenvolvimento e na prévia local.
Configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (chave publicável) e `VITE_LIVEKIT_URL` (wss).
`LIVEKIT_API_KEY` e `LIVEKIT_API_SECRET` ficam exclusivamente no servidor, sem o prefixo `VITE_`.
Use variáveis de ambiente e nunca inclua credenciais no repositório.

Execute `npm test`, `npm run test:db`, `npm run lint`, `npm run build` e `npm run test:e2e`.
O teste do banco usa PGlite e o Playwright simula o Supabase. Para validar o áudio ponta a ponta,
use duas contas de teste em uma sessão isolada. Confira também a pausa, a saída da chamada, a troca
de abas e a ausência de reprodução após encerrar a sessão.

## Fora desta entrega

Documentos da sessão, papéis de co-mestre e espectador, neblina de guerra e notificações.
