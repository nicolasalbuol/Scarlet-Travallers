/**
 * Scarlet-Table: chamadas ao Supabase. Quem pode o quê é decidido no banco
 * (supabase/migrations/*_table_*.sql), nunca aqui.
 */
import { supabase } from "@/api/supabase";

// Tabela ou função ainda não existe = a migration não foi aplicada no banco.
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

// --- Sessões --------------------------------------------------------------

/** Sessões que eu posso ver (o banco filtra pelas minhas campanhas). Sem campanha = todas as minhas. */
export const listSessions = (campaignId) => {
  let q = supabase.from("table_sessions").select("*").order("created_at", { ascending: false }).limit(200);
  if (campaignId) q = q.eq("campaign_id", campaignId);
  return run("table_sessions", q);
};

export const getSession = (id) =>
  run("table_sessions", supabase.from("table_sessions").select("*").eq("id", id).maybeSingle());

export const listAttendance = (sessionIds) =>
  sessionIds.length
    ? run("table_attendance", supabase.from("table_attendance").select("*").in("session_id", sessionIds))
    : Promise.resolve([]);

export const createSession = ({ campaignId, title, description, scheduledAt }) =>
  rpc("table_create_session", {
    p_campaign: campaignId,
    p_title: title,
    p_description: description || "",
    p_scheduled_at: scheduledAt || null,
  });

export const updateSession = (id, { title, description, scheduledAt, journal }) =>
  rpc("table_update_session", {
    p_session: id,
    p_title: title,
    p_description: description || "",
    p_scheduled_at: scheduledAt || null,
    p_journal: journal || "",
  });

export const setSessionStatus = (id, status) => rpc("table_set_session_status", { p_session: id, p_status: status });
export const deleteSession = (id) => rpc("table_delete_session", { p_session: id });
export const answerAttendance = (id, answer) => rpc("table_answer_attendance", { p_session: id, p_answer: answer });
