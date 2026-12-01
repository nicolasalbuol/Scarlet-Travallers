/**
 * Scarlet-Table: chamadas ao Supabase para mesas, participantes e convites.
 * Quem pode o quê é decidido no banco (supabase/migrations/*_scarlet_table_base.sql), não aqui.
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

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    console.error("[scarlet-table]", name, error);
    throw new TableApiError(error);
  }
  return data;
}

export const listMyTables = () => rpc("st_list_my_tables").then((rows) => rows || []);

export const createTable = ({ campaignId, name, description }) =>
  rpc("st_create_table", { p_campaign: campaignId, p_name: name, p_description: description || "" });

/** Devolve o id da mesa, ou null se o código não existe, venceu ou foi cancelado. */
export const acceptInvitation = (code) => rpc("st_accept_invitation", { p_code: code });
