-- Testes do Scarlet-Table · chat. Roda depois de table_sessions.sql (usa o esquema "test"). npm run test:db

reset role;
select set_config('request.jwt.claims', '', false);
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'mestre2@x.com'), ('00000000-0000-0000-0000-0000000000b2', 'ana@x.com'),
  ('00000000-0000-0000-0000-0000000000b3', 'beto@x.com'), ('00000000-0000-0000-0000-0000000000b4', 'fora@x.com');
update public.profiles set full_name = 'Ana' where email = 'ana@x.com';
insert into public.records (id, entity, data, created_by) values
  ('c0000000-0000-0000-0000-000000000021', 'Campanha',
   '{"title":"Chat","master_email":"mestre2@x.com","members":[{"user_email":"ana@x.com"},{"user_email":"beto@x.com"}]}', 'mestre2@x.com');
create or replace function test.c(nome text) returns void language sql as $$
  select test.as_user(nome || '@x.com', case nome
    when 'mestre2' then '00000000-0000-0000-0000-0000000000b1' when 'ana' then '00000000-0000-0000-0000-0000000000b2'
    when 'beto' then '00000000-0000-0000-0000-0000000000b3' else '00000000-0000-0000-0000-0000000000b4' end)
$$;
create or replace function test.cid(nome text) returns uuid language sql as $$
  select id from public.table_channels where campaign_id = 'c0000000-0000-0000-0000-000000000021' and name = nome
$$;
grant execute on all functions in schema test to anon, authenticated;
set role authenticated;

-- Canais
select test.c('ana');
select test.check('primeira visita cria o canal geral', (select count(*) from public.table_list_channels('c0000000-0000-0000-0000-000000000021')) = 1);
select test.check('visitar de novo não duplica o geral', (select count(*) from public.table_list_channels('c0000000-0000-0000-0000-000000000021')) = 1);
select test.check('pessoas da campanha com papel',
  (select count(*) = 3 and count(*) filter (where role = 'master') = 1 from public.table_campaign_people('c0000000-0000-0000-0000-000000000021')));
select test.fails('jogadora não cria canal',
  $q$ select public.table_create_channel('c0000000-0000-0000-0000-000000000021', 'segredo', array['00000000-0000-0000-0000-0000000000b2']::uuid[]) $q$);

select test.c('mestre2');
select public.table_create_channel('c0000000-0000-0000-0000-000000000021', 'sussurros', array['00000000-0000-0000-0000-0000000000b2']::uuid[]);
select test.fails('mestre não põe quem é de fora num canal',
  $q$ select public.table_create_channel('c0000000-0000-0000-0000-000000000021', 'x', array['00000000-0000-0000-0000-0000000000b4']::uuid[]) $q$);
select test.check('mestre vê o canal privado que criou', (select count(*) from public.table_list_channels('c0000000-0000-0000-0000-000000000021')) = 2);

select test.c('ana');
select test.check('ana (membro) vê o privado', (select count(*) from public.table_channels) = 2);
select test.c('beto');
select test.check('beto não vê o privado', (select count(*) from public.table_channels) = 1);

-- Mensagens
select test.c('ana');
select public.table_send_message(test.cid('sussurros'), 'a chave está no poço', null, '11111111-1111-1111-1111-111111111111');
select public.table_send_message(test.cid('sussurros'), 'a chave está no poço', null, '11111111-1111-1111-1111-111111111111');
select test.check('reenviar com o mesmo client_id não duplica', (select count(*) from public.table_messages) = 1);
select test.check('mensagem guarda o nome de quem escreveu', (select author_name from public.table_messages limit 1) = 'Ana');
insert into test.vars select 'msg_priv', id::text from public.table_messages where body = 'a chave está no poço';
select public.table_send_message(test.cid('geral'), 'olá mesa');

select test.c('beto');
select test.check('beto lê o geral e NÃO lê o privado',
  (select count(*) = 1 and bool_and(body = 'olá mesa') from public.table_messages));
select test.fails('beto não escreve no privado', format($q$ select public.table_send_message(%L, 'invadi') $q$, test.cid('sussurros')));
select test.fails('beto não reage a mensagem do privado (mesmo sabendo o id)',
  $q$ select public.table_toggle_reaction(test.v('msg_priv')::uuid, '👍') $q$);
select test.fails('beto não apaga mensagem do privado (mesmo sabendo o id)',
  $q$ select public.table_delete_message(test.v('msg_priv')::uuid) $q$);
select test.fails('beto não edita a mensagem da ana', $q$ select public.table_edit_message((select id from public.table_messages where body = 'olá mesa'), 'editado') $q$);
select test.fails('beto não apaga a mensagem da ana', $q$ select public.table_delete_message((select id from public.table_messages where body = 'olá mesa')) $q$);

select public.table_toggle_reaction((select id from public.table_messages where body = 'olá mesa'), '🎲');
select test.check('reagir', (select count(*) from public.table_reactions) = 1);
select public.table_toggle_reaction((select id from public.table_messages where body = 'olá mesa'), '🎲');
select test.check('reagir de novo tira a reação', (select count(*) from public.table_reactions) = 0);
select test.fails('emoji fora da lista é recusado', $q$ select public.table_toggle_reaction((select id from public.table_messages where body = 'olá mesa'), '💀') $q$);
select public.table_send_message(test.cid('geral'), 'respondendo', (select id from public.table_messages where body = 'olá mesa'));
select test.check('resposta aponta para a mensagem original',
  (select reply_to = (select id from public.table_messages where body = 'olá mesa') from public.table_messages where body = 'respondendo'));

-- Editar e apagar
select test.c('ana');
select test.fails('resposta a mensagem de outro canal é recusada (ana pode escrever nos dois)',
  format($q$ select public.table_send_message(%L, 'oi', (select id from public.table_messages where body = 'olá mesa')) $q$, test.cid('sussurros')));
select public.table_edit_message((select id from public.table_messages where body = 'olá mesa'), 'olá, mesa!');
select test.check('ana edita a própria mensagem', (select body = 'olá, mesa!' and edited_at is not null from public.table_messages where body like 'olá, mesa%'));
select public.table_toggle_reaction((select id from public.table_messages where body = 'olá, mesa!'), '👍');
select test.c('mestre2');
select public.table_delete_message((select id from public.table_messages where body = 'olá, mesa!'));
select test.check('mestre apaga: o texto some do banco e as reações também',
  (select count(*) = 0 from public.table_messages where body like 'olá, mesa%')
  and (select count(*) from public.table_messages where deleted_at is not null and body = '(mensagem apagada)') = 1
  and (select count(*) from public.table_reactions) = 0);

-- Limite de envio (beto já mandou 1 mensagem; mais 9 fecham 10 em 10 segundos)
select test.c('beto');
do $$ begin for i in 1..9 loop perform public.table_send_message(test.cid('geral'), 'spam ' || i); end loop; end $$;
select test.fails('11ª mensagem em 10 segundos é bloqueada', format($q$ select public.table_send_message(%L, 'spam 11') $q$, test.cid('geral')));

-- A conversa direta é única por dupla e por campanha. A moderação do mestre não se aplica aqui.
select test.c('ana');
select test.fails('não abre conversa direta consigo',
  $q$ select public.table_direct_channel('c0000000-0000-0000-0000-000000000021', auth.uid()) $q$);
select test.fails('não abre conversa direta com pessoa de fora',
  $q$ select public.table_direct_channel('c0000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-0000000000b4') $q$);
insert into test.vars values ('dm', public.table_direct_channel('c0000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-0000000000b3'));
select public.table_send_message(test.v('dm')::uuid, 'pista da Ana', null, '11111111-1111-1111-1111-111111111112');
insert into test.vars select 'dm_id', id::text from public.table_messages where body = 'pista da Ana';
select test.check('a conversa direta sinaliza mensagem nova', (select last_message_at is not null from public.table_channels where id = test.v('dm')::uuid));
select test.fails('id de reenvio em canal diferente falha sem vazar a mensagem',
  $q$ select public.table_send_message(test.cid('geral'), 'outra', null, '11111111-1111-1111-1111-111111111112') $q$);
select test.fails('não pode responder no geral citando mensagem direta',
  $q$ select public.table_send_message(test.cid('geral'), 'resposta', test.v('dm_id')::uuid) $q$);
select test.c('beto');
select test.check('destinatário encontra o mesmo canal ao iniciar conversa',
  public.table_direct_channel('c0000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-0000000000b2') = test.v('dm')::uuid);
select test.check('destinatário lê a mensagem direta', (select body = 'pista da Ana' from public.table_messages where id = test.v('dm_id')::uuid));
select public.table_toggle_reaction(test.v('dm_id')::uuid, '👍');
select test.c('mestre2');
select test.check('mestre não vê conversa alheia na lista',
  not exists (select 1 from public.table_list_channels('c0000000-0000-0000-0000-000000000021') where id = test.v('dm')::uuid));
select test.check('mestre não vê mensagens diretas alheias nem reações',
  not exists (select 1 from public.table_messages where id = test.v('dm_id')::uuid)
  and not exists (select 1 from public.table_reactions where message_id = test.v('dm_id')::uuid));
select test.fails('mestre não se inclui em conversa alheia',
  $q$ insert into public.table_channel_members values(test.v('dm')::uuid, auth.uid()) $q$);
select test.fails('mestre não escreve em conversa alheia', $q$ select public.table_send_message(test.v('dm')::uuid, 'oi') $q$);
select test.fails('mestre não apaga mensagem direta alheia', $q$ select public.table_delete_message(test.v('dm_id')::uuid) $q$);
select test.u('adm');
select test.check('admin não lê conversas privadas de outros',
  not exists (select 1 from public.table_channels where id = test.v('dm')::uuid)
  and not exists (select 1 from public.table_messages where id = test.v('dm_id')::uuid));
select test.c('beto');
select public.leave_campaign('c0000000-0000-0000-0000-000000000021');
select test.check('sair da campanha revoga acesso ao histórico da conversa direta',
  not exists (select 1 from public.table_messages where id = test.v('dm_id')::uuid));
select test.c('ana');
select test.fails('não envia para alguém que saiu da campanha', $q$ select public.table_send_message(test.v('dm')::uuid, 'oi') $q$);

-- Quem é de fora
select test.c('fora');
select test.fails('quem é de fora não lista canais', $q$ select * from public.table_list_channels('c0000000-0000-0000-0000-000000000021') $q$);
select test.check('quem é de fora não lê mensagens', (select count(*) from public.table_messages) = 0);
select test.check('quem é de fora não vê as pessoas da campanha', (select count(*) from public.table_campaign_people('c0000000-0000-0000-0000-000000000021')) = 0);
select test.fails('ninguém escreve direto na tabela',
  format($q$ insert into public.table_messages (channel_id, body) values (%L, 'x') $q$, test.cid('geral')));

set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select test.fails('anônimo não lê mensagens', $q$ select * from public.table_messages $q$);
select test.fails('anônimo não abre conversa direta',
  $q$ select public.table_direct_channel('c0000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-0000000000b2') $q$);
select test.fails('anônimo não envia', $q$ select public.table_send_message('00000000-0000-0000-0000-000000000000', 'x') $q$);
reset role;
