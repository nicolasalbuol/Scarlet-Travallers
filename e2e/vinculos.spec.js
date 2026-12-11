import { expect, test } from "@playwright/test";
import { mockSupabase, signIn } from "./supabase-mock.js";

const card = (page, name) => page.getByRole("button", { name, exact: true }).locator("..");
const step = (page, name) => page.getByRole("button", { name, exact: true }).click();
const choose = (page, name) => card(page, name).getByRole("button", { name: "Escolher" }).click();

for (const scenario of [
  { circle: "Círculo Celeste", plane: "Plano Material", origin: "Ômega", step: "C.A.S.A.", requirement: "Bubukianos", element: "Pyrus — As Chamas Vivas" },
  { circle: "Círculo Astral", plane: "Plano Imaginário", origin: "Ômega", step: "C.A.S.A.", requirement: "Mahō", element: "FOGO" },
  { circle: "Círculo Paranormal", plane: "Outro Lado", origin: "Zeta", step: "Classe", requirement: "Ocultista", element: "❈ Conhecimento" },
  { circle: "Círculos Espirituais", plane: "Plano Imaginário", origin: "Zeta", step: "Raça", requirement: "Qareen", element: "Os Punhos de Titânio (Elemento Físico)" },
]) {
  test(`${scenario.circle}: desbloqueia ao selecionar o pré-requisito`, async ({ page }) => {
    await signIn(page);
    await mockSupabase(page);
    await page.goto("/character/new");
    await choose(page, scenario.origin);
    await step(page, "Vínculos");
    await step(page, scenario.plane);
    const circle = page.getByRole("button", { name: new RegExp(scenario.circle) });
    await expect(circle).toContainText("Requer");
    await step(page, scenario.step);
    if (scenario.step === "Raça") await page.getByRole("button", { name: /Raça Única/ }).click();
    await choose(page, scenario.requirement);
    await step(page, "Vínculos");
    await step(page, scenario.plane);
    await expect(circle).not.toContainText("Requer");
    if (await circle.locator("..").getByRole("button", { name: "Escolher" }).count() === 0) await circle.click();
    await expect(card(page, scenario.element).getByRole("button", { name: "Escolher" })).toBeVisible();
    await choose(page, scenario.element);
    await expect(card(page, scenario.element).getByRole("button", { name: "Selecionado" })).toBeVisible();
    await expect(page.getByRole("button", { name: `Remover ${scenario.element}`, exact: true })).toBeVisible();
  });
}
