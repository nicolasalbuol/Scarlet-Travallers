export const STATUS_LABELS = {
  scheduled: "Agendada",
  active: "Em andamento",
  paused: "Pausada",
  ended: "Encerrada",
};

export const ANSWER_LABELS = { yes: "Vou", maybe: "Talvez", no: "Não vou" };

/** Botões de estado que o mestre vê, na ordem, conforme o estado atual (o banco confere de novo). */
export function statusActions(status) {
  switch (status) {
    case "scheduled":
      return [{ to: "active", label: "Iniciar sessão" }];
    case "active":
      return [{ to: "paused", label: "Pausar" }, { to: "ended", label: "Encerrar" }];
    case "paused":
      return [{ to: "active", label: "Retomar" }, { to: "ended", label: "Encerrar" }];
    default:
      return [];
  }
}

export const isOpen = (s) => s.status === "active" || s.status === "paused";

/**
 * Separa as sessões em abertas, próximas (por data; sem data por último) e histórico
 * (encerradas, mais recentes primeiro).
 */
export function groupSessions(sessions) {
  const open = [];
  const upcoming = [];
  const history = [];
  for (const s of sessions || []) {
    if (isOpen(s)) open.push(s);
    else if (s.status === "scheduled") upcoming.push(s);
    else history.push(s);
  }
  const when = (s) => (s.scheduled_at ? new Date(s.scheduled_at).getTime() : Infinity);
  upcoming.sort((a, b) => when(a) - when(b));
  history.sort((a, b) => new Date(b.ended_at || b.created_at) - new Date(a.ended_at || a.created_at));
  return { open, upcoming, history };
}

/** Contagem de respostas de presença de uma sessão: { yes, maybe, no }. */
export function countAnswers(attendance, sessionId) {
  const out = { yes: 0, maybe: 0, no: 0 };
  for (const a of attendance || []) if (a.session_id === sessionId) out[a.answer] += 1;
  return out;
}

export const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🎲"];
export const MESSAGES_PAGE = 50;

/** Reações de uma mensagem agrupadas: [{ emoji, count, mine }], na ordem de REACTIONS. */
export function groupReactions(reactions, messageId, myId) {
  const out = [];
  for (const emoji of REACTIONS) {
    const rows = (reactions || []).filter((r) => r.message_id === messageId && r.emoji === emoji);
    if (rows.length) out.push({ emoji, count: rows.length, mine: rows.some((r) => r.user_id === myId) });
  }
  return out;
}

/** "qua., 10 de dez., 20:00" no horário de quem está vendo. */
export function formatWhen(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Valor do campo <input type="datetime-local"> → ISO com o fuso de quem preencheu (vazio = sem data). */
export function localInputToIso(value) {
  return value ? new Date(value).toISOString() : null;
}

/** ISO → valor para <input type="datetime-local"> no horário local. */
export function isoToLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
