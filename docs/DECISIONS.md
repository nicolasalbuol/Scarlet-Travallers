# Decisões

| # | Decisão | Por quê |
|---|---|---|
| D1 | A campanha existente é a mesa; não há entidade "mesa" separada | o protocolo pede `/table/:campaignId` e proíbe duplicar campanhas |
| D2 | Tabelas novas (`table_*`) em vez de novas entidades em `records` | `records` guarda tudo em JSON, registra cada mudança no `audit_log` e limita 20 criações por minuto; chat e mapa estourariam isso |
| D3 | Usuários pelo `uuid` do login nas tabelas novas; ponte por e-mail com a campanha | o Travellers identifica por e-mail; o `uuid` não muda |
| D4 | Funções de servidor na Vercel (`/api`) | pedido do protocolo; a Vercel já hospeda o site; mantém os segredos fora do Supabase e do navegador |
| D5 | Supabase Realtime para chat, presença e mapa | já incluso no projeto; sem servidor de WebSocket próprio |
| D6 | LiveKit (projeto próprio "scarlet-table") para voz, vídeo e tela | pedido do protocolo; não reinventar WebRTC |
| D7 | PixiJS v8, fora do React, carregado só na mesa | desempenho com mapas grandes; `@pixi/react` e `react-konva` atuais exigem React 19 |
| D8 | Rolagem compartilhada roda o mesmo `src/lib/diceRoller.js` no servidor | uma só regra de dados; o servidor decide o resultado, a animação só mostra |
| D9 | Adicionar `package-lock.json` junto com as primeiras dependências novas | hoje a Vercel resolve versões novas a cada build, o que pode quebrar sem aviso |
| D10 | Migrations aplicadas pelo dono no SQL Editor | o Supabase MCP não tem acesso ao Storm-Breakers, e o dono pediu para colar ele mesmo |
| D11 | ADM do site não vê chats privados nem documentos das mesas | regra do protocolo (seção 15) |
