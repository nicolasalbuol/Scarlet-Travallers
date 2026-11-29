-- Testes do Scarlet-Table (Fase 1): mesas, papéis e convites.
-- Rodam num Postgres de teste (nunca no Supabase de verdade): npm run test:db
-- Cada "ok" é conferido; qualquer falha interrompe com "FALHOU: ...".

-- ---------------------------------------------------------------------
-- Preparação (como superusuário)
-- ---------------------------------------------------------------------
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
  begin
    execute q;
  exception when others then
    insert into test.results (name, detail) values (name, sqlerrm);
    return;
  end;
  raise exception 'FALHOU (deveria ser bloqueado): %', name;
end $$;
create or replace function test.v(key text) returns text language sql as $$ select v from test.vars where k = key $$;
grant execute on all functions in schema test to anon, authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'adm@x.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'mestre@x.com'),
  ('00000000-0000-0000-0000-0000000000a3', 'jogador@x.com'),
  ('00000000-0000-0000-0000-0000000000a4', 'estranho@x.com'),
  ('00000000-0000-0000-0000-0000000000a5', 'outro.mestre@x.com');
update public.profiles set role = 'admin' where email = 'adm@x.com';

insert into public.records (id, entity, data, created_by) values
  ('c0000000-0000-0000-0000-000000000001', 'Campanha',
   '{"title":"Campanha 1","master_email":"mestre@x.com","invite_code":"CAMP0001","members":[{"user_email":"jogador@x.com","user_name":"Jogador","character_id":"","character_name":""}]}',
   'mestre@x.com'),
  ('c0000000-0000-0000-0000-000000000002', 'Campanha',
   '{"title":"Campanha 2","master_email":"outro.mestre@x.com","invite_code":"CAMP0002","members":[]}',
   'outro.mestre@x.com');

set role authenticated;

-- ---------------------------------------------------------------------
-- Criar mesa
-- ---------------------------------------------------------------------
select test.as_user('mestre@x.com', '00000000-0000-0000-0000-0000000000a2');
insert into test.vars values ('mesa1', public.st_create_table('c0000000-0000-0000-0000-000000000001', 'Mesa de Sexta', 'Primeira mesa'));
select test.check('mestre cria mesa na própria campanha', test.v('mesa1') is not null);
select test.check('quem cria vira mestre', public.st_role(test.v('mesa1')::uuid) = 'master');
select test.check('mestre vê a mesa', (select count(*) from public.st_tables) = 1);
select test.check('lista do painel traz campanha, papel e participantes',
  (select campaign_title = 'Campanha 1' and my_role = 'master' and members = 1 from public.st_list_my_tables()));

select test.as_user('jogador@x.com', '00000000-0000-0000-0000-0000000000a3');
select test.fails('jogador não cria mesa na campanha do mestre',
  $q$ select public.st_create_table('c0000000-0000-0000-0000-000000000001', 'Golpe', '') $q$);
select test.check('participante da campanha não vê a mesa antes de entrar', (select count(*) from public.st_tables) = 0);
select test.check('sem papel antes de entrar', public.st_role(test.v('mesa1')::uuid) is null);

select test.as_user('estranho@x.com', '00000000-0000-0000-0000-0000000000a4');
select test.fails('estranho não cria mesa em campanha alheia',
  $q$ select public.st_create_table('c0000000-0000-0000-0000-000000000001', 'Golpe', '') $q$);

-- ---------------------------------------------------------------------
-- Escrita direta nas tabelas: sempre bloqueada
-- ---------------------------------------------------------------------
select test.as_user('mestre@x.com', '00000000-0000-0000-0000-0000000000a2');
select test.fails('nome vazio é recusado',
  $q$ select public.st_create_table('c0000000-0000-0000-0000-000000000001', '   ', '') $q$);
select test.fails('nem o mestre insere direto em st_tables',
  $q$ insert into public.st_tables (campaign_id, name) values ('c0000000-0000-0000-0000-000000000001', 'x') $q$);
select test.fails('nem o mestre altera direto st_tables',
  format($q$ update public.st_tables set name = 'x' where id = %L $q$, test.v('mesa1')));
select test.fails('ninguém se adiciona direto em st_table_members',
  format($q$ insert into public.st_table_members (table_id, user_id, role) values (%L, '00000000-0000-0000-0000-0000000000a4', 'master') $q$, test.v('mesa1')));

-- ---------------------------------------------------------------------
-- Convites
-- ---------------------------------------------------------------------
insert into test.vars values ('conv_jogador', public.st_create_invitation(test.v('mesa1')::uuid, 'player', 24));
insert into test.vars values ('conv_obs', public.st_create_invitation(test.v('mesa1')::uuid, 'observer', 24));
select test.check('código com 8 caracteres', length(test.v('conv_jogador')) = 8 and test.v('conv_jogador') ~ '^[A-Z2-9]{8}$');
select test.check('mestre vê os convites', (select count(*) from public.st_invitations) = 2);
select test.fails('papel inválido no convite',
  format($q$ select public.st_create_invitation(%L, 'master', 24) $q$, test.v('mesa1')));

select test.as_user('jogador@x.com', '00000000-0000-0000-0000-0000000000a3');
select test.fails('jogador não cria convite',
  format($q$ select public.st_create_invitation(%L, 'player', 24) $q$, test.v('mesa1')));
select test.check('jogador aceita convite de jogador', public.st_accept_invitation(lower(test.v('conv_jogador'))) = test.v('mesa1')::uuid);
select test.check('agora é jogador', public.st_role(test.v('mesa1')::uuid) = 'player');
select test.check('jogador vê a mesa e os participantes',
  (select count(*) from public.st_tables) = 1 and (select count(*) from public.st_table_members) = 2);
select test.check('jogador não vê os códigos de convite', (select count(*) from public.st_invitations) = 0);
select test.check('aceitar de novo não duplica', public.st_accept_invitation(test.v('conv_jogador')) = test.v('mesa1')::uuid
  and (select count(*) from public.st_table_members) = 2);

select test.as_user('estranho@x.com', '00000000-0000-0000-0000-0000000000a4');
select test.check('estranho entra como observador', public.st_accept_invitation(test.v('conv_obs')) = test.v('mesa1')::uuid);
select test.check('papel de observador', public.st_role(test.v('mesa1')::uuid) = 'observer');
select test.check('observador NÃO entra na campanha nem a enxerga',
  (select count(*) from public.records where id = 'c0000000-0000-0000-0000-000000000001') = 0);
-- (cada conferência num comando separado: funções "stable" não enxergam o que o mesmo comando mudou)
select test.check('convite de jogador aceito pelo observador',
  public.st_accept_invitation(test.v('conv_jogador')) = test.v('mesa1')::uuid);
select test.check('observador promovido a jogador', public.st_role(test.v('mesa1')::uuid) = 'player');
select test.check('e agora participa da campanha',
  (select count(*) from public.records where id = 'c0000000-0000-0000-0000-000000000001') = 1);

-- Código errado: devolve null e, depois de 10 erros, bloqueia.
select test.check('código inexistente devolve null', public.st_accept_invitation('NAOEXISTE') is null);
do $$ begin for i in 1..9 loop perform public.st_accept_invitation('ERRADO' || i); end loop; end $$;
select test.fails('11ª tentativa errada é bloqueada', $q$ select public.st_accept_invitation('ERRADO99') $q$);

-- Convite cancelado e vencido não funcionam.
select test.as_user('mestre@x.com', '00000000-0000-0000-0000-0000000000a2');
insert into test.vars values ('conv_cancelado', public.st_create_invitation(test.v('mesa1')::uuid, 'observer', 24));
select public.st_revoke_invitation((select id from public.st_invitations where code = test.v('conv_cancelado')));
reset role;
insert into test.vars values ('conv_vencido', public.st_new_code());
insert into public.st_invitations (table_id, code, role, expires_at)
  values (test.v('mesa1')::uuid, test.v('conv_vencido'), 'observer', now() - interval '1 hour');
set role authenticated;
select test.as_user('outro.mestre@x.com', '00000000-0000-0000-0000-0000000000a5');
select test.check('convite cancelado não funciona', public.st_accept_invitation(test.v('conv_cancelado')) is null);
select test.check('convite vencido não funciona', public.st_accept_invitation(test.v('conv_vencido')) is null);
select test.check('isolamento: mestre de outra campanha não vê a mesa', (select count(*) from public.st_tables) = 0);
select test.fails('isolamento: mestre de outra campanha não cria convite nela',
  format($q$ select public.st_create_invitation(%L, 'player', 24) $q$, test.v('mesa1')));

-- ---------------------------------------------------------------------
-- Papéis e saída
-- ---------------------------------------------------------------------
select test.as_user('mestre@x.com', '00000000-0000-0000-0000-0000000000a2');
select test.fails('mestre não muda o próprio papel',
  format($q$ select public.st_set_member_role(%L, '00000000-0000-0000-0000-0000000000a2', 'observer') $q$, test.v('mesa1')));
select public.st_set_member_role(test.v('mesa1')::uuid, '00000000-0000-0000-0000-0000000000a4', 'observer');
select test.check('mestre rebaixa participante a observador',
  (select role from public.st_table_members where user_id = '00000000-0000-0000-0000-0000000000a4') = 'observer');
select public.st_remove_member(test.v('mesa1')::uuid, '00000000-0000-0000-0000-0000000000a4');
select test.check('mestre tira participante', (select count(*) from public.st_table_members) = 2);

select test.as_user('estranho@x.com', '00000000-0000-0000-0000-0000000000a4');
select test.check('quem foi tirado perde o acesso', (select count(*) from public.st_tables) = 0);

select test.as_user('jogador@x.com', '00000000-0000-0000-0000-0000000000a3');
select test.fails('jogador não tira ninguém',
  format($q$ select public.st_remove_member(%L, '00000000-0000-0000-0000-0000000000a2') $q$, test.v('mesa1')));
select test.fails('jogador não muda papéis',
  format($q$ select public.st_set_member_role(%L, '00000000-0000-0000-0000-0000000000a3', 'master') $q$, test.v('mesa1')));
select public.leave_campaign('c0000000-0000-0000-0000-000000000001');
select test.check('quem sai da campanha deixa de ser jogador da mesa', public.st_role(test.v('mesa1')::uuid) is null);

select test.as_user('mestre@x.com', '00000000-0000-0000-0000-0000000000a2');
select test.fails('não vira jogador quem não está na campanha',
  format($q$ select public.st_set_member_role(%L, '00000000-0000-0000-0000-0000000000a3', 'player') $q$, test.v('mesa1')));

select test.as_user('adm@x.com', '00000000-0000-0000-0000-0000000000a1');
select test.check('ADM do site é mestre em qualquer mesa', public.st_role(test.v('mesa1')::uuid) = 'master');
select test.check('painel do ADM só lista as mesas dele', (select count(*) from public.st_list_my_tables()) = 0);

-- ---------------------------------------------------------------------
-- Anônimo (sem login)
-- ---------------------------------------------------------------------
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select test.fails('anônimo não lê mesas', $q$ select * from public.st_tables $q$);
select test.fails('anônimo não usa o painel', $q$ select * from public.st_list_my_tables() $q$);
select test.fails('anônimo não aceita convite', $q$ select public.st_accept_invitation('ABCDEFGH') $q$);

reset role;
select count(*) as testes_ok from test.results;
