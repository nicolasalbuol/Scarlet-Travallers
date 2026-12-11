import { describe, expect, it } from "vitest";
import { circleLock, elementLock, sanitizeVinculos, toggleElement, vinculoContext, vinculoLimit } from "./vinculosRules";
import { buildPrereqState, evaluatePrerequisites } from "./prerequisites";

const scenarios = [
  ["celeste", { origin: "Ômega" }, { casa: " Bubukianos " }],
  ["astral", { origin: "Ômega" }, { casa: "Maho" }],
  ["paranormal", { origin: "Zeta" }, { char_class: "OCULTISTA" }],
  ["espiritual", { origin: "Zeta" }, { race: "qareen" }],
];

describe("desbloqueio dos vínculos", () => {
  it.each(scenarios)("libera o círculo %s quando a escolha é equivalente ao requisito", (circle, before, requirement) => {
    expect(circleLock(vinculoContext(before), [], circle)).not.toBe("");
    expect(circleLock(vinculoContext({ ...before, ...requirement }), [], circle)).toBe("");
  });

  it("reconhece escolhas secundárias (classe, raça e C.A.S.A.)", () => {
    expect(circleLock(vinculoContext({ origin: "Alpha", char_class_2: "Ocultista" }), [], "paranormal")).toBe("");
    expect(circleLock(vinculoContext({ origin: "Zeta", race_2: "Qareen" }), [], "espiritual")).toBe("");
    expect(circleLock(vinculoContext({ origin: "Delta", casa_2: "Mahō" }), [], "astral")).toBe("");
  });

  it("permite selecionar o vínculo astral assim que a C.A.S.A. atende ao requisito", () => {
    const ctx = vinculoContext({ origin: "Ômega", casa: "Maho" });
    expect(elementLock(ctx, [], "astral:FOGO")).toBe("");
    expect(toggleElement(ctx, [], "astral:FOGO")).toEqual([{ id: "astral:FOGO" }]);
  });

  it("mantém as restrições de origem e os vínculos predefinidos", () => {
    expect(circleLock(vinculoContext({ origin: "Beta", race: "Qareen" }), [], "espiritual")).not.toBe("");
    const ctx = vinculoContext({ origin: "Ômega", casa: "Shadows" });
    expect(elementLock(ctx, [], "terreno:Estrela")).not.toBe("");
    expect(elementLock(ctx, [{ id: "terreno:Sombras", casa: "Shadows" }], "terreno:Estrela")).toBe("");
  });

  it("não conserva vínculos acima do limite depois de trocar de origem", () => {
    const ctx = vinculoContext({ origin: "Beta" });
    const first = { id: "corrompido:Podridão" };
    expect(sanitizeVinculos(ctx, [first, { id: "corrompido:Sangue Maldito" }])).toEqual([first]);
    expect(vinculoLimit(ctx)).toBe(1);
  });

  it("reavalia pré-requisitos quando um vínculo é escolhido ou removido", () => {
    const item = { prerequisites: [{ type: "vinculo", value: "Estrela" }] };
    const chosen = toggleElement(vinculoContext({ origin: "Zeta" }), [], "terreno:Estrela");
    expect(evaluatePrerequisites(item, buildPrereqState({ vinculos: [] })).locked).toBe(true);
    expect(evaluatePrerequisites(item, buildPrereqState({ vinculos: chosen })).locked).toBe(false);
    expect(evaluatePrerequisites(item, buildPrereqState({ vinculos: [] })).locked).toBe(true);
  });
});
