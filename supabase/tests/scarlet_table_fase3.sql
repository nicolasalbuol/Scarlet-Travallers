-- Testes do Scarlet-Table (Fase 3): fichas do Travellers na mesa.
-- Roda depois dos testes das Fases 1 e 2 (usa o esquema "test"). npm run test:db

reset role;
select set_config('request.jwt.claims', '', false);
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'mestre4@x.com'),
  ('00000000-0000-0000-0000-0000000000d2', 'comestre4@x.com'),
  ('00000000-0000-0000-0000-0000000000d3', 'jogadora4@x.com'),
  ('00000000-0000-0000-0000-0000000000d4', 'observador4@x.com'),
  ('00000000-0000-0000-0000-0000000000d5', 'outro4@x.com'),
  ('00000000-0000-0000-0000-0000000000d6', 'defora4@x.com');
insert into public.records (id, entity, data, created_by) values
  ('c0000000-0000-0000-0000-000000000004', 'Campanha',
   '{"title":"Campanha 4","master_email":"mestre4@x.com","members":[{"user_email":"comestre4@x.com","character_id":""},{"user_email":"jogadora4@x.com","character_id":""},{"user_email":"outro4@x.com","character_id":""}]}',
   'mestre4@x.com'),
  ('f0000000-0000-0000-0000-000000000001', 'Character',
   '{"name":"Lyra","race":"Humana","char_class":"Arcanista","level":3,"lore":"segredo da Lyra","pv":{"total":20,"current":15},"share_token":"SHARETOKEN1234","edit_token":"EDITTOKEN12345"}',
   'jogadora4@x.com'),
  ('f0000000-0000-0000-0000-000000000002', 'Character', '{"name":"Bran","level":2}', 'outro4@x.com'),
  ('f0000000-0000-0000-0000-000000000003', 'Character', '{"name":"Ficha de fora","level":9}', 'defora4@x.com'),
  ('f0000000-0000-0000-0000-000000000004', 'Character', '{"name":"Ficha do observador","level":1}', 'observador4@x.com');

create or replace function test.u4(nome text) returns void language sql as $$
  select test.as_user(nome || '@x.com', case nome
    when 'mestre4' then '00000000-0000-0000-0000-0000000000d1' when 'comestre4' then '00000000-0000-0000-0000-0000000000d2'
    when 'jogadora4' then '00000000-0000-0000-0000-0000000000d3' when 'observador4' then '00000000-0000-0000-0000-0000000000d4'
    when 'outro4' then '00000000-0000-0000-0000-0000000000d5' else '00000000-0000-0000-0000-0000000000d6' end)
$$;
create or replace function test.t4() returns uuid language sql as $$ select test.v('mesa4')::uuid $$;
grant execute on all functions in schema test to anon, authenticated;
set role authenticated;

-- Preparação: mestre, co-mestre, duas jogadoras e um observador
select test.u4('mestre4');
insert into test.vars values ('mesa4', public.st_create_table('c0000000-0000-0000-0000-000000000004', 'Mesa 4', ''));
insert into test.vars values ('conv4j', public.st_create_invitation(test.t4(), 'player', 24));
insert into test.vars values ('conv4o', public.st_create_invitation(test.t4(), 'observer', 24));
select test.u4('comestre4');   select public.st_accept_invitation(test.v('conv4j'));
select test.u4('jogadora4');   select public.st_accept_invitation(test.v('conv4j'));
select test.u4('outro4');      select public.st_accept_invitation(test.v('conv4j'));
select test.u4('observador4'); select public.st_accept_invitation(test.v('conv4o'));
select test.u4('mestre4');
select public.st_set_member_role(test.t4(), '00000000-0000-0000-0000-0000000000d2', 'master');

-- ---------------------------------------------------------------------
-- Vincular fichas
-- ---------------------------------------------------------------------
select test.u4('jogadora4');
select public.st_link_character(test.t4(), 'f0000000-0000-0000-0000-000000000001');
select test.check('jogadora vincula a própria ficha',
  (select character_id from public.st_table_members where table_id = test.t4() and user_id = '00000000-0000-0000-0000-0000000000d3')
  = 'f0000000-0000-0000-0000-000000000001');
select test.fails('jogadora não vincula ficha de outra pessoa',
  format($q$ select public.st_link_character(%L, 'f0000000-0000-0000-0000-000000000002') $q$, test.t4()));
select test.fails('ninguém troca a ficha direto na tabela',
  format($q$ update public.st_table_members set character_id = 'f0000000-0000-0000-0000-000000000003' where table_id = %L $q$, test.t4()));

select test.u4('outro4');
select public.st_link_character(test.t4(), 'f0000000-0000-0000-0000-000000000002');

select test.u4('observador4');
select test.fails('observador não vincula ficha',
  format($q$ select public.st_link_character(%L, 'f0000000-0000-0000-0000-000000000004') $q$, test.t4()));

select test.u4('defora4');
select test.fails('quem não está na mesa não vincula',
  format($q$ select public.st_link_character(%L, 'f0000000-0000-0000-0000-000000000003') $q$, test.t4()));

-- ---------------------------------------------------------------------
-- Quem vê o quê
-- ---------------------------------------------------------------------
select test.u4('jogadora4');
select test.check('jogadora vê as duas fichas da mesa', (select count(*) from public.st_table_characters(test.t4())) = 2);
select test.check('jogadora vê a própria ficha completa',
  (select sheet->>'lore' from public.st_table_characters(test.t4()) where is_mine) = 'segredo da Lyra');
select test.check('jogadora vê só o resumo da ficha da outra',
  (select sheet is null and summary->>'name' = 'Bran' from public.st_table_characters(test.t4()) where not is_mine));
select test.check('os tokens de compartilhamento nunca saem',
  (select not (sheet ? 'share_token') and not (sheet ? 'edit_token') from public.st_table_characters(test.t4()) where is_mine));

select test.u4('comestre4');
select test.check('co-mestre vê as fichas completas', (select count(*) from public.st_table_characters(test.t4()) where sheet is not null) = 2);
select test.check('co-mestre vê a vida atual da ficha', (select (sheet->'pv'->>'current')::int from public.st_table_characters(test.t4()) where summary->>'name' = 'Lyra') = 15);
select test.check('regra do Travellers intacta: co-mestre continua sem ler a ficha direto',
  (select count(*) from public.records where id = 'f0000000-0000-0000-0000-000000000001') = 0);
-- A mesa só dá leitura: tentar editar a ficha pelo caminho do Travellers não muda nada.
select test.check('co-mestre não edita a ficha',
  (select count(*) from public.merge_record('f0000000-0000-0000-0000-000000000001', '{"name":"hack"}')) = 0);

select test.u4('mestre4');
select test.check('mestre da campanha vê as fichas completas', (select count(*) from public.st_table_characters(test.t4()) where sheet is not null) = 2);

select test.u4('observador4');
select test.check('observador vê só os resumos',
  (select count(*) = 2 and bool_and(sheet is null) from public.st_table_characters(test.t4())));

select test.u4('defora4');
select test.check('quem não está na mesa não vê nada', (select count(*) from public.st_table_characters(test.t4())) = 0);

-- ---------------------------------------------------------------------
-- Tirar a ficha, apagar a ficha, histórico
-- ---------------------------------------------------------------------
select test.u4('jogadora4');
select public.st_link_character(test.t4(), null);
select test.check('tirar a ficha da mesa', (select count(*) from public.st_table_characters(test.t4())) = 1);
select test.check('a ficha original continua inteira',
  (select data->>'name' = 'Lyra' and data->>'edit_token' = 'EDITTOKEN12345' from public.records where id = 'f0000000-0000-0000-0000-000000000001'));

select test.u4('outro4');
delete from public.records where id = 'f0000000-0000-0000-0000-000000000002';
select test.check('ficha apagada some da mesa sozinha', (select count(*) from public.st_table_characters(test.t4())) = 0);

select test.u4('mestre4');
select test.check('histórico registra quando a ficha entra e sai',
  (select count(*) filter (where kind = 'character_linked') = 2 and count(*) filter (where kind = 'character_unlinked') >= 1
     from public.st_table_events where table_id = test.t4()));
select test.check('histórico diz o nome da ficha',
  exists (select 1 from public.st_table_events where table_id = test.t4() and kind = 'character_linked' and detail->>'character' = 'Lyra'));

-- ---------------------------------------------------------------------
-- Anônimo
-- ---------------------------------------------------------------------
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select test.fails('anônimo não lê as fichas da mesa', format($q$ select * from public.st_table_characters(%L) $q$, test.t4()));
select test.fails('anônimo não vincula ficha', format($q$ select public.st_link_character(%L, null) $q$, test.t4()));

reset role;
