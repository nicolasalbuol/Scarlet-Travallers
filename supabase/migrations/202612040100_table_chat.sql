-- =====================================================================
-- SCARLET-TABLE · 02 · chat da campanha
--
-- Precisa de 202612030100_table_sessions.sql (usa table_role).
-- Cole TUDO isto em: Supabase → SQL Editor → New query → Run. Pode rodar de novo.
-- Não muda nada do Travellers.
--
-- Canais por campanha: geral, grupos privados do mestre e mensagens diretas entre duas pessoas.
-- Mensagem de canal privado só chega a quem é membro dele:
-- o banco filtra a leitura (RLS) e o Realtime entrega só o que a pessoa pode ler.
-- Toda escrita passa pelas funções abaixo.
-- =====================================================================

create table if not exists public.table_channels (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.records(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 40),
  kind text not null default 'public',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  direct_a uuid references auth.users(id) on delete cascade,
  direct_b uuid references auth.users(id) on delete cascade,
  last_message_at timestamptz,
  constraint table_channels_kind_check check (
    (kind in ('public', 'private') and direct_a is null and direct_b is null)
    or (kind = 'direct' and direct_a is not null and direct_b is not null and direct_a < direct_b)
  )
);
create unique index if not exists table_channels_group_name_idx
  on public.table_channels (campaign_id, lower(name)) where kind <> 'direct';
-- A ordem canônica mantém uma única conversa mesmo que ambos a abram ao mesmo tempo.
create unique index if not exists table_channels_direct_idx
  on public.table_channels (campaign_id, direct_a, direct_b) where kind = 'direct';

create table if not exists public.table_channel_members (
  channel_id uuid not null references public.table_channels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (channel_id, user_id)
);
create index if not exists table_channel_members_user_idx on public.table_channel_members (user_id);

create table if not exists public.table_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.table_channels(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null default '' check (length(author_name) <= 80),
  body text not null check (length(btrim(body)) between 1 and 4000),
  reply_to uuid references public.table_messages(id) on delete set null,
  client_id uuid,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  unique (author_id, client_id)
);
create index if not exists table_messages_channel_idx on public.table_messages (channel_id, created_at desc);
create index if not exists table_messages_author_idx on public.table_messages (author_id, created_at desc);

create table if not exists public.table_reactions (
  message_id uuid not null references public.table_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🎲')),
  primary key (message_id, user_id, emoji)
);

-- ---------------------------------------------------------------------
-- Quem lê um canal: alguém da campanha, e no privado só os membros.
-- ---------------------------------------------------------------------
create or replace function public.table_can_read_channel(p_channel uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select public.table_role(c.campaign_id) is not null
       and (c.kind = 'public'
            or (c.kind = 'direct' and auth.uid() in (c.direct_a, c.direct_b))
            or (c.kind = 'private' and exists (
              select 1 from public.table_channel_members m where m.channel_id = c.id and m.user_id = auth.uid())))
      from public.table_channels c where c.id = p_channel
  ), false);
$$;

alter table public.table_channels enable row level security;
alter table public.table_channel_members enable row level security;
alter table public.table_messages enable row level security;
alter table public.table_reactions enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'table_channels' and policyname = 'table_channels: quem pode ler') then
    create policy "table_channels: quem pode ler" on public.table_channels
      for select to authenticated using (public.table_can_read_channel(id));
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'table_channel_members' and policyname = 'table_channel_members: quem pode ler') then
    create policy "table_channel_members: quem pode ler" on public.table_channel_members
      for select to authenticated using (public.table_can_read_channel(channel_id));
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'table_messages' and policyname = 'table_messages: quem pode ler') then
    create policy "table_messages: quem pode ler" on public.table_messages
      for select to authenticated using (public.table_can_read_channel(channel_id));
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'table_reactions' and policyname = 'table_reactions: quem pode ler') then
    create policy "table_reactions: quem pode ler" on public.table_reactions
      for select to authenticated using (exists (
        select 1 from public.table_messages m where m.id = message_id and public.table_can_read_channel(m.channel_id)));
  end if;
end $$;

revoke all on public.table_channels, public.table_channel_members, public.table_messages, public.table_reactions from public, anon, authenticated;
grant select on public.table_channels, public.table_channel_members, public.table_messages, public.table_reactions to authenticated;

-- Realtime: mensagens novas e editadas chegam na hora, só para quem pode ler (RLS acima).
-- As reações NÃO entram: o Realtime não aplica RLS a linhas apagadas, e tirar uma reação apaga a linha.
-- Mensagem apagada é só marcada (UPDATE), então passa pela RLS normalmente.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'table_messages') then
    alter publication supabase_realtime add table public.table_messages;
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'table_channels') then
    alter publication supabase_realtime add table public.table_channels;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Funções
-- ---------------------------------------------------------------------

-- Nome de quem está logado (perfil, senão o começo do e-mail).
create or replace function public.table_my_name()
returns text language sql stable security definer set search_path = '' as $$
  select left(coalesce(
    (select nullif(btrim(full_name), '') from public.profiles where id = auth.uid()),
    split_part(public.my_email(), '@', 1)), 80);
$$;

-- Pessoas da campanha com o id do login para escolher os destinatários.
create or replace function public.table_campaign_people(p_campaign uuid)
returns table (user_id uuid, display_name text, role text)
language sql stable security definer set search_path = '' as $$
  with c as (select data from public.records where id = p_campaign and entity = 'Campanha')
  select u.id,
         left(coalesce(nullif(btrim(p.full_name), ''), split_part(u.email, '@', 1)), 80),
         case when lower(u.email) = lower(c.data->>'master_email') then 'master' else 'player' end
    from c
    join auth.users u on lower(u.email) = lower(c.data->>'master_email')
                      or exists (select 1 from public.campaign_members(c.data) m where lower(m->>'user_email') = lower(u.email))
    left join public.profiles p on p.id = u.id
   where public.table_role(p_campaign) is not null
   order by 3, 2;
$$;

-- Canais que eu vejo na campanha; cria o "geral" na primeira vez.
create or replace function public.table_list_channels(p_campaign uuid)
returns setof public.table_channels language plpgsql security definer set search_path = '' as $$
begin
  if public.table_role(p_campaign) is null then raise exception 'você não participa desta campanha'; end if;
  insert into public.table_channels (campaign_id, name, kind)
  select p_campaign, 'geral', 'public'
   where not exists (select 1 from public.table_channels where campaign_id = p_campaign and kind = 'public')
  on conflict do nothing;
  return query
    select c.* from public.table_channels c
     where c.campaign_id = p_campaign and public.table_can_read_channel(c.id)
     order by (c.name = 'geral') desc, c.created_at;
end $$;

-- A conversa direta não tem moderador nem membros extras. Só a dupla pode abri-la.
create or replace function public.table_direct_channel(p_campaign uuid, p_recipient uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_a uuid := least(auth.uid(), p_recipient);
  v_b uuid := greatest(auth.uid(), p_recipient);
  v_id uuid;
begin
  if public.table_role(p_campaign) is null or p_recipient = auth.uid() or not exists (
    select 1 from public.table_campaign_people(p_campaign) where user_id = p_recipient
  ) then raise exception 'escolha outro participante desta campanha'; end if;

  insert into public.table_channels (campaign_id, name, kind, created_by, direct_a, direct_b)
  values (p_campaign, 'Conversa direta', 'direct', auth.uid(), v_a, v_b)
  on conflict (campaign_id, direct_a, direct_b) where kind = 'direct' do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.table_channels
     where campaign_id = p_campaign and kind = 'direct' and direct_a = v_a and direct_b = v_b;
  end if;
  return v_id;
end $$;

-- Canal privado (só o mestre): ele e os jogadores escolhidos, que precisam ser da campanha.
create or replace function public.table_create_channel(p_campaign uuid, p_name text, p_members uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if public.table_role(p_campaign) is distinct from 'master' then raise exception 'só o mestre cria canais'; end if;
  if lower(btrim(p_name)) = 'geral' then raise exception 'nome reservado para o canal da campanha'; end if;
  if exists (select 1 from unnest(coalesce(p_members, '{}')) x(uid)
              where x.uid not in (select user_id from public.table_campaign_people(p_campaign))) then
    raise exception 'só dá para incluir pessoas da campanha';
  end if;
  insert into public.table_channels (campaign_id, name, kind, created_by)
  values (p_campaign, btrim(coalesce(p_name, '')), 'private', auth.uid())
  returning id into v_id;
  insert into public.table_channel_members (channel_id, user_id)
  select v_id, uid from (select auth.uid() as uid union select unnest(coalesce(p_members, '{}'))) x
  on conflict do nothing;
  return v_id;
end $$;

-- Enviar. client_id evita mensagem duplicada quando a internet falha e o site tenta de novo.
-- No máximo 10 mensagens a cada 10 segundos por pessoa.
create or replace function public.table_send_message(p_channel uuid, p_body text, p_reply_to uuid default null, p_client_id uuid default null)
returns public.table_messages language plpgsql security definer set search_path = '' as $$
declare
  m public.table_messages;
begin
  if not public.table_can_read_channel(p_channel) then raise exception 'você não pode escrever neste canal'; end if;
  -- Reenvios concorrentes do mesmo autor compartilham tanto o limite quanto a chave idempotente.
  perform pg_advisory_xact_lock(hashtextextended('table-chat:' || auth.uid()::text, 0));
  if p_client_id is not null then
    select * into m from public.table_messages where author_id = auth.uid() and client_id = p_client_id;
    if m.id is not null and m.channel_id <> p_channel then raise exception 'envio já usado em outro canal'; end if;
    if m.id is not null then return m; end if;
  end if;
  if exists (
    select 1 from public.table_channels c
     where c.id = p_channel and c.kind = 'direct' and not exists (
       select 1 from public.table_campaign_people(c.campaign_id) p
        where p.user_id in (c.direct_a, c.direct_b) and p.user_id <> auth.uid()
     )
  ) then raise exception 'a outra pessoa saiu desta campanha'; end if;
  if (select count(*) from public.table_messages where author_id = auth.uid() and created_at > now() - interval '10 seconds') >= 10 then
    raise exception 'muitas mensagens seguidas; espere alguns segundos';
  end if;
  if p_reply_to is not null and not exists (select 1 from public.table_messages where id = p_reply_to and channel_id = p_channel) then
    raise exception 'a mensagem respondida não é deste canal';
  end if;
  insert into public.table_messages (channel_id, author_id, author_name, body, reply_to, client_id)
  values (p_channel, auth.uid(), coalesce(public.table_my_name(), ''), btrim(coalesce(p_body, '')), p_reply_to, p_client_id)
  returning * into m;
  update public.table_channels set last_message_at = clock_timestamp() where id = p_channel;
  return m;
end $$;

-- Editar a própria mensagem.
create or replace function public.table_edit_message(p_message uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.table_messages set body = btrim(coalesce(p_body, '')), edited_at = now()
   where id = p_message and author_id = auth.uid() and deleted_at is null and public.table_can_read_channel(channel_id);
  if not found then raise exception 'só dá para editar uma mensagem sua'; end if;
end $$;

-- Apagar: quem escreveu ou o mestre da campanha. O texto some do banco; fica só o aviso.
create or replace function public.table_delete_message(p_message uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.table_messages;
  v_campaign uuid;
  v_kind text;
begin
  select * into m from public.table_messages where id = p_message for update;
  select campaign_id, kind into v_campaign, v_kind from public.table_channels where id = m.channel_id;
  if m.id is null or not public.table_can_read_channel(m.channel_id)
     or (m.author_id is distinct from auth.uid() and (v_kind = 'direct' or public.table_role(v_campaign) is distinct from 'master')) then
    raise exception 'só quem escreveu ou o mestre apaga a mensagem';
  end if;
  update public.table_messages set body = '(mensagem apagada)', deleted_at = now() where id = p_message and deleted_at is null;
  delete from public.table_reactions where message_id = p_message;
end $$;

-- Reagir ou tirar a reação.
create or replace function public.table_toggle_reaction(p_message uuid, p_emoji text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.table_messages;
begin
  select * into m from public.table_messages where id = p_message for update;
  if m.id is null or m.deleted_at is not null or not public.table_can_read_channel(m.channel_id) then
    raise exception 'não dá para reagir a esta mensagem';
  end if;
  delete from public.table_reactions where message_id = p_message and user_id = auth.uid() and emoji = p_emoji;
  if not found then
    insert into public.table_reactions (message_id, user_id, emoji) values (p_message, auth.uid(), p_emoji);
  end if;
end $$;

revoke execute on function public.table_can_read_channel(uuid) from public, anon;
revoke execute on function public.table_my_name() from public, anon, authenticated;
revoke execute on function public.table_campaign_people(uuid) from public, anon;
revoke execute on function public.table_list_channels(uuid) from public, anon;
revoke execute on function public.table_create_channel(uuid, text, uuid[]) from public, anon;
revoke execute on function public.table_direct_channel(uuid, uuid) from public, anon;
revoke execute on function public.table_send_message(uuid, text, uuid, uuid) from public, anon;
revoke execute on function public.table_edit_message(uuid, text) from public, anon;
revoke execute on function public.table_delete_message(uuid) from public, anon;
revoke execute on function public.table_toggle_reaction(uuid, text) from public, anon;
grant execute on function public.table_can_read_channel(uuid) to authenticated;
grant execute on function public.table_campaign_people(uuid) to authenticated;
grant execute on function public.table_list_channels(uuid) to authenticated;
grant execute on function public.table_create_channel(uuid, text, uuid[]) to authenticated;
grant execute on function public.table_direct_channel(uuid, uuid) to authenticated;
grant execute on function public.table_send_message(uuid, text, uuid, uuid) to authenticated;
grant execute on function public.table_edit_message(uuid, text) to authenticated;
grant execute on function public.table_delete_message(uuid) to authenticated;
grant execute on function public.table_toggle_reaction(uuid, text) to authenticated;
