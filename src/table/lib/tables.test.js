import { describe, expect, it } from "vitest";
import { characterLine, countTablesByCampaign, describeEvent, inviteLink, inviteStatus, normalizeCode } from "@/table/lib/tables";
import { TableApiError } from "@/table/api/tables";

describe("normalizeCode", () => {
  it("deixa só letras e números em maiúsculas", () => {
    expect(normalizeCode(" ab-c 12x ")).toBe("ABC12X");
  });
  it("aceita vazio e nulo", () => {
    expect(normalizeCode("")).toBe("");
    expect(normalizeCode(null)).toBe("");
  });
  it("corta em 16 caracteres (o banco aceita até 16)", () => {
    expect(normalizeCode("A".repeat(30))).toHaveLength(16);
  });
});

describe("countTablesByCampaign", () => {
  it("conta por campanha e ignora mesas arquivadas", () => {
    const tables = [
      { campaign_id: "c1" },
      { campaign_id: "c1" },
      { campaign_id: "c2" },
      { campaign_id: "c2", archived_at: "2026-11-29T00:00:00Z" },
    ];
    expect(countTablesByCampaign(tables)).toEqual({ c1: 2, c2: 1 });
  });
  it("lista vazia ou nula", () => {
    expect(countTablesByCampaign([])).toEqual({});
    expect(countTablesByCampaign(null)).toEqual({});
  });
});

describe("TableApiError", () => {
  it("reconhece banco sem a migration do Scarlet-Table", () => {
    expect(new TableApiError({ code: "PGRST202", message: "x" }).notInstalled).toBe(true);
    expect(new TableApiError({ code: "42883", message: "x" }).notInstalled).toBe(true);
  });
  it("erro comum do banco não é 'não instalado' e mantém a mensagem", () => {
    const e = new TableApiError({ code: "P0001", message: "só o mestre pode convidar" });
    expect(e.notInstalled).toBe(false);
    expect(e.message).toBe("só o mestre pode convidar");
  });
});

describe("inviteLink", () => {
  it("monta o link do painel com o código", () => {
    expect(inviteLink("ABCD2345", "https://site.test")).toBe("https://site.test/mesas?convite=ABCD2345");
  });
  it("sem código, sem link", () => {
    expect(inviteLink("", "https://site.test")).toBe("");
  });
});

describe("inviteStatus", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  const base = { expires_at: "2026-12-01T00:00:00Z", uses: 0, max_uses: 20, revoked_at: null };
  it("ativo", () => expect(inviteStatus(base, now)).toBe("active"));
  it("vencido", () => expect(inviteStatus({ ...base, expires_at: "2026-11-30T11:59:59Z" }, now)).toBe("expired"));
  it("esgotado", () => expect(inviteStatus({ ...base, uses: 20 }, now)).toBe("used_up"));
  it("cancelado vale mais que tudo", () =>
    expect(inviteStatus({ ...base, uses: 20, revoked_at: "2026-11-29T00:00:00Z" }, now)).toBe("revoked"));
});

describe("describeEvent", () => {
  it("frases do histórico", () => {
    expect(describeEvent({ actor_name: "Ana", kind: "table_updated", detail: { fields: ["nome", "capa"] } })).toBe("Ana editou nome, capa");
    expect(describeEvent({ actor_name: "Ana", kind: "member_role_changed", detail: { name: "Beto", from: "player", to: "master" } }))
      .toBe("Ana mudou Beto de jogador para mestre");
    expect(describeEvent({ actor_name: "Beto", kind: "member_joined", detail: { name: "Beto", role: "observer" } })).toBe("Beto entrou como observador");
    expect(describeEvent({ actor_name: "", kind: "session_started", detail: {} })).toBe("Alguém iniciou a sessão");
  });
  it("tipo desconhecido não quebra", () => {
    expect(describeEvent({ actor_name: "Ana", kind: "algo_novo" })).toBe("Ana: algo_novo");
  });
});

describe("characterLine", () => {
  it("junta raça, classe e nível", () => {
    expect(characterLine({ race: "Humana", char_class: "Arcanista", level: 3 })).toBe("Humana • Arcanista • Nível 3");
  });
  it("pula o que está vazio", () => {
    expect(characterLine({ race: "", char_class: "Arcanista", level: null })).toBe("Arcanista");
    expect(characterLine(null)).toBe("Ficha sem detalhes");
  });
});

describe("describeEvent: fichas", () => {
  it("entrou e saiu", () => {
    expect(describeEvent({ actor_name: "Ana", kind: "character_linked", detail: { name: "Ana", character: "Lyra" } })).toBe('Ana escolheu a ficha "Lyra"');
    expect(describeEvent({ actor_name: "Ana", kind: "character_unlinked", detail: { name: "Ana", character: "Lyra" } })).toBe('Ana tirou a ficha "Lyra" da mesa');
  });
});
