-- Scarlet-Table · Mapa compartilhado. Requer a migration de sessões.
-- Uma linha por sessão, criada no primeiro uso. Só se envia a posição final de cada movimento.
create table if not exists public.table_maps (
  session_id uuid primary key references public.table_sessions(id) on delete cascade,
  image_url text not null default '' check (length(image_url) <= 2048),
  tokens jsonb not null default '{}' check (jsonb_typeof(tokens) = 'object'),
  revision bigint not null default 0
);

alter table public.table_maps enable row level security;
revoke all on public.table_maps from public, anon, authenticated;
grant select on public.table_maps to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'table_maps' and policyname = 'mapas: participantes da sessão') then
    create policy "mapas: participantes da sessão" on public.table_maps
      for select to authenticated using (
        exists (select 1 from public.table_sessions s where s.id = session_id and public.table_role(s.campaign_id) is not null)
      );
  end if;
end $$;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                    and schemaname = 'public' and tablename = 'table_maps') then
    alter publication supabase_realtime add table public.table_maps;
  end if;
end $$;

-- A interface passa somente a intenção. O banco verifica o papel e a ficha atual,
-- serializa as alterações do mesmo tabuleiro e detecta conflitos por peça.
create or replace function public.table_map_action(
  p_session uuid, p_action text, p_token uuid default null, p_character uuid default null,
  p_label text default null, p_x integer default null, p_y integer default null,
  p_version bigint default null, p_image text default null
) returns public.table_maps language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid;
  v_status text;
  v_role text;
  v_map public.table_maps;
  v_piece jsonb;
  v_label text;
  v_id text := p_token::text;
  v_email text := public.my_email();
begin
  if auth.uid() is null then raise exception 'Faça login para usar o mapa.'; end if;
  select campaign_id, status into v_campaign, v_status
    from public.table_sessions where id = p_session for share;
  v_role := public.table_role(v_campaign);
  if v_role is null then raise exception 'Você não participa desta mesa.'; end if;
  if v_status = 'ended' then raise exception 'Esta sessão já foi encerrada.'; end if;
  if p_action is null or p_action not in ('image', 'add', 'move', 'remove') then
    raise exception 'Ação inválida.';
  end if;
  if v_role <> 'master' and (p_action <> 'move' or v_status <> 'active') then
    raise exception 'Só o mestre pode alterar o mapa ou mover peças fora de uma sessão em andamento.';
  end if;
  if p_action <> 'image' and p_token is null then raise exception 'Escolha uma peça.'; end if;
  if p_action in ('add', 'move') and
    (p_x is null or p_x not between 0 and 23 or p_y is null or p_y not between 0 and 17) then
    raise exception 'A posição está fora do mapa.';
  end if;

  insert into public.table_maps (session_id) values (p_session) on conflict do nothing;
  select * into v_map from public.table_maps where session_id = p_session for update;
  v_piece := v_map.tokens -> v_id;
  if p_action = 'image' then
    if p_version is distinct from v_map.revision then raise exception 'O mapa mudou. Tente novamente.'; end if;
    if p_image is null or (p_image <> '' and p_image !~ '^https://[a-z0-9-]+[.]supabase[.]co/storage/v1/object/public/uploads/[0-9a-f-]+[.](png|jpe?g|webp|avif)$') then
      raise exception 'Escolha uma imagem enviada ao site.';
    end if;
    v_map.image_url := p_image;
  elsif p_action = 'add' then
    if v_piece is not null then return v_map; end if; -- reenvio da mesma peça
    if (select count(*) from jsonb_object_keys(v_map.tokens)) >= 96 then
      raise exception 'O mapa já tem 96 peças.';
    end if;
    if p_character is not null then
      select left(coalesce(nullif(btrim(ch.data->>'name'), ''), 'Personagem'), 40) into v_label
        from public.records c cross join lateral public.campaign_members(c.data) m
        join public.records ch on ch.id = p_character and ch.entity = 'Character'
          and lower(ch.created_by) = lower(m->>'user_email')
       where c.id = v_campaign and m->>'character_id' = p_character::text;
      if not found then raise exception 'Esta ficha não está vinculada à campanha.'; end if;
      if exists (select 1 from jsonb_each(v_map.tokens) where value->>'character_id' = p_character::text) then
        raise exception 'Esta ficha já está no mapa.';
      end if;
    else
      v_label := btrim(coalesce(p_label, ''));
      if length(v_label) not between 1 and 40 then raise exception 'Digite um nome com até 40 caracteres.'; end if;
    end if;
    v_piece := jsonb_build_object('id', p_token, 'label', v_label, 'character_id', p_character);
  else
    if v_piece is null or p_version is distinct from (v_piece->>'version')::bigint then
      raise exception 'A peça mudou. Confira o mapa e tente de novo.';
    end if;
    if v_role <> 'master' and not exists (
      select 1 from public.records c cross join lateral public.campaign_members(c.data) m
        join public.records ch on ch.id = (v_piece->>'character_id')::uuid and ch.entity = 'Character'
          and lower(ch.created_by) = v_email
       where c.id = v_campaign and lower(m->>'user_email') = v_email and m->>'character_id' = ch.id::text
    ) then raise exception 'Você só pode mover a peça da sua ficha.'; end if;
    if p_action = 'remove' then v_map.tokens := v_map.tokens - v_id; end if;
  end if;

  if p_action in ('add', 'move') then
    if exists (select 1 from jsonb_each(v_map.tokens)
                where key <> v_id and (value->>'x')::int = p_x and (value->>'y')::int = p_y) then
      raise exception 'Essa casa já está ocupada.';
    end if;
    v_piece := v_piece || jsonb_build_object('x', p_x, 'y', p_y, 'version', v_map.revision + 1);
    v_map.tokens := jsonb_set(v_map.tokens, array[v_id], v_piece);
  end if;

  delete from public.rate_events where email = v_email and kind = 'table_map' and at < now() - interval '10 seconds';
  if (select count(*) from public.rate_events where email = v_email and kind = 'table_map') >= 30 then
    raise exception 'Muitos movimentos. Aguarde alguns segundos.';
  end if;
  insert into public.rate_events (email, kind) values (v_email, 'table_map');
  update public.table_maps set tokens = v_map.tokens, image_url = v_map.image_url, revision = revision + 1
    where session_id = p_session returning * into v_map;
  return v_map;
end $$;

revoke execute on function public.table_map_action(uuid, text, uuid, uuid, text, integer, integer, bigint, text) from public, anon;
grant execute on function public.table_map_action(uuid, text, uuid, uuid, text, integer, integer, bigint, text) to authenticated;
