-- =====================================================================
-- SCARLET-TABLE · Fase 2 · gerenciar mesas e histórico de atividades
--
-- Precisa da migration 202611291200_scarlet_table_base.sql já aplicada.
-- Cole TUDO isto em: Supabase → SQL Editor → New query → Run.
-- Pode rodar de novo sem problema. Não muda nada do Travellers.
--
-- Regras novas:
--  * "Dono" da mesa = quem a criou (owner_id), o mestre da campanha ou o ADM. Só o dono
--    exclui, duplica e transfere a mesa. Qualquer mestre da mesa edita, arquiva, convida,
--    gerencia participantes e inicia/encerra a sessão.
--  * O histórico (st_table_events) é escrito sozinho por gatilhos; só mestres leem.
--
-- Para desfazer: veja o bloco "REVERTER" no fim do arquivo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Histórico de atividades
-- ---------------------------------------------------------------------
create table if not exists public.st_table_events (
  id bigserial primary key,
  table_id uuid not null references public.st_tables(id) on delete cascade,
  at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null default '',
  kind text not null,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists st_table_events_table_idx on public.st_table_events (table_id, at desc);

alter table public.st_table_events enable row level security;
drop policy if exists "st_table_events: mestre lê" on public.st_table_events;
create policy "st_table_events: mestre lê" on public.st_table_events
  for select to authenticated using (public.st_role(table_id) = 'master');
revoke all on public.st_table_events from anon;
revoke insert, update, delete, truncate on public.st_table_events from authenticated;
grant select on public.st_table_events to authenticated;

create or replace function public.st_log(p_table uuid, p_kind text, p_detail jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Durante a exclusão da mesa (cascata) não há o que registrar.
  if not exists (select 1 from public.st_tables where id = p_table) then return; end if;
  insert into public.st_table_events (table_id, actor_id, actor_name, kind, detail)
  values (p_table, auth.uid(), coalesce(public.st_my_name(), ''), p_kind, coalesce(p_detail, '{}'::jsonb));
end $$;

create or replace function public.st_member_name(p_table uuid, p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(display_name, '') from public.st_table_members where table_id = p_table and user_id = p_user),
    (select left(coalesce(nullif(btrim(full_name), ''), split_part(email, '@', 1)), 80) from public.profiles where id = p_user),
    '');
$$;

-- Gatilhos que escrevem o histórico.
create or replace function public.st_tables_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_fields text[] := '{}';
begin
  if tg_op = 'INSERT' then
    perform public.st_log(new.id, 'table_created', jsonb_build_object('name', new.name));
    return null;
  end if;
  if new.session_state is distinct from old.session_state then
    perform public.st_log(new.id, case when new.session_state = 'live' then 'session_started' else 'session_ended' end, '{}');
  end if;
  if new.archived_at is distinct from old.archived_at then
    perform public.st_log(new.id, case when new.archived_at is null then 'table_unarchived' else 'table_archived' end, '{}');
  end if;
  if new.owner_id is distinct from old.owner_id then
    perform public.st_log(new.id, 'owner_transferred', jsonb_build_object('to', public.st_member_name(new.id, new.owner_id)));
  end if;
  if new.name is distinct from old.name then v_fields := array_append(v_fields, 'nome'); end if;
  if new.description is distinct from old.description then v_fields := array_append(v_fields, 'descrição'); end if;
  if new.cover_image is distinct from old.cover_image then v_fields := array_append(v_fields, 'capa'); end if;
  if new.rpg_system is distinct from old.rpg_system then v_fields := array_append(v_fields, 'sistema'); end if;
  if cardinality(v_fields) > 0 then
    perform public.st_log(new.id, 'table_updated', jsonb_build_object('fields', to_jsonb(v_fields)));
  end if;
  return null;
end $$;

create or replace function public.st_members_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.st_log(new.table_id, 'member_joined', jsonb_build_object('name', new.display_name, 'role', new.role));
  elsif tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      perform public.st_log(new.table_id, 'member_role_changed',
        jsonb_build_object('name', new.display_name, 'from', old.role, 'to', new.role));
    end if;
  else
    perform public.st_log(old.table_id, case when old.user_id = auth.uid() then 'member_left' else 'member_removed' end,
      jsonb_build_object('name', old.display_name));
  end if;
  return null;
end $$;

create or replace function public.st_invitations_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.st_log(new.table_id, 'invite_created', jsonb_build_object('role', new.role, 'expires_at', new.expires_at));
  elsif new.revoked_at is not null and old.revoked_at is null then
    perform public.st_log(new.table_id, 'invite_revoked', jsonb_build_object('role', new.role));
  end if;
  return null;
end $$;

drop trigger if exists st_tables_audit on public.st_tables;
create trigger st_tables_audit after insert or update on public.st_tables
  for each row execute function public.st_tables_audit();
drop trigger if exists st_members_audit on public.st_table_members;
create trigger st_members_audit after insert or update or delete on public.st_table_members
  for each row execute function public.st_members_audit();
drop trigger if exists st_invitations_audit on public.st_invitations;
create trigger st_invitations_audit after insert or update on public.st_invitations
  for each row execute function public.st_invitations_audit();

-- ---------------------------------------------------------------------
-- Quem é "dono" da mesa (pode excluir, duplicar e transferir)
-- ---------------------------------------------------------------------
create or replace function public.st_can_own(p_table uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select public.is_admin()
        or t.owner_id = auth.uid()
        or (public.my_email() <> '' and lower(coalesce(c.data->>'master_email', '')) = public.my_email())
      from public.st_tables t
      join public.records c on c.id = t.campaign_id
     where t.id = p_table and auth.uid() is not null
  ), false);
$$;

-- ---------------------------------------------------------------------
-- Funções de gerenciamento
-- ---------------------------------------------------------------------

-- Editar nome, descrição, capa e sistema (qualquer mestre da mesa).
create or replace function public.st_update_table(
  p_table uuid, p_name text, p_description text, p_cover_image text, p_rpg_system text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_cover text := btrim(coalesce(p_cover_image, ''));
begin
  if public.st_role(p_table) is distinct from 'master' then raise exception 'só o mestre pode editar a mesa'; end if;
  -- Capa só por link https (nada de "javascript:" ou "data:").
  if v_cover <> '' and v_cover !~ '^https://' then raise exception 'a capa precisa ser um link https'; end if;
  update public.st_tables
     set name = btrim(coalesce(p_name, '')),
         description = btrim(coalesce(p_description, '')),
         cover_image = v_cover,
         rpg_system = coalesce(nullif(btrim(coalesce(p_rpg_system, '')), ''), 'Scarlet Travellers'),
         updated_at = now()
   where id = p_table;
end $$;

-- Arquivar ou reabrir (qualquer mestre). Arquivar encerra a sessão em andamento.
create or replace function public.st_set_archived(p_table uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.st_role(p_table) is distinct from 'master' then raise exception 'só o mestre pode arquivar a mesa'; end if;
  update public.st_tables
     set archived_at = case when p_archived then coalesce(archived_at, now()) else null end,
         session_state = case when p_archived and session_state = 'live' then 'ended' else session_state end,
         updated_at = now()
   where id = p_table;
end $$;

-- Iniciar ('live') ou encerrar ('ended') a sessão (qualquer mestre). Mesa arquivada não inicia.
create or replace function public.st_set_session_state(p_table uuid, p_state text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.st_role(p_table) is distinct from 'master' then raise exception 'só o mestre controla a sessão'; end if;
  if p_state not in ('live', 'ended') then raise exception 'estado inválido'; end if;
  if p_state = 'live' and exists (select 1 from public.st_tables where id = p_table and archived_at is not null) then
    raise exception 'reabra a mesa arquivada antes de iniciar uma sessão';
  end if;
  update public.st_tables set session_state = p_state, updated_at = now() where id = p_table;
end $$;

-- Duplicar (só o dono): copia nome, descrição, capa, sistema e configurações; não copia participantes.
create or replace function public.st_duplicate_table(p_table uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  t public.st_tables;
  v_id uuid;
begin
  if not public.st_can_own(p_table) then raise exception 'só o dono da mesa pode duplicá-la'; end if;
  select * into t from public.st_tables where id = p_table;
  if (select count(*) from public.st_tables where owner_id = auth.uid() and created_at > now() - interval '1 minute') >= 5 then
    raise exception 'muitas mesas criadas seguidas; espere um minuto';
  end if;
  insert into public.st_tables (campaign_id, name, description, cover_image, rpg_system, settings, owner_id)
  values (t.campaign_id, left(t.name || ' (cópia)', 80), t.description, t.cover_image, t.rpg_system, t.settings, auth.uid())
  returning id into v_id;
  insert into public.st_table_members (table_id, user_id, role, display_name)
  values (v_id, auth.uid(), 'master', coalesce(public.st_my_name(), ''));
  perform public.st_log(v_id, 'table_duplicated', jsonb_build_object('from', t.name));
  return v_id;
end $$;

-- Transferir a mesa para outro participante (só o dono). Quem recebe vira mestre e dono.
create or replace function public.st_transfer_table(p_table uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.st_can_own(p_table) then raise exception 'só o dono da mesa pode transferi-la'; end if;
  if p_user = auth.uid() then raise exception 'escolha outra pessoa'; end if;
  if not exists (select 1 from public.st_table_members where table_id = p_table and user_id = p_user) then
    raise exception 'só dá para transferir para alguém que está na mesa';
  end if;
  update public.st_table_members set role = 'master' where table_id = p_table and user_id = p_user and role <> 'master';
  update public.st_tables set owner_id = p_user, updated_at = now() where id = p_table;
end $$;

-- Excluir de vez (só o dono). Apaga participantes, convites e histórico da mesa.
create or replace function public.st_delete_table(p_table uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.st_can_own(p_table) then raise exception 'só o dono da mesa pode excluí-la'; end if;
  delete from public.st_tables where id = p_table;
end $$;

-- ---------------------------------------------------------------------
-- Ajuste das funções da Fase 1: o dono da mesa não pode ser tirado, rebaixado
-- nem sair sem antes transferir a mesa (senão ficaria "dono" sem participar).
-- ---------------------------------------------------------------------
create or replace function public.st_set_member_role(p_table uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_email text;
begin
  if public.st_role(p_table) is distinct from 'master' then raise exception 'só o mestre pode mudar papéis'; end if;
  if p_role not in ('master', 'player', 'observer') then raise exception 'papel inválido'; end if;
  if p_user = auth.uid() then raise exception 'você não pode mudar o seu próprio papel'; end if;
  if not exists (select 1 from public.st_table_members where table_id = p_table and user_id = p_user) then
    raise exception 'essa pessoa não está na mesa';
  end if;
  if p_role <> 'master' and exists (select 1 from public.st_tables where id = p_table and owner_id = p_user) then
    raise exception 'o dono da mesa é sempre mestre; transfira a mesa antes';
  end if;
  if p_role = 'player' then
    select lower(email) into v_email from public.profiles where id = p_user;
    if not exists (
      select 1 from public.st_tables t
        join public.records c on c.id = t.campaign_id
        cross join lateral public.campaign_members(c.data) m
       where t.id = p_table and lower(m->>'user_email') = v_email
    ) then
      raise exception 'para ser jogador, a pessoa precisa participar da campanha';
    end if;
  end if;
  update public.st_table_members set role = p_role where table_id = p_table and user_id = p_user;
end $$;

create or replace function public.st_remove_member(p_table uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.st_role(p_table) is distinct from 'master' then raise exception 'só o mestre pode tirar participantes'; end if;
  if p_user = auth.uid() then raise exception 'para sair da mesa, use "sair"'; end if;
  if exists (select 1 from public.st_tables where id = p_table and owner_id = p_user) then
    raise exception 'o dono da mesa não pode ser tirado; ele precisa transferir a mesa antes';
  end if;
  delete from public.st_table_members where table_id = p_table and user_id = p_user;
end $$;

create or replace function public.st_leave_table(p_table uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'faça login'; end if;
  if exists (select 1 from public.st_tables where id = p_table and owner_id = auth.uid()) then
    raise exception 'você é o dono da mesa: transfira a mesa ou exclua-a antes de sair';
  end if;
  delete from public.st_table_members where table_id = p_table and user_id = auth.uid();
end $$;

revoke execute on function public.st_log(uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.st_member_name(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.st_tables_audit() from public, anon, authenticated;
revoke execute on function public.st_members_audit() from public, anon, authenticated;
revoke execute on function public.st_invitations_audit() from public, anon, authenticated;
revoke execute on function public.st_can_own(uuid) from public, anon;
revoke execute on function public.st_update_table(uuid, text, text, text, text) from public, anon;
revoke execute on function public.st_set_archived(uuid, boolean) from public, anon;
revoke execute on function public.st_set_session_state(uuid, text) from public, anon;
revoke execute on function public.st_duplicate_table(uuid) from public, anon;
revoke execute on function public.st_transfer_table(uuid, uuid) from public, anon;
revoke execute on function public.st_delete_table(uuid) from public, anon;
grant execute on function public.st_can_own(uuid) to authenticated;
grant execute on function public.st_update_table(uuid, text, text, text, text) to authenticated;
grant execute on function public.st_set_archived(uuid, boolean) to authenticated;
grant execute on function public.st_set_session_state(uuid, text) to authenticated;
grant execute on function public.st_duplicate_table(uuid) to authenticated;
grant execute on function public.st_transfer_table(uuid, uuid) to authenticated;
grant execute on function public.st_delete_table(uuid) to authenticated;

-- =====================================================================
-- REVERTER (apaga o histórico; mesas, participantes e convites continuam)
-- As três funções da Fase 1 ajustadas acima voltam ao normal rodando de novo a migration
-- 202611291200_scarlet_table_base.sql depois destes comandos.
--
--   drop trigger if exists st_tables_audit on public.st_tables;
--   drop trigger if exists st_members_audit on public.st_table_members;
--   drop trigger if exists st_invitations_audit on public.st_invitations;
--   drop function if exists public.st_delete_table(uuid), public.st_transfer_table(uuid, uuid),
--     public.st_duplicate_table(uuid), public.st_set_session_state(uuid, text),
--     public.st_set_archived(uuid, boolean), public.st_update_table(uuid, text, text, text, text),
--     public.st_can_own(uuid), public.st_invitations_audit(), public.st_members_audit(),
--     public.st_tables_audit(), public.st_member_name(uuid, uuid), public.st_log(uuid, text, jsonb);
--   drop table if exists public.st_table_events;
-- =====================================================================
