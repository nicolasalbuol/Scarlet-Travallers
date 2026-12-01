import { describe, expect, it } from "vitest";
import { countTablesByCampaign, normalizeCode } from "@/table/lib/tables";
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
