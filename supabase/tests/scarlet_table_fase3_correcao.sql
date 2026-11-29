-- Testes da correção da Fase 3 (st_table_characters). Roda depois dos outros testes. npm run test:db

reset role;
select set_config('request.jwt.claims', '', false);
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'mestre5@x.com'),
  ('00000000-0000-0000-0000-0000000000e2', 'jogador5@x.com'),
  ('00000000-0000-0000-0000-0000000000e3', 'semperfil5@x.com');
-- Conta antiga, criada antes do gatilho que cria perfis: sem linha em profiles.
delete from public.profiles where id = '00000000-0000-0000-0000-0000000000e3';
insert into public.records (id, entity, data, created_by) values
  ('c0000000-0000-0000-0000-000000000005', 'Campanha',
   '{"title":"Campanha 5","master_email":"mestre5@x.com","invite_code":"CAMP0005","members":[{"user_email":"jogador5@x.com","character_id":""},{"user_email":"semperfil5@x.com","character_id":""}]}',
   'mestre5@x.com'),
  ('f0000000-0000-0000-0000-000000000051', 'Character', '{"name":"Ficha do jogador","lore":"segredo"}', 'jogador5@x.com'),
  ('f0000000-0000-0000-0000-000000000052', 'Character', '{"name":"Ficha sem perfil"}', 'semperfil5@x.com');

create or replace function test.u5(nome text) returns void language sql as $$
  select test.as_user(nome || '@x.com', case nome
    when 'mestre5' then '00000000-0000-0000-0000-0000000000e1'
    when 'jogador5' then '00000000-0000-0000-0000-0000000000e2'
    else '00000000-0000-0000-0000-0000000000e3' end)
$$;
create or replace function test.t5() returns uuid language sql as $$ select test.v('mesa5')::uuid $$;
grant execute on all functions in schema test to anon, authenticated;
set role authenticated;

select test.u5('mestre5');
insert into test.vars values ('mesa5', public.st_create_table('c0000000-0000-0000-0000-000000000005', 'Mesa 5', ''));
insert into test.vars values ('conv5', public.st_create_invitation(test.t5(), 'player', 24));
select test.u5('jogador5');   select public.st_accept_invitation(test.v('conv5'));
select public.st_link_character(test.t5(), 'f0000000-0000-0000-0000-000000000051');
select test.u5('semperfil5'); select public.st_accept_invitation(test.v('conv5'));
select public.st_link_character(test.t5(), 'f0000000-0000-0000-0000-000000000052');

-- Correção 2: conta sem perfil
select test.u5('mestre5');
select test.check('ficha de conta sem perfil aparece na mesa',
  exists (select 1 from public.st_table_characters(test.t5()) where summary->>'name' = 'Ficha sem perfil'));
select test.check('mestre vê as duas fichas', (select count(*) from public.st_table_characters(test.t5())) = 2);

-- Correção 1: jogador sai da campanha
select test.u5('jogador5');
select public.leave_campaign('c0000000-0000-0000-0000-000000000005');
select test.u5('mestre5');
select test.check('quem sai da campanha some da lista de fichas do mestre',
  not exists (select 1 from public.st_table_characters(test.t5()) where summary->>'name' = 'Ficha do jogador'));
select test.check('o resto da mesa continua aparecendo', (select count(*) from public.st_table_characters(test.t5())) = 1);

-- Voltando para a campanha, a ficha volta (o vínculo com a mesa não foi apagado)
select test.u5('jogador5');
select public.join_campaign('CAMP0005');
select test.u5('mestre5');
select test.check('voltou para a campanha, a ficha volta', (select count(*) from public.st_table_characters(test.t5())) = 2);

reset role;
