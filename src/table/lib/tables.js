export const ROLE_LABELS = { master: "Mestre", player: "Jogador", observer: "Observador" };

export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 2000;

/** Código de convite como o banco espera: só letras e números, em maiúsculas. */
export function normalizeCode(raw) {
  return String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

/** Quantas mesas (não arquivadas) cada campanha tem: { [campaign_id]: n }. */
export function countTablesByCampaign(tables) {
  const out = {};
  for (const t of tables || []) {
    if (!t.archived_at) out[t.campaign_id] = (out[t.campaign_id] || 0) + 1;
  }
  return out;
}
