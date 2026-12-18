-- Testes locais do mapa. Reutilizam os usuários e verificadores de table_sessions.sql.
reset role;
select set_config('request.jwt.claims', '', false);
insert into public.records (id, entity, data, created_by) values
  ('c0000000-0000-0000-0000-000000000041', 'Character', '{"name":"Luna"}', 'jogadora@x.com'),
  ('c0000000-0000-0000-0000-000000000042', 'Character', '{"name":"Sol"}', 'estranho@x.com'),
  ('c0000000-0000-0000-0000-000000000043', 'Campanha',
   '{"title":"Mapa","master_email":"mestre@x.com","members":[
     {"user_email":"jogadora@x.com","character_id":"c0000000-0000-0000-0000-000000000041"},
     {"user_email":"estranho@x.com","character_id":"c0000000-0000-0000-0000-000000000042"}]}','mestre@x.com');
set role authenticated;
select test.u('mestre');
insert into test.vars values
  ('map', public.table_create_session('c0000000-0000-0000-0000-000000000043', 'Travessia')),
  ('token', 'c0000000-0000-0000-0000-000000000044'),
  ('marker', 'c0000000-0000-0000-0000-000000000045');

select test.fails('mapa: até o mestre precisa passar pela função',
  $q$ insert into public.table_maps(session_id) values (test.v('map')::uuid) $q$);
select test.fails('mapa: recusa ficha sem vínculo',
  $q$ select public.table_map_action(test.v('map')::uuid, 'add', test.v('token')::uuid, gen_random_uuid(), null, 3, 4) $q$);
select test.fails('mapa: recusa imagens arbitrárias',
  $q$ select public.table_map_action(test.v('map')::uuid, 'image', p_image => 'javascript:alert(1)', p_version => 0) $q$);
select public.table_map_action(test.v('map')::uuid, 'image', p_image => 'https://teste.supabase.co/storage/v1/object/public/uploads/abc.png', p_version => 0);
select public.table_map_action(test.v('map')::uuid, 'add', test.v('token')::uuid,
                              'c0000000-0000-0000-0000-000000000041', 'nome falso', 3, 4);
select public.table_map_action(test.v('map')::uuid, 'add', test.v('token')::uuid,
                              'c0000000-0000-0000-0000-000000000041', 'nome falso', 3, 4);
select test.check('mapa: nome da ficha vem do banco e reenvio não duplica',
  (select tokens->test.v('token')->>'label' = 'Luna' and revision = 2 from public.table_maps where session_id = test.v('map')::uuid));
select test.fails('mapa: segunda peça da mesma ficha é recusada',
  $q$ select public.table_map_action(test.v('map')::uuid, 'add', gen_random_uuid(), 'c0000000-0000-0000-0000-000000000041', null, 2, 2) $q$);
select public.table_map_action(test.v('map')::uuid, 'add', test.v('marker')::uuid, null, 'Monstro', 1, 2);
select test.fails('mapa: recusa imagem com revisão antiga',
  $q$ select public.table_map_action(test.v('map')::uuid, 'image', p_image => '', p_version => 0) $q$);
select test.u('jogadora');
select test.fails('mapa: jogadora não move antes do início',
  $q$ select public.table_map_action(test.v('map')::uuid, 'move', test.v('token')::uuid, null, null, 4, 5, 2) $q$);
select test.u('mestre');
select public.table_set_session_status(test.v('map')::uuid, 'active');
select test.u('jogadora');
select test.check('mapa: jogadora vê a imagem e as peças', (select revision = 3 and image_url like '%/abc.png' from public.table_maps where session_id = test.v('map')::uuid));
select test.fails('mapa: jogadora não altera o fundo',
  $q$ select public.table_map_action(test.v('map')::uuid, 'image', p_image => '', p_version => 3) $q$);
select test.fails('mapa: jogadora não remove uma peça',
  $q$ select public.table_map_action(test.v('map')::uuid, 'remove', test.v('token')::uuid, p_version => 2) $q$);
select test.fails('mapa: jogadora não cria marcadores',
  $q$ select public.table_map_action(test.v('map')::uuid, 'add', gen_random_uuid(), null, 'Tesouro', 2, 1) $q$);
select test.fails('mapa: nem informando a própria ficha como parâmetro se move um marcador',
  $q$ select public.table_map_action(test.v('map')::uuid, 'move', test.v('marker')::uuid, 'c0000000-0000-0000-0000-000000000041', null, 4, 5, 3) $q$);
select test.fails('mapa: recusa posição além da grade',
  $q$ select public.table_map_action(test.v('map')::uuid, 'move', test.v('token')::uuid, null, null, 24, 5, 2) $q$);
select test.fails('mapa: não sobrepõe peças',
  $q$ select public.table_map_action(test.v('map')::uuid, 'move', test.v('token')::uuid, null, null, 1, 2, 2) $q$);
select public.table_map_action(test.v('map')::uuid, 'move', test.v('token')::uuid, null, null, 4, 5, 2);
select test.check('mapa: jogadora movimenta a própria peça sem afetar as outras',
  (select tokens->test.v('token')->>'x' = '4' and tokens->test.v('marker')->>'x' = '1' from public.table_maps where session_id = test.v('map')::uuid));
select test.u('estranho');
select test.fails('mapa: outro membro não move a peça da jogadora',
  $q$ select public.table_map_action(test.v('map')::uuid, 'move', test.v('token')::uuid, null, null, 5, 6, 4) $q$);
select test.u('adm');
select test.check('mapa: administrador de fora da mesa não vê mapas', (select count(*) from public.table_maps) = 0);
select test.fails('mapa: administrador de fora não altera a mesa',
  $q$ select public.table_map_action(test.v('map')::uuid, 'move', test.v('token')::uuid, null, null, 5, 6, 4) $q$);
select test.u('mestre');
select test.fails('mapa: movimento concorrente de versão antiga é recusado',
  $q$ select public.table_map_action(test.v('map')::uuid, 'move', test.v('token')::uuid, null, null, 8, 1, 2) $q$);
select public.table_map_action(test.v('map')::uuid, 'move', test.v('token')::uuid, null, null, 8, 1, 4);
select public.table_map_action(test.v('map')::uuid, 'remove', test.v('marker')::uuid, p_version => 3);
select test.check('mapa: mestre move fichas e remove marcadores',
  (select tokens->test.v('token')->>'x' = '8' and not tokens ? test.v('marker') from public.table_maps where session_id = test.v('map')::uuid));
select test.u('jogadora');
select public.leave_campaign('c0000000-0000-0000-0000-000000000043');
select test.check('mapa: sair da mesa revoga leitura', not exists (select 1 from public.table_maps where session_id = test.v('map')::uuid));
select test.u('mestre');
select public.table_set_session_status(test.v('map')::uuid, 'ended');
select test.fails('mapa: sessão encerrada fica somente para leitura',
  $q$ select public.table_map_action(test.v('map')::uuid, 'remove', test.v('token')::uuid, p_version => 5) $q$);
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select test.fails('mapa: visitante não lê', $q$ select * from public.table_maps $q$);
select test.fails('mapa: visitante não usa a função', $q$ select public.table_map_action(test.v('map')::uuid, 'image') $q$);
reset role;
