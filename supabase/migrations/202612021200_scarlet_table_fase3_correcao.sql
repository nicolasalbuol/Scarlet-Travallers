-- =====================================================================
-- SCARLET-TABLE · Fase 3 · correção da lista de fichas da mesa
--
-- Precisa da migration 202612011200_scarlet_table_fase3.sql já aplicada.
-- Cole TUDO isto em: Supabase → SQL Editor → New query → Run. Pode rodar de novo.
--
-- Corrige st_table_characters:
--  1. Jogador que saiu da campanha não aparece mais (antes o mestre continuava vendo a
--     ficha completa dele; no Travellers o mestre perde esse acesso quando o jogador sai).
--  2. O dono da ficha é conferido pelo e-mail do login (auth.users), a mesma fonte que
--     st_link_character usa. Antes era pelo perfil (profiles): conta sem perfil vinculava a
--     ficha, mas ela nunca aparecia.
-- Nenhuma tabela muda. Para desfazer: rode de novo a migration da Fase 3.
-- =====================================================================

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
    join public.st_tables t on t.id = p_table
    join public.records camp on camp.id = t.campaign_id
    join public.st_table_members m on m.table_id = t.id
    join public.records c on c.id = m.character_id and c.entity = 'Character'
    join auth.users u on u.id = m.user_id and lower(c.created_by) = lower(u.email)
   where me.role is not null
     and (m.role <> 'player' or exists (
           select 1 from public.campaign_members(camp.data) x where lower(x->>'user_email') = lower(u.email)))
   order by m.joined_at;
$$;

revoke execute on function public.st_table_characters(uuid) from public, anon;
grant execute on function public.st_table_characters(uuid) to authenticated;
