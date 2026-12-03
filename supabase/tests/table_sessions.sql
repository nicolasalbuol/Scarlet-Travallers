-- Testes do Scarlet-Table · sessões. Rodam num Postgres de teste (PGlite): npm run test:db
-- Cada "ok" é conferido; qualquer falha interrompe com "FALHOU: ...".

reset role;
select set_config('request.jwt.claims', '', false);
create schema if not exists test;
create table if not exists test.results (n serial, name text, detail text);
create table if not exists test.vars (k text primary key, v text);
grant usage on schema test to anon, authenticated;
grant all on test.results, test.vars to anon, authenticated;
grant usage on all sequences in schema test to anon, authenticated;
create or replace function test.as_user(e text, id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', id, 'email', e, 'role', 'authenticated')::text, false);
$$;
create or replace function test.check(name text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALHOU: %', name; end if;
  insert into test.results (name) values (name);
end $$;
create or replace function test.fails(name text, q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    insert into test.results (name, detail) values (name, sqlerrm); return;
  end;
  raise exception 'FALHOU (deveria ser bloqueado): %', name;
end $$;
create or replace function test.v(key text) returns text language sql as $$ select v from test.vars where k = key $$;
create or replace function test.u(nome text) returns void language sql as $$
  select test.as_user(nome || '@x.com', case nome
    when 'mestre' then '00000000-0000-0000-0000-0000000000a1' when 'jogadora' then '00000000-0000-0000-0000-0000000000a2'
    when 'adm' then '00000000-0000-0000-0000-0000000000a3' else '00000000-0000-0000-0000-0000000000a4' end)
$$;
create or replace function test.s() returns uuid language sql as $$ select test.v('s1')::uuid $$;
grant execute on all functions in schema test to anon, authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@x.com'), ('00000000-0000-0000-0000-0000000000a2', 'jogadora@x.com'),
  ('00000000-0000-0000-0000-0000000000a3', 'adm@x.com'), ('00000000-0000-0000-0000-0000000000a4', 'estranho@x.com');
update public.profiles set role = 'admin' where email = 'adm@x.com';
update public.profiles set full_name = 'Jogadora Um' where email = 'jogadora@x.com';
insert into public.records (id, entity, data, created_by) values
  ('c0000000-0000-0000-0000-000000000001', 'Campanha',
   '{"title":"Campanha 1","master_email":"Mestre@X.com","members":[{"user_email":"jogadora@x.com","character_id":""}]}', 'mestre@x.com'),
  ('c0000000-0000-0000-0000-000000000002', 'Campanha', '{"title":"Outra","master_email":"estranho@x.com","members":[]}', 'estranho@x.com');
set role authenticated;

-- Papéis
select test.u('mestre');
select test.check('mestre (e-mail com maiúsculas na campanha) é master', public.table_role('c0000000-0000-0000-0000-000000000001') = 'master');
select test.u('jogadora');
select test.check('membro é player', public.table_role('c0000000-0000-0000-0000-000000000001') = 'player');
select test.u('adm');
select test.check('ADM do site não ganha acesso automático', public.table_role('c0000000-0000-0000-0000-000000000001') is null);

-- Criar
select test.u('mestre');
insert into test.vars values ('s1', public.table_create_session('c0000000-0000-0000-0000-000000000001', '  Sessão 1 ', 'Abertura', '2026-12-10 20:00-03'));
select test.check('mestre cria sessão agendada', (select title = 'Sessão 1' and status = 'scheduled' from public.table_sessions where id = test.s()));
select test.fails('título vazio é recusado', $q$ select public.table_create_session('c0000000-0000-0000-0000-000000000001', '  ') $q$);
select test.fails('ninguém escreve direto na tabela',
  $q$ insert into public.table_sessions (campaign_id, title) values ('c0000000-0000-0000-0000-000000000001', 'x') $q$);
select test.u('jogadora');
select test.fails('jogadora não cria sessão', $q$ select public.table_create_session('c0000000-0000-0000-0000-000000000001', 'golpe') $q$);
select test.check('jogadora vê a sessão', (select count(*) from public.table_sessions) = 1);
select test.u('estranho');
select test.check('quem não está na campanha não vê', (select count(*) from public.table_sessions) = 0);
select test.fails('quem não está na campanha não confirma presença', format($q$ select public.table_answer_attendance(%L, 'yes') $q$, test.s()));
select test.u('adm');
select test.check('ADM não vê sessões de campanhas alheias', (select count(*) from public.table_sessions) = 0);

-- Presença
select test.u('jogadora');
select public.table_answer_attendance(test.s(), 'maybe');
select public.table_answer_attendance(test.s(), 'yes');
select test.check('jogadora confirma e muda a resposta (uma linha só, com o nome do perfil)',
  (select count(*) = 1 and bool_and(answer = 'yes' and display_name = 'Jogadora Um') from public.table_attendance));
select test.fails('resposta inválida', format($q$ select public.table_answer_attendance(%L, 'talvez') $q$, test.s()));

-- Estados
select test.u('jogadora');
select test.fails('jogadora não inicia', format($q$ select public.table_set_session_status(%L, 'active') $q$, test.s()));
select test.u('mestre');
select test.fails('não pausa sessão que não começou', format($q$ select public.table_set_session_status(%L, 'paused') $q$, test.s()));
select public.table_set_session_status(test.s(), 'active');
select test.check('iniciar marca a hora de início', (select status = 'active' and started_at is not null from public.table_sessions where id = test.s()));
insert into test.vars values ('s2', public.table_create_session('c0000000-0000-0000-0000-000000000001', 'Sessão 2'));
select test.fails('só uma sessão aberta por campanha', format($q$ select public.table_set_session_status(%L, 'active') $q$, test.v('s2')));
select public.table_set_session_status(test.s(), 'paused');
select public.table_set_session_status(test.s(), 'active');
select test.check('pausar e retomar', (select status from public.table_sessions where id = test.s()) = 'active');
select public.table_update_session(test.s(), 'Sessão 1', 'Abertura', null, 'Os viajantes chegaram à Fenda.');
select test.check('mestre escreve o diário', (select journal from public.table_sessions where id = test.s()) = 'Os viajantes chegaram à Fenda.');
select public.table_set_session_status(test.s(), 'ended');
select test.check('encerrar marca a hora do fim', (select status = 'ended' and ended_at is not null from public.table_sessions where id = test.s()));
select test.fails('sessão encerrada não volta', format($q$ select public.table_set_session_status(%L, 'active') $q$, test.s()));
select test.fails('sessão encerrada não se apaga (histórico)', format($q$ select public.table_delete_session(%L) $q$, test.s()));
select test.u('jogadora');
select test.fails('não confirma presença em sessão encerrada', format($q$ select public.table_answer_attendance(%L, 'no') $q$, test.s()));
select test.fails('jogadora não edita o diário', format($q$ select public.table_update_session(%L, 'x', '', null, 'hack') $q$, test.s()));
select test.u('mestre');
select public.table_delete_session(test.v('s2')::uuid);
select test.check('sessão que nunca começou pode ser apagada', (select count(*) from public.table_sessions) = 1);

-- Quem sai da campanha perde o acesso
select test.u('jogadora');
select public.leave_campaign('c0000000-0000-0000-0000-000000000001');
select test.check('quem sai da campanha deixa de ver as sessões', (select count(*) from public.table_sessions) = 0);

-- Anônimo
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select test.fails('anônimo não lê sessões', $q$ select * from public.table_sessions $q$);
select test.fails('anônimo não cria sessão', $q$ select public.table_create_session('c0000000-0000-0000-0000-000000000001', 'x') $q$);
reset role;
