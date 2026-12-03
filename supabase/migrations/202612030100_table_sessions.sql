-- =====================================================================
-- SCARLET-TABLE · 01 · sessões das campanhas
--
-- Precisa do supabase/schema.sql já aplicado (records, my_email, is_campaign_member).
-- Cole TUDO isto em: Supabase → SQL Editor → New query → Run. Pode rodar de novo.
-- Não muda nada do Travellers: só cria tabelas e funções novas.
--
-- Papel na campanha (table_role): 'master' (master_email da campanha) ou 'player'
-- (está em members[]). Quem não tem papel não vê nada. O ADM do site não ganha acesso.
-- O site só LÊ estas tabelas; toda escrita passa pelas funções abaixo.
-- Para desfazer: bloco "REVERTER" no fim.
-- =====================================================================

create table if not exists public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.records(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  description text not null default '' check (length(description) <= 4000),
  scheduled_at timestamptz,
  status text not null default 'scheduled' check (status in ('scheduled', 'active', 'paused', 'ended')),
  journal text not null default '' check (length(journal) <= 20000),
  started_at timestamptz,
  ended_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists table_sessions_campaign_idx on public.table_sessions (campaign_id, status);
-- Só uma sessão aberta (em andamento ou pausada) por campanha.
create unique index if not exists table_sessions_one_open_idx
  on public.table_sessions (campaign_id) where status in ('active', 'paused');

create table if not exists public.table_attendance (
  session_id uuid not null references public.table_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default '' check (length(display_name) <= 80),
  answer text not null check (answer in ('yes', 'no', 'maybe')),
  updated_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

-- ---------------------------------------------------------------------
-- Papel de quem está logado numa campanha (null = sem acesso)
-- ---------------------------------------------------------------------
create or replace function public.table_role(p_campaign uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null or public.my_email() = '' then null
    when lower(coalesce(c.data->>'master_email', '')) = public.my_email() then 'master'
    when public.is_campaign_member(c.data) then 'player'
  end
  from public.records c
  where c.id = p_campaign and c.entity = 'Campanha';
$$;

-- ---------------------------------------------------------------------
-- Leitura (RLS). Ninguém escreve direto.
-- ---------------------------------------------------------------------
alter table public.table_sessions enable row level security;
alter table public.table_attendance enable row level security;

drop policy if exists "table_sessions: quem joga lê" on public.table_sessions;
create policy "table_sessions: quem joga lê" on public.table_sessions
  for select to authenticated using (public.table_role(campaign_id) is not null);

drop policy if exists "table_attendance: quem joga lê" on public.table_attendance;
create policy "table_attendance: quem joga lê" on public.table_attendance
  for select to authenticated using (exists (
    select 1 from public.table_sessions s where s.id = session_id and public.table_role(s.campaign_id) is not null));

revoke all on public.table_sessions, public.table_attendance from anon;
revoke insert, update, delete, truncate on public.table_sessions, public.table_attendance from authenticated;
grant select on public.table_sessions, public.table_attendance to authenticated;

-- ---------------------------------------------------------------------
-- Escrita
-- ---------------------------------------------------------------------

-- Criar sessão (só o mestre). No máximo 10 por minuto.
create or replace function public.table_create_session(
  p_campaign uuid, p_title text, p_description text default '', p_scheduled_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if public.table_role(p_campaign) is distinct from 'master' then raise exception 'só o mestre da campanha cria sessões'; end if;
  if (select count(*) from public.table_sessions where created_by = auth.uid() and created_at > now() - interval '1 minute') >= 10 then
    raise exception 'muitas sessões criadas seguidas; espere um minuto';
  end if;
  insert into public.table_sessions (campaign_id, title, description, scheduled_at, created_by)
  values (p_campaign, btrim(coalesce(p_title, '')), btrim(coalesce(p_description, '')), p_scheduled_at, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Editar nome, descrição, data e diário (só o mestre).
create or replace function public.table_update_session(
  p_session uuid, p_title text, p_description text, p_scheduled_at timestamptz, p_journal text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_campaign uuid;
begin
  select campaign_id into v_campaign from public.table_sessions where id = p_session;
  if v_campaign is null or public.table_role(v_campaign) is distinct from 'master' then raise exception 'só o mestre edita a sessão'; end if;
  update public.table_sessions
     set title = btrim(coalesce(p_title, '')), description = btrim(coalesce(p_description, '')),
         scheduled_at = p_scheduled_at, journal = coalesce(p_journal, ''), updated_at = now()
   where id = p_session;
end $$;

-- Iniciar, pausar, retomar e encerrar (só o mestre). Encerrada não volta: o histórico fica.
create or replace function public.table_set_session_status(p_session uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.table_sessions;
begin
  select * into s from public.table_sessions where id = p_session for update;
  if s.id is null or public.table_role(s.campaign_id) is distinct from 'master' then raise exception 'só o mestre controla a sessão'; end if;
  if not (
       (s.status = 'scheduled' and p_status in ('active', 'ended'))
    or (s.status = 'active' and p_status in ('paused', 'ended'))
    or (s.status = 'paused' and p_status in ('active', 'ended'))
  ) then
    raise exception 'não dá para passar de % para %', s.status, p_status;
  end if;
  if p_status = 'active' and exists (
    select 1 from public.table_sessions
     where campaign_id = s.campaign_id and id <> s.id and status in ('active', 'paused')
  ) then
    raise exception 'já existe outra sessão aberta nesta campanha; encerre-a antes';
  end if;
  update public.table_sessions
     set status = p_status,
         started_at = case when p_status = 'active' then coalesce(started_at, now()) else started_at end,
         ended_at = case when p_status = 'ended' then now() else ended_at end,
         updated_at = now()
   where id = p_session;
end $$;

-- Apagar só sessão que nunca começou (para corrigir engano). As outras ficam no histórico.
create or replace function public.table_delete_session(p_session uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.table_sessions;
begin
  select * into s from public.table_sessions where id = p_session;
  if s.id is null or public.table_role(s.campaign_id) is distinct from 'master' then raise exception 'só o mestre apaga a sessão'; end if;
  if s.status <> 'scheduled' then raise exception 'sessão que já começou fica no histórico'; end if;
  delete from public.table_sessions where id = p_session;
end $$;

-- Confirmar presença (mestre ou jogador da campanha), enquanto a sessão não acabou.
create or replace function public.table_answer_attendance(p_session uuid, p_answer text)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.table_sessions;
  v_name text;
begin
  select * into s from public.table_sessions where id = p_session;
  if s.id is null or public.table_role(s.campaign_id) is null then raise exception 'você não participa desta campanha'; end if;
  if s.status = 'ended' then raise exception 'a sessão já acabou'; end if;
  if p_answer not in ('yes', 'no', 'maybe') then raise exception 'resposta inválida'; end if;
  select left(coalesce(nullif(btrim(p.full_name), ''), split_part(public.my_email(), '@', 1)), 80)
    into v_name from public.profiles p where p.id = auth.uid();
  insert into public.table_attendance (session_id, user_id, display_name, answer)
  values (p_session, auth.uid(), coalesce(v_name, split_part(public.my_email(), '@', 1)), p_answer)
  on conflict (session_id, user_id) do update set answer = excluded.answer, updated_at = now();
end $$;

revoke execute on function public.table_role(uuid) from public, anon;
revoke execute on function public.table_create_session(uuid, text, text, timestamptz) from public, anon;
revoke execute on function public.table_update_session(uuid, text, text, timestamptz, text) from public, anon;
revoke execute on function public.table_set_session_status(uuid, text) from public, anon;
revoke execute on function public.table_delete_session(uuid) from public, anon;
revoke execute on function public.table_answer_attendance(uuid, text) from public, anon;
grant execute on function public.table_role(uuid) to authenticated;
grant execute on function public.table_create_session(uuid, text, text, timestamptz) to authenticated;
grant execute on function public.table_update_session(uuid, text, text, timestamptz, text) to authenticated;
grant execute on function public.table_set_session_status(uuid, text) to authenticated;
grant execute on function public.table_delete_session(uuid) to authenticated;
grant execute on function public.table_answer_attendance(uuid, text) to authenticated;

-- =====================================================================
-- REVERTER (apaga TODAS as sessões e presenças; o Travellers não é afetado)
--
--   drop table if exists public.table_attendance, public.table_sessions cascade;
--   drop function if exists public.table_answer_attendance(uuid, text), public.table_delete_session(uuid),
--     public.table_set_session_status(uuid, text), public.table_update_session(uuid, text, text, timestamptz, text),
--     public.table_create_session(uuid, text, text, timestamptz), public.table_role(uuid);
-- =====================================================================
