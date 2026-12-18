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

// --- Chat -----------------------------------------------------------------

/** Canais que eu vejo na campanha (o banco cria o "geral" na primeira vez). */
export const listChannels = (campaignId) => rpc("table_list_channels", { p_campaign: campaignId });
export const campaignPeople = (campaignId) => rpc("table_campaign_people", { p_campaign: campaignId });
export const createChannel = (campaignId, name, memberIds) =>
  rpc("table_create_channel", { p_campaign: campaignId, p_name: name, p_members: memberIds });
export const directChannel = (campaignId, recipientId) =>
  rpc("table_direct_channel", { p_campaign: campaignId, p_recipient: recipientId });

/** Descobre novas conversas e a atividade dos demais canais sem trazer o texto das mensagens. */
export function watchChannels(campaignId, onChange) {
  const filter = { schema: "public", table: "table_channels", filter: `campaign_id=eq.${campaignId}` };
  const ch = supabase
    .channel(`table-channels-${campaignId}`)
    .on("postgres_changes", { ...filter, event: "INSERT" }, onChange)
    .on("postgres_changes", { ...filter, event: "UPDATE" }, onChange)
    .subscribe();
  return () => { supabase.removeChannel(ch); };
}

/** As `limit` mensagens mais recentes do canal, da mais nova para a mais antiga. */
export const listMessages = (channelId, limit) =>
  run(
    "table_messages",
    supabase.from("table_messages").select("*").eq("channel_id", channelId).order("created_at", { ascending: false }).limit(limit)
  );

export const listReactions = (messageIds) =>
  messageIds.length
    ? run("table_reactions", supabase.from("table_reactions").select("*").in("message_id", messageIds))
    : Promise.resolve([]);

/** `clientId` torna o envio idempotente: tentar de novo com o mesmo id não duplica a mensagem. */
export const sendMessage = (channelId, body, replyTo, clientId) =>
  rpc("table_send_message", { p_channel: channelId, p_body: body, p_reply_to: replyTo || null, p_client_id: clientId });
export const editMessage = (id, body) => rpc("table_edit_message", { p_message: id, p_body: body });
export const deleteMessage = (id) => rpc("table_delete_message", { p_message: id });
export const toggleReaction = (id, emoji) => rpc("table_toggle_reaction", { p_message: id, p_emoji: emoji });

/** Avisa quando uma mensagem do canal chega ou muda. O Realtime só entrega o que a RLS deixa ler. Devolve o "desligar". */
export function watchChannel(channelId, onChange, onStatus) {
  const ch = supabase
    .channel(`table-chat-${channelId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "table_messages", filter: `channel_id=eq.${channelId}` }, onChange)
    .subscribe(onStatus);
  return () => { supabase.removeChannel(ch); };
}
