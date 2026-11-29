/**
 * Scarlet-Table: chamadas ao Supabase para mesas, participantes, convites e histórico.
 * Quem pode o quê é decidido no banco (supabase/migrations/*_scarlet_table_*.sql), não aqui.
 */
import { supabase } from "@/api/supabase";

// Função ou tabela ainda não existe no banco = a migration do Scarlet-Table não foi aplicada.
const MISSING = new Set(["PGRST202", "PGRST205", "42883", "42P01"]);

export class TableApiError extends Error {
  constructor(error) {
    super(error?.message || "Erro no servidor");
    this.code = error?.code;
    this.notInstalled = MISSING.has(error?.code);
  }
}

async function run(label, request) {
  const { data, error } = await request;
  if (error) {
    console.error("[scarlet-table]", label, error);
    throw new TableApiError(error);
  }
  return data;
}

const rpc = (name, args) => run(name, supabase.rpc(name, args));

// --- Leitura -------------------------------------------------------------

export const listMyTables = () => rpc("st_list_my_tables").then((rows) => rows || []);

/** Mesa + meu papel + se sou dono. `table` é null se não existe ou se não tenho acesso. */
export async function getTableOverview(id) {
  const [table, role, canOwn] = await Promise.all([
    run("st_tables", supabase.from("st_tables").select("*").eq("id", id).maybeSingle()),
    rpc("st_role", { p_table: id }),
    rpc("st_can_own", { p_table: id }),
  ]);
  return { table, role, canOwn: !!canOwn };
}

export const listMembers = (tableId) =>
  run(
    "st_table_members",
    supabase.from("st_table_members").select("user_id, role, display_name, joined_at").eq("table_id", tableId).order("joined_at")
  );

export const listInvitations = (tableId) =>
  run(
    "st_invitations",
    supabase
      .from("st_invitations")
      .select("id, code, role, expires_at, max_uses, uses, revoked_at, created_at")
      .eq("table_id", tableId)
      .order("created_at", { ascending: false })
      .limit(50)
  );

export const listEvents = (tableId) =>
  run(
    "st_table_events",
    supabase
      .from("st_table_events")
      .select("id, at, actor_name, kind, detail")
      .eq("table_id", tableId)
      .order("at", { ascending: false })
      .limit(100)
  );

// --- Mesa ----------------------------------------------------------------

export const createTable = ({ campaignId, name, description }) =>
  rpc("st_create_table", { p_campaign: campaignId, p_name: name, p_description: description || "" });

export const updateTable = (id, { name, description, coverImage, rpgSystem }) =>
  rpc("st_update_table", {
    p_table: id,
    p_name: name,
    p_description: description || "",
    p_cover_image: coverImage || "",
    p_rpg_system: rpgSystem || "",
  });

export const setArchived = (id, archived) => rpc("st_set_archived", { p_table: id, p_archived: archived });
export const setSessionState = (id, state) => rpc("st_set_session_state", { p_table: id, p_state: state });
export const duplicateTable = (id) => rpc("st_duplicate_table", { p_table: id });
export const deleteTable = (id) => rpc("st_delete_table", { p_table: id });
export const transferTable = (id, userId) => rpc("st_transfer_table", { p_table: id, p_user: userId });

// --- Participantes e convites ---------------------------------------------

/** Devolve o id da mesa, ou null se o código não existe, venceu ou foi cancelado. */
export const acceptInvitation = (code) => rpc("st_accept_invitation", { p_code: code });
export const createInvitation = (tableId, role, hours) =>
  rpc("st_create_invitation", { p_table: tableId, p_role: role, p_hours: hours });
export const revokeInvitation = (invitationId) => rpc("st_revoke_invitation", { p_invitation: invitationId });
export const setMemberRole = (tableId, userId, role) =>
  rpc("st_set_member_role", { p_table: tableId, p_user: userId, p_role: role });
export const removeMember = (tableId, userId) => rpc("st_remove_member", { p_table: tableId, p_user: userId });
export const leaveTable = (tableId) => rpc("st_leave_table", { p_table: tableId });

// --- Fichas do Travellers --------------------------------------------------

/** Fichas vinculadas à mesa. `sheet` vem completa só para mestres e para o dono; os outros recebem `summary`. */
export const listTableCharacters = (tableId) =>
  rpc("st_table_characters", { p_table: tableId }).then((rows) => rows || []);

/** Escolhe a ficha que eu uso nesta mesa (null = tirar). Só fichas minhas. */
export const linkCharacter = (tableId, characterId) =>
  rpc("st_link_character", { p_table: tableId, p_character: characterId });
