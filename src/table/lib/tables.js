export const ROLE_LABELS = { master: "Mestre", player: "Jogador", observer: "Observador" };
const ROLE_WORDS = { master: "mestre", player: "jogador", observer: "observador" };

export const SESSION_LABELS = { idle: "Sem sessão", live: "Sessão em andamento", ended: "Sessão encerrada" };

export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 2000;

/** Validades oferecidas para convites, em horas. */
export const INVITE_DURATIONS = [
  { hours: 24, label: "1 dia" },
  { hours: 168, label: "7 dias" },
  { hours: 720, label: "30 dias" },
];

/** Código de convite como o banco espera: só letras e números, em maiúsculas. */
export function normalizeCode(raw) {
  return String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

/** Link que abre o painel de mesas com o código já preenchido. */
export function inviteLink(code, origin = window.location.origin) {
  return code ? `${origin}/mesas?convite=${encodeURIComponent(code)}` : "";
}

/** Situação de um convite na data `now`: ativo, vencido, esgotado ou cancelado. */
export function inviteStatus(inv, now = new Date()) {
  if (inv.revoked_at) return "revoked";
  if (new Date(inv.expires_at) <= now) return "expired";
  if (inv.uses >= inv.max_uses) return "used_up";
  return "active";
}

/** Quantas mesas (não arquivadas) cada campanha tem: { [campaign_id]: n }. */
export function countTablesByCampaign(tables) {
  const out = {};
  for (const t of tables || []) {
    if (!t.archived_at) out[t.campaign_id] = (out[t.campaign_id] || 0) + 1;
  }
  return out;
}

/** "Humana • Arcanista • Nível 3", pulando o que estiver vazio. */
export function characterLine(summary) {
  const s = summary || {};
  return [s.race, s.char_class, s.level ? `Nível ${s.level}` : ""].filter(Boolean).join(" • ") || "Ficha sem detalhes";
}

/** Frase do histórico para um evento de st_table_events. */
export function describeEvent(e) {
  const who = e.actor_name || "Alguém";
  const d = e.detail || {};
  const role = (r) => ROLE_WORDS[r] || r || "?";
  switch (e.kind) {
    case "table_created":
      return `${who} criou a mesa "${d.name}"`;
    case "table_duplicated":
      return `${who} criou esta mesa como cópia de "${d.from}"`;
    case "table_updated":
      return `${who} editou ${(d.fields || []).join(", ") || "a mesa"}`;
    case "table_archived":
      return `${who} arquivou a mesa`;
    case "table_unarchived":
      return `${who} reabriu a mesa`;
    case "session_started":
      return `${who} iniciou a sessão`;
    case "session_ended":
      return `${who} encerrou a sessão`;
    case "owner_transferred":
      return `${who} passou a mesa para ${d.to || "outra pessoa"}`;
    case "member_joined":
      return `${d.name || who} entrou como ${role(d.role)}`;
    case "member_role_changed":
      return `${who} mudou ${d.name} de ${role(d.from)} para ${role(d.to)}`;
    case "member_removed":
      return `${who} tirou ${d.name} da mesa`;
    case "member_left":
      return `${d.name || who} saiu da mesa`;
    case "invite_created":
      return `${who} criou um convite de ${role(d.role)}`;
    case "invite_revoked":
      return `${who} cancelou um convite de ${role(d.role)}`;
    case "character_linked":
      return `${d.name || who} escolheu a ficha "${d.character || "?"}"`;
    case "character_unlinked":
      return `${d.name || who} tirou a ficha "${d.character || "?"}" da mesa`;
    default:
      return `${who}: ${e.kind}`;
  }
}
