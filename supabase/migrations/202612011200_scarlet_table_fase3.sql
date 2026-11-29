-- =====================================================================
-- SCARLET-TABLE · Fase 3 · fichas do Travellers na mesa
--
-- Precisa das migrations das Fases 1 e 2 já aplicadas.
-- Cole TUDO isto em: Supabase → SQL Editor → New query → Run.
-- Pode rodar de novo sem problema. Não muda tabelas nem regras do Travellers:
-- a ficha continua sendo só a do Travellers (records, entity = 'Character').
--
-- Três camadas de dados:
--  1. Ficha (permanente)  → records. A mesa só LÊ; editar continua na página da ficha.
--  2. Participação         → st_table_members.character_id (qual ficha a pessoa usa nesta mesa).
--  3. Estado da sessão     → virá na Fase 7 (vida na sessão, condições), sem tocar na ficha.
--
-- Quem vê o quê (st_table_characters):
--  * mestre da mesa (inclui co-mestre e mestre da campanha) e o dono da ficha → ficha completa;
--  * os outros participantes → só nome, imagem, raça, classe, nível e origem.
--  * Os tokens de compartilhamento da ficha nunca saem.
--
-- Para desfazer: veja o bloco "REVERTER" no fim do arquivo.
-- =====================================================================

alter table public.st_table_members
  add column if not exists character_id uuid references public.records(id) on delete set null;
create index if not exists st_table_members_character_idx
  on public.st_table_members (character_id) where character_id is not null;

-- Escolher (ou tirar, com null) a ficha que você usa nesta mesa.
-- Só jogador ou mestre, e só com uma ficha sua.
create or replace function public.st_link_character(p_table uuid, p_character uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'faça login'; end if;
  if not exists (select 1 from public.st_table_members where table_id = p_table and user_id = auth.uid())
     or public.st_role(p_table) not in ('master', 'player') then
    raise exception 'só jogadores e mestres da mesa escolhem uma ficha';
  end if;
  if p_character is not null and not exists (
    select 1 from public.records
     where id = p_character and entity = 'Character'
       and public.my_email() <> '' and lower(created_by) = public.my_email()
  ) then
    raise exception 'só dá para usar uma ficha sua';
  end if;
  update public.st_table_members set character_id = p_character
   where table_id = p_table and user_id = auth.uid();
end $$;

-- Fichas da mesa, com o que cada um pode ver.
create or replace function public.st_table_characters(p_table uuid)
returns table (user_id uuid, display_name text, role text, character_id uuid, is_mine boolean, summary jsonb, sheet jsonb)
language sql stable security definer set search_path = public as $$
  with me as (select public.st_role(p_table) as role)
  select m.user_id, m.display_name, m.role, c.id, m.user_id = auth.uid(),
         jsonb_build_object(
           'name', c.data->>'name', 'image', c.data->>'lore_image', 'race', c.data->>'race',
           'char_class', c.data->>'char_class', 'level', c.data->'level', 'origin', c.data->>'origin'),
         case when me.role = 'master' or m.user_id = auth.uid()
              then c.data - 'share_token' - 'edit_token' end
    from me
    join public.st_table_members m on m.table_id = p_table
    join public.records c on c.id = m.character_id and c.entity = 'Character'
    -- A ficha precisa continuar sendo da pessoa (nada de ficha alheia por um vínculo antigo).
    join public.profiles p on p.id = m.user_id and lower(c.created_by) = lower(p.email)
   where me.role is not null
   order by m.joined_at;
$$;

-- Histórico: o gatilho de participantes passa a registrar também a troca de ficha.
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
    if new.character_id is distinct from old.character_id then
      perform public.st_log(new.table_id,
        case when new.character_id is null then 'character_unlinked' else 'character_linked' end,
        jsonb_build_object('name', new.display_name,
          'character', (select data->>'name' from public.records where id = coalesce(new.character_id, old.character_id))));
    end if;
  else
    perform public.st_log(old.table_id, case when old.user_id = auth.uid() then 'member_left' else 'member_removed' end,
      jsonb_build_object('name', old.display_name));
  end if;
  return null;
end $$;
revoke execute on function public.st_members_audit() from public, anon, authenticated;

revoke execute on function public.st_link_character(uuid, uuid) from public, anon;
revoke execute on function public.st_table_characters(uuid) from public, anon;
grant execute on function public.st_link_character(uuid, uuid) to authenticated;
grant execute on function public.st_table_characters(uuid) to authenticated;

-- =====================================================================
-- REVERTER (tira só os vínculos de ficha; nenhuma ficha é apagada)
--
--   drop function if exists public.st_table_characters(uuid), public.st_link_character(uuid, uuid);
--   alter table public.st_table_members drop column if exists character_id;
--   -- e rode de novo a migration da Fase 2 para voltar o gatilho de histórico ao anterior.
-- =====================================================================
