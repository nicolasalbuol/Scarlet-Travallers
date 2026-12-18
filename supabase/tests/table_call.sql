reset role;
select set_config('request.jwt.claims', '', false);
insert into public.records (id, entity, data, created_by) values
  ('c0000000-0000-4000-8000-000000000061', 'Campanha',
   '{"title":"Voz","master_email":"mestre@x.com","members":[{"user_email":"jogadora@x.com"}]}','mestre@x.com');
set role authenticated;
select test.u('mestre');
insert into test.vars values ('voice', public.table_create_session('c0000000-0000-4000-8000-000000000061', 'Sala'));
select test.fails('chamada: agendada', $q$select public.table_call_access(test.v('voice')::uuid)$q$);
select public.table_set_session_status(test.v('voice')::uuid, 'active');
select test.check('chamada: mestre autorizado na sessão correta',
  public.table_call_access(test.v('voice')::uuid)->>'session_id' = test.v('voice'));
select test.u('adm');
select test.fails('chamada: admin fora da mesa', $q$select public.table_call_access(test.v('voice')::uuid)$q$);
select test.u('estranho');
select test.fails('chamada: estranho', $q$select public.table_call_access(test.v('voice')::uuid)$q$);
select test.u('jogadora');
select test.check('chamada: identidade e nome vêm da conta',
  public.table_call_access(test.v('voice')::uuid) @> jsonb_build_object('user_id',auth.uid(),'display_name','Jogadora Um'));
select test.u('mestre');
select public.table_set_session_status(test.v('voice')::uuid, 'paused');
select test.u('jogadora');
select public.table_call_access(test.v('voice')::uuid) from generate_series(1,11);
select test.fails('chamada: limite de tentativas', $q$select public.table_call_access(test.v('voice')::uuid)$q$);
select test.u('mestre');
select public.table_set_session_status(test.v('voice')::uuid, 'ended');
select test.fails('chamada: encerrada', $q$select public.table_call_access(test.v('voice')::uuid)$q$);
set role anon;
select test.fails('chamada: anônimo', $q$select public.table_call_access(test.v('voice')::uuid)$q$);
reset role;
