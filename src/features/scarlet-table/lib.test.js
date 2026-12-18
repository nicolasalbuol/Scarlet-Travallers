import { describe, expect, it } from "vitest";
import { countAnswers, groupReactions, groupSessions, isoToLocalInput, localInputToIso, statusActions } from "@/features/scarlet-table/lib";
import { TableApiError } from "@/features/scarlet-table/api";

describe("statusActions", () => {
  it("segue o mesmo caminho que o banco aceita", () => {
    expect(statusActions("scheduled").map((a) => a.to)).toEqual(["active"]);
    expect(statusActions("active").map((a) => a.to)).toEqual(["paused", "ended"]);
    expect(statusActions("paused").map((a) => a.to)).toEqual(["active", "ended"]);
    expect(statusActions("ended")).toEqual([]);
  });
});

describe("groupSessions", () => {
  const s = (id, status, extra = {}) => ({ id, status, created_at: "2026-12-01T00:00:00Z", ...extra });
  it("separa abertas, próximas (por data, sem data no fim) e histórico (mais recente primeiro)", () => {
    const { open, upcoming, history } = groupSessions([
      s("a", "scheduled"),
      s("b", "scheduled", { scheduled_at: "2026-12-20T20:00:00Z" }),
      s("c", "scheduled", { scheduled_at: "2026-12-10T20:00:00Z" }),
      s("d", "paused"),
      s("e", "ended", { ended_at: "2026-11-01T00:00:00Z" }),
      s("f", "ended", { ended_at: "2026-11-20T00:00:00Z" }),
    ]);
    expect(open.map((x) => x.id)).toEqual(["d"]);
    expect(upcoming.map((x) => x.id)).toEqual(["c", "b", "a"]);
    expect(history.map((x) => x.id)).toEqual(["f", "e"]);
  });
  it("lista vazia ou nula", () => {
    expect(groupSessions(null)).toEqual({ open: [], upcoming: [], history: [] });
  });
});

describe("countAnswers", () => {
  it("conta só a sessão pedida", () => {
    const rows = [
      { session_id: "1", answer: "yes" },
      { session_id: "1", answer: "yes" },
      { session_id: "1", answer: "no" },
      { session_id: "2", answer: "maybe" },
    ];
    expect(countAnswers(rows, "1")).toEqual({ yes: 2, maybe: 0, no: 1 });
  });
});

describe("data e hora do formulário", () => {
  it("ida e volta pelo campo datetime-local mantém a hora local", () => {
    expect(isoToLocalInput(localInputToIso("2026-12-10T20:00"))).toBe("2026-12-10T20:00");
  });
  it("vazio vira sem data", () => {
    expect(localInputToIso("")).toBeNull();
    expect(isoToLocalInput(null)).toBe("");
  });
});

describe("TableApiError", () => {
  it("reconhece banco sem a migration da Mesa", () => {
    expect(new TableApiError({ code: "PGRST205" }).notInstalled).toBe(true);
    expect(new TableApiError({ code: "P0001", message: "só o mestre controla a sessão" }).notInstalled).toBe(false);
  });
});

describe("groupReactions", () => {
  it("agrupa por emoji, na ordem fixa, e marca as minhas", () => {
    const rows = [
      { message_id: "m1", user_id: "eu", emoji: "🎲" },
      { message_id: "m1", user_id: "ana", emoji: "🎲" },
      { message_id: "m1", user_id: "ana", emoji: "👍" },
      { message_id: "m2", user_id: "eu", emoji: "😂" },
    ];
    expect(groupReactions(rows, "m1", "eu")).toEqual([
      { emoji: "👍", count: 1, mine: false },
      { emoji: "🎲", count: 2, mine: true },
    ]);
    expect(groupReactions(null, "m1", "eu")).toEqual([]);
  });
});
