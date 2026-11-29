-- =====================================================================
-- SCARLET-TABLE · Fase 1 · base: mesas, participantes e convites
--
-- Precisa do supabase/schema.sql já aplicado (usa records, profiles, rate_events,
-- is_admin, my_email, campaign_members, is_campaign_member).
-- Cole TUDO isto em: Supabase → SQL Editor → New query → Run.
-- Pode rodar de novo sem problema: não apaga dados e não muda nada do Travellers.
--
-- Regras:
--  * A campanha é a "Campanha" do Travellers (records). Mesa = st_tables, dentro dela.
--  * Papel na mesa (st_role): master | player | observer.
--      master   = mestre da campanha, co-mestre da mesa ou ADM do site;
--      player   = participante da mesa que também participa da campanha;
--      observer = só assiste (não precisa estar na campanha).
--  * O site só LÊ estas tabelas. Toda escrita passa pelas funções abaixo, que conferem o papel.
--
-- Para desfazer: veja o bloco "REVERTER" no fim do arquivo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.st_tables (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.records(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  description text not null default '' check (length(description) <= 2000),
  cover_image text not null default '' check (length(cover_image) <= 500),
  rpg_system text not null default 'Scarlet Travellers' check (length(rpg_system) <= 80),
  settings jsonb not null default '{}'::jsonb check (octet_length(settings::text) <= 20000),
  session_state text not null default 'idle' check (session_state in ('idle', 'live', 'ended')),
  owner_id uuid references auth.users(id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists st_tables_campaign_idx on public.st_tables (campaign_id);
create index if not exists st_tables_owner_recent_idx on public.st_tables (owner_id, created_at);

create table if not exists public.st_table_members (
  table_id uuid not null references public.st_tables(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('master', 'player', 'observer')),
  display_name text not null default '' check (length(display_name) <= 80),
  joined_at timestamptz not null default now(),
  primary key (table_id, user_id)
);
create index if not exists st_table_members_user_idx on public.st_table_members (user_id);

create table if not exists public.st_invitations (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.st_tables(id) on delete cascade,
  code text not null unique,
  role text not null check (role in ('player', 'observer')),
  created_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null,
  max_uses int not null default 20 check (max_uses between 1 and 100),
  uses int not null default 0,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists st_invitations_table_idx on public.st_invitations (table_id);

-- ---------------------------------------------------------------------
-- Papel de quem está logado numa mesa (null = sem acesso)
-- ---------------------------------------------------------------------
create or replace function public.st_role(p_table uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then 'master'
    when public.my_email() <> '' and lower(coalesce(c.data->>'master_email', '')) = public.my_email() then 'master'
    when m.role = 'master' then 'master'
    when m.role = 'player' and public.is_campaign_member(c.data) then 'player'
    when m.role = 'observer' then 'observer'
  end
  from public.st_tables t
  join public.records c on c.id = t.campaign_id and c.entity = 'Campanha'
  left join public.st_table_members m on m.table_id = t.id and m.user_id = auth.uid()
  where t.id = p_table and auth.uid() is not null;
$$;

-- Código de convite: 8 caracteres sem letras ambíguas, com sorteio criptográfico.
create or replace function public.st_new_code()
returns text language sql volatile set search_path = public, extensions as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(b, i) % 32) + 1, 1), '' order by i)
    from (select gen_random_bytes(8) as b) r, generate_series(0, 7) i;
$$;

-- Nome a mostrar: o do perfil, senão o começo do e-mail.
create or replace function public.st_my_name()
returns text language sql stable security definer set search_path = public as $$
  select left(coalesce(nullif(btrim(p.full_name), ''), split_part(public.my_email(), '@', 1)), 80)
    from public.profiles p where p.id = auth.uid();
$$;

-- ---------------------------------------------------------------------
-- Leitura (RLS). Ninguém escreve direto: só pelas funções.
-- ---------------------------------------------------------------------
alter table public.st_tables enable row level security;
alter table public.st_table_members enable row level security;
alter table public.st_invitations enable row level security;

drop policy if exists "st_tables: membros leem" on public.st_tables;
create policy "st_tables: membros leem" on public.st_tables
  for select to authenticated using (public.st_role(id) is not null);

drop policy if exists "st_table_members: membros leem" on public.st_table_members;
create policy "st_table_members: membros leem" on public.st_table_members
  for select to authenticated using (public.st_role(table_id) is not null);

drop policy if exists "st_invitations: mestre lê" on public.st_invitations;
create policy "st_invitations: mestre lê" on public.st_invitations
  for select to authenticated using (public.st_role(table_id) = 'master');

revoke all on public.st_tables, public.st_table_members, public.st_invitations from anon;
revoke insert, update, delete, truncate on public.st_tables, public.st_table_members, public.st_invitations from authenticated;
grant select on public.st_tables, public.st_table_members, public.st_invitations to authenticated;

-- ---------------------------------------------------------------------
-- Funções de escrita
-- ---------------------------------------------------------------------

-- Criar mesa: só o mestre da campanha (ou ADM). Quem cria vira mestre da mesa.
create or replace function public.st_create_table(p_campaign uuid, p_name text, p_description text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  c public.records;
  v_id uuid;
begin
  if v_uid is null then raise exception 'faça login'; end if;
  select * into c from public.records where id = p_campaign and entity = 'Campanha';
  if c.id is null then raise exception 'campanha não encontrada'; end if;
  if not public.is_admin() and lower(coalesce(c.data->>'master_email', '')) <> public.my_email() then
    raise exception 'só o mestre da campanha pode criar mesas';
  end if;
  if (select count(*) from public.st_tables where owner_id = v_uid and created_at > now() - interval '1 minute') >= 5 then
    raise exception 'muitas mesas criadas seguidas; espere um minuto';
  end if;
  insert into public.st_tables (campaign_id, name, description, owner_id)
  values (p_campaign, btrim(coalesce(p_name, '')), btrim(coalesce(p_description, '')), v_uid)
  returning id into v_id;
  insert into public.st_table_members (table_id, user_id, role, display_name)
  values (v_id, v_uid, 'master', coalesce(public.st_my_name(), ''));
  return v_id;
end $$;

-- Criar convite (só mestre). Devolve o código.
create or replace function public.st_create_invitation(p_table uuid, p_role text default 'player', p_hours int default 168)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text;
begin
  if public.st_role(p_table) is distinct from 'master' then raise exception 'só o mestre pode convidar'; end if;
  if p_role not in ('player', 'observer') then raise exception 'papel inválido'; end if;
  if p_hours is null or p_hours < 1 or p_hours > 720 then raise exception 'validade entre 1 hora e 30 dias'; end if;
  if (select count(*) from public.st_invitations
        where table_id = p_table and revoked_at is null and expires_at > now()) >= 20 then
    raise exception 'esta mesa já tem 20 convites ativos';
  end if;
  loop
    v_code := public.st_new_code();
    exit when not exists (select 1 from public.st_invitations where code = v_code);
  end loop;
  insert into public.st_invitations (table_id, code, role, created_by, expires_at)
  values (p_table, v_code, p_role, auth.uid(), now() + make_interval(hours => p_hours));
  return v_code;
end $$;

-- Cancelar convite (só mestre).
create or replace function public.st_revoke_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_table uuid;
begin
  select table_id into v_table from public.st_invitations where id = p_invitation;
  if v_table is null or public.st_role(v_table) is distinct from 'master' then raise exception 'sem permissão'; end if;
  update public.st_invitations set revoked_at = now() where id = p_invitation and revoked_at is null;
end $$;

-- Entrar numa mesa pelo código. Convite de jogador também coloca a pessoa na campanha
-- (sem ficha), igual ao join_campaign do Travellers. 10 erros a cada 10 minutos.
create or replace function public.st_accept_invitation(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_me text := public.my_email();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_name text;
  i public.st_invitations;
  c public.records;
begin
  if v_uid is null or v_me = '' then raise exception 'faça login para entrar numa mesa'; end if;
  if (select count(*) from public.rate_events
        where email = v_me and kind = 'st_invite_fail' and at > now() - interval '10 minutes') >= 10 then
    raise exception 'muitas tentativas de código; espere alguns minutos';
  end if;

  select * into i from public.st_invitations
   where code = v_code and revoked_at is null and expires_at > now() and uses < max_uses
   limit 1 for update;
  if i.id is null then
    insert into public.rate_events (email, kind) values (v_me, 'st_invite_fail');
    return null;
  end if;

  -- Já tem acesso de jogador ou mestre: nada a fazer. (Observador convidado como jogador sobe de papel.)
  if public.st_role(i.table_id) in ('master', 'player')
     or (public.st_role(i.table_id) = 'observer' and i.role = 'observer') then
    return i.table_id;
  end if;

  v_name := coalesce(public.st_my_name(), split_part(v_me, '@', 1));

  if i.role = 'player' then
    select c2.* into c from public.st_tables t join public.records c2 on c2.id = t.campaign_id
     where t.id = i.table_id for update of c2;
    if not public.is_campaign_member(c.data) then
      update public.records
         set data = jsonb_set(
               data, '{members}',
               coalesce((select jsonb_agg(x) from public.campaign_members(data) x), '[]'::jsonb)
               || jsonb_build_array(jsonb_build_object(
                    'user_email', v_me, 'user_name', v_name,
                    'character_id', '', 'character_name', '', 'joined_date', now()))),
             updated_date = now()
       where id = c.id;
    end if;
  end if;

  insert into public.st_table_members (table_id, user_id, role, display_name)
  values (i.table_id, v_uid, i.role, v_name)
  on conflict (table_id, user_id) do update set role = excluded.role;

  update public.st_invitations set uses = uses + 1 where id = i.id;
  return i.table_id;
end $$;

-- Mudar o papel de alguém na mesa (só mestre). Jogador precisa estar na campanha.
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

-- Tirar alguém da mesa (só mestre; não tira a si mesmo — para isso use st_leave_table).
create or replace function public.st_remove_member(p_table uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.st_role(p_table) is distinct from 'master' then raise exception 'só o mestre pode tirar participantes'; end if;
  if p_user = auth.uid() then raise exception 'para sair da mesa, use "sair"'; end if;
  delete from public.st_table_members where table_id = p_table and user_id = p_user;
end $$;

-- Sair de uma mesa (não mexe na campanha).
create or replace function public.st_leave_table(p_table uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'faça login'; end if;
  delete from public.st_table_members where table_id = p_table and user_id = auth.uid();
end $$;

-- Minhas mesas, com o nome da campanha e o meu papel (uma chamada só para o painel).
create or replace function public.st_list_my_tables()
returns table (
  id uuid, campaign_id uuid, campaign_title text, name text, description text, cover_image text,
  session_state text, archived_at timestamptz, created_at timestamptz, my_role text, members int
) language sql stable security definer set search_path = public as $$
  select t.id, t.campaign_id, c.data->>'title', t.name, t.description, t.cover_image,
         t.session_state, t.archived_at, t.created_at, r.role,
         (select count(*)::int from public.st_table_members m where m.table_id = t.id)
    from public.st_tables t
    join public.records c on c.id = t.campaign_id
    cross join lateral (select public.st_role(t.id) as role) r
   where r.role is not null
     and (exists (select 1 from public.st_table_members m where m.table_id = t.id and m.user_id = auth.uid())
          or lower(coalesce(c.data->>'master_email', '')) = public.my_email())
   order by t.archived_at nulls first, t.created_at desc;
$$;

-- Quem pode chamar cada função (por padrão o Postgres libera para todos, inclusive anônimos).
revoke execute on function public.st_role(uuid) from public, anon;
revoke execute on function public.st_new_code() from public, anon, authenticated;
revoke execute on function public.st_my_name() from public, anon, authenticated;
revoke execute on function public.st_create_table(uuid, text, text) from public, anon;
revoke execute on function public.st_create_invitation(uuid, text, int) from public, anon;
revoke execute on function public.st_revoke_invitation(uuid) from public, anon;
revoke execute on function public.st_accept_invitation(text) from public, anon;
revoke execute on function public.st_set_member_role(uuid, uuid, text) from public, anon;
revoke execute on function public.st_remove_member(uuid, uuid) from public, anon;
revoke execute on function public.st_leave_table(uuid) from public, anon;
revoke execute on function public.st_list_my_tables() from public, anon;
grant execute on function public.st_role(uuid) to authenticated;
grant execute on function public.st_create_table(uuid, text, text) to authenticated;
grant execute on function public.st_create_invitation(uuid, text, int) to authenticated;
grant execute on function public.st_revoke_invitation(uuid) to authenticated;
grant execute on function public.st_accept_invitation(text) to authenticated;
grant execute on function public.st_set_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.st_remove_member(uuid, uuid) to authenticated;
grant execute on function public.st_leave_table(uuid) to authenticated;
grant execute on function public.st_list_my_tables() to authenticated;

-- =====================================================================
-- REVERTER (apaga TODAS as mesas, participantes e convites; o Travellers não é afetado)
--
--   drop function if exists public.st_list_my_tables(), public.st_leave_table(uuid),
--     public.st_remove_member(uuid, uuid), public.st_set_member_role(uuid, uuid, text),
--     public.st_accept_invitation(text), public.st_revoke_invitation(uuid),
--     public.st_create_invitation(uuid, text, int), public.st_create_table(uuid, text, text),
--     public.st_my_name(), public.st_new_code(), public.st_role(uuid);
--   drop table if exists public.st_invitations, public.st_table_members, public.st_tables;
-- =====================================================================
