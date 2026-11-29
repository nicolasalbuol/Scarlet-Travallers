-- Testes do Scarlet-Table (Fase 2): gerenciar mesas, dono, sessão e histórico.
-- Roda depois de scarlet_table.sql (usa o esquema "test" criado lá). npm run test:db

reset role;
select set_config('request.jwt.claims', '', false);
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'dono@x.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'comestre@x.com'),
  ('00000000-0000-0000-0000-0000000000b3', 'jogadora@x.com'),
  ('00000000-0000-0000-0000-0000000000b4', 'de.fora@x.com');
insert into public.records (id, entity, data, created_by) values
  ('c0000000-0000-0000-0000-000000000003', 'Campanha',
   '{"title":"Campanha 3","master_email":"dono@x.com","members":[{"user_email":"comestre@x.com","character_id":""},{"user_email":"jogadora@x.com","character_id":""}]}',
   'dono@x.com');

-- Atalhos de usuário
create or replace function test.dono() returns void language sql as $$ select test.as_user('dono@x.com', '00000000-0000-0000-0000-0000000000b1') $$;
create or replace function test.comestre() returns void language sql as $$ select test.as_user('comestre@x.com', '00000000-0000-0000-0000-0000000000b2') $$;
create or replace function test.jogadora() returns void language sql as $$ select test.as_user('jogadora@x.com', '00000000-0000-0000-0000-0000000000b3') $$;
create or replace function test.de_fora() returns void language sql as $$ select test.as_user('de.fora@x.com', '00000000-0000-0000-0000-0000000000b4') $$;
create or replace function test.t() returns uuid language sql as $$ select test.v('mesa3')::uuid $$;
grant execute on all functions in schema test to anon, authenticated;
set role authenticated;

-- ---------------------------------------------------------------------
-- Preparação: mesa com dono, co-mestre e jogadora
-- ---------------------------------------------------------------------
select test.dono();
insert into test.vars values ('mesa3', public.st_create_table('c0000000-0000-0000-0000-000000000003', 'Mesa 3', ''));
insert into test.vars values ('conv3', public.st_create_invitation(test.t(), 'player', 24));
select test.comestre();
select public.st_accept_invitation(test.v('conv3'));
select test.jogadora();
select public.st_accept_invitation(test.v('conv3'));
select test.dono();
select public.st_set_member_role(test.t(), '00000000-0000-0000-0000-0000000000b2', 'master');
select test.check('preparação: co-mestre é mestre', (select role from public.st_table_members where user_id = '00000000-0000-0000-0000-0000000000b2' and table_id = test.t()) = 'master');
select test.check('quem criou é dono', public.st_can_own(test.t()));

-- ---------------------------------------------------------------------
-- O que qualquer mestre pode (co-mestre)
-- ---------------------------------------------------------------------
select test.comestre();
select test.check('co-mestre não é dono', not public.st_can_own(test.t()));
select public.st_update_table(test.t(), '  Mesa Três ', 'Nova descrição', 'https://exemplo.com/capa.png', '');
select test.check('co-mestre edita a mesa', (select name = 'Mesa Três' and description = 'Nova descrição' and rpg_system = 'Scarlet Travellers' from public.st_tables where id = test.t()));
select test.fails('capa com "javascript:" é recusada',
  format($q$ select public.st_update_table(%L, 'x', '', 'javascript:alert(1)', '') $q$, test.t()));
select test.fails('capa com "data:" é recusada',
  format($q$ select public.st_update_table(%L, 'x', '', 'data:image/png;base64,AAA', '') $q$, test.t()));

select public.st_set_session_state(test.t(), 'live');
select test.check('co-mestre inicia a sessão', (select session_state from public.st_tables where id = test.t()) = 'live');
select public.st_set_archived(test.t(), true);
select test.check('arquivar encerra a sessão', (select archived_at is not null and session_state = 'ended' from public.st_tables where id = test.t()));
select test.fails('mesa arquivada não inicia sessão',
  format($q$ select public.st_set_session_state(%L, 'live') $q$, test.t()));
select public.st_set_archived(test.t(), false);
select public.st_set_session_state(test.t(), 'live');
select test.check('reabrir a mesa e reabrir a sessão', (select archived_at is null and session_state = 'live' from public.st_tables where id = test.t()));
select public.st_set_session_state(test.t(), 'ended');
select test.fails('estado de sessão inválido',
  format($q$ select public.st_set_session_state(%L, 'idle') $q$, test.t()));

-- O que só o dono pode
select test.fails('co-mestre não exclui', format($q$ select public.st_delete_table(%L) $q$, test.t()));
select test.fails('co-mestre não duplica', format($q$ select public.st_duplicate_table(%L) $q$, test.t()));
select test.fails('co-mestre não transfere', format($q$ select public.st_transfer_table(%L, '00000000-0000-0000-0000-0000000000b3') $q$, test.t()));
select test.fails('co-mestre não tira o dono',
  format($q$ select public.st_remove_member(%L, '00000000-0000-0000-0000-0000000000b1') $q$, test.t()));
select test.fails('co-mestre não rebaixa o dono',
  format($q$ select public.st_set_member_role(%L, '00000000-0000-0000-0000-0000000000b1', 'observer') $q$, test.t()));

-- ---------------------------------------------------------------------
-- Jogadora e quem é de fora
-- ---------------------------------------------------------------------
select test.jogadora();
select test.fails('jogadora não edita', format($q$ select public.st_update_table(%L, 'x', '', '', '') $q$, test.t()));
select test.fails('jogadora não arquiva', format($q$ select public.st_set_archived(%L, true) $q$, test.t()));
select test.fails('jogadora não inicia sessão', format($q$ select public.st_set_session_state(%L, 'live') $q$, test.t()));
select test.fails('jogadora não exclui', format($q$ select public.st_delete_table(%L) $q$, test.t()));
select test.check('jogadora não lê o histórico', (select count(*) from public.st_table_events where table_id = test.t()) = 0);
select test.fails('ninguém escreve no histórico direto',
  format($q$ insert into public.st_table_events (table_id, kind) values (%L, 'falso') $q$, test.t()));

select test.de_fora();
select test.fails('quem é de fora não exclui', format($q$ select public.st_delete_table(%L) $q$, test.t()));
select test.check('quem é de fora não é dono', not public.st_can_own(test.t()));

-- ---------------------------------------------------------------------
-- Histórico escrito sozinho
-- ---------------------------------------------------------------------
select test.comestre();
select test.check('histórico registra tudo o que aconteceu',
  (select array_agg(distinct kind) @> array['table_created', 'member_joined', 'member_role_changed', 'invite_created',
     'table_updated', 'session_started', 'session_ended', 'table_archived', 'table_unarchived']
     from public.st_table_events where table_id = test.t()));
select test.check('histórico guarda quem fez',
  (select actor_name from public.st_table_events where table_id = test.t() and kind = 'table_updated' limit 1) = 'comestre');
select test.check('histórico diz o que foi editado',
  (select detail->'fields' from public.st_table_events where table_id = test.t() and kind = 'table_updated' limit 1)
  = '["nome", "descrição", "capa"]'::jsonb);

-- ---------------------------------------------------------------------
-- Dono: não sai sem transferir; duplica; transfere; exclui
-- ---------------------------------------------------------------------
select test.dono();
select test.fails('dono não sai sem transferir', format($q$ select public.st_leave_table(%L) $q$, test.t()));

insert into test.vars values ('copia', public.st_duplicate_table(test.t()));
select test.check('duplicar cria a cópia sem os participantes',
  (select name = 'Mesa Três (cópia)' and description = 'Nova descrição' from public.st_tables where id = test.v('copia')::uuid)
  and (select count(*) from public.st_table_members where table_id = test.v('copia')::uuid) = 1);
select test.check('cópia registra de onde veio',
  exists (select 1 from public.st_table_events where table_id = test.v('copia')::uuid and kind = 'table_duplicated' and detail->>'from' = 'Mesa Três'));

select test.fails('não transfere para quem não está na mesa',
  format($q$ select public.st_transfer_table(%L, '00000000-0000-0000-0000-0000000000b4') $q$, test.t()));
select public.st_transfer_table(test.t(), '00000000-0000-0000-0000-0000000000b3');
select test.check('transferir faz a jogadora virar mestre e dona',
  (select owner_id from public.st_tables where id = test.t()) = '00000000-0000-0000-0000-0000000000b3'
  and (select role from public.st_table_members where table_id = test.t() and user_id = '00000000-0000-0000-0000-0000000000b3') = 'master');
select test.check('transferência fica no histórico',
  exists (select 1 from public.st_table_events where table_id = test.t() and kind = 'owner_transferred' and detail->>'to' = 'jogadora'));

select test.jogadora();
select test.check('nova dona pode excluir', public.st_can_own(test.t()));
select test.fails('nova dona não exclui a cópia do outro', format($q$ select public.st_delete_table(%L) $q$, test.v('copia')));

select test.comestre();
select public.st_leave_table(test.t());
select test.check('co-mestre sai e isso fica no histórico',
  (select count(*) from public.st_table_members where table_id = test.t() and user_id = '00000000-0000-0000-0000-0000000000b2') = 0);

select test.jogadora();
select test.check('saída registrada', exists (select 1 from public.st_table_events where table_id = test.t() and kind = 'member_left'));
select public.st_delete_table(test.t());
select test.check('excluir apaga a mesa, os participantes, os convites e o histórico',
  (select count(*) from public.st_tables where id = test.t()) = 0);
reset role;
select test.check('nada sobra da mesa excluída',
  (select count(*) from public.st_table_members where table_id = test.v('mesa3')::uuid) = 0
  and (select count(*) from public.st_invitations where table_id = test.v('mesa3')::uuid) = 0
  and (select count(*) from public.st_table_events where table_id = test.v('mesa3')::uuid) = 0);
set role authenticated;

-- ---------------------------------------------------------------------
-- Anônimo
-- ---------------------------------------------------------------------
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select test.fails('anônimo não lê histórico', $q$ select * from public.st_table_events $q$);
select test.fails('anônimo não edita', format($q$ select public.st_update_table(%L, 'x', '', '', '') $q$, test.v('copia')));
select test.fails('anônimo não exclui', format($q$ select public.st_delete_table(%L) $q$, test.v('copia')));

reset role;
