-- A sala é derivada da sessão. O navegador não escolhe identidade nem permissões.
create or replace function public.table_call_access(p_session uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  email_address text := public.my_email();
begin
  if actor is null or not exists (
    select 1 from public.table_sessions s
    where s.id = p_session and s.status in ('active','paused')
      and public.table_role(s.campaign_id) in ('master','player')
  ) then
    raise exception 'Chamada indisponível' using errcode = '42501';
  end if;

  -- Serializa tentativas simultâneas da mesma conta.
  perform pg_advisory_xact_lock(hashtextextended('table_call:' || actor::text, 0));
  delete from public.rate_events
    where email = email_address and kind = 'table_call' and at < now() - interval '1 minute';
  if (select count(*) from public.rate_events
      where email = email_address and kind = 'table_call') >= 12 then
    raise exception 'Aguarde um minuto' using errcode = 'PT429';
  end if;
  insert into public.rate_events(email, kind) values (email_address, 'table_call');
  return jsonb_build_object(
    'user_id', actor,
    'display_name', coalesce((select left(nullif(btrim(p.full_name), ''), 80)
                              from public.profiles p where p.id = actor), 'Participante'),
    'session_id', p_session
  );
end $$;

revoke execute on function public.table_call_access(uuid) from public, anon;
grant execute on function public.table_call_access(uuid) to authenticated;

-- O encerramento feito pelo mestre também desmonta a chamada nas outras telas.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'table_sessions') then
    alter publication supabase_realtime add table public.table_sessions;
  end if;
end $$;
