import { expect, test } from "@playwright/test";
import { mockSupabase, signIn } from "./supabase-mock.js";

const card = (page, name) => page.getByRole("button", { name, exact: true }).locator("..");
const step = (page, name) => page.getByRole("button", { name, exact: true }).click();
const choose = (page, name) => card(page, name).getByRole("button", { name: "Escolher" }).click();
const next = (page) => step(page, "Próxima etapa");

const builderRecord = (step_id, label, order, options = []) => ({
  id: `builder-${step_id}`,
  entity: "BuilderContent",
  data: { step_id, label, order, options },
});

async function openBuilder(page, records = []) {
  await signIn(page);
  await mockSupabase(page, { records });
  const content = page.waitForResponse((response) => response.url().includes("entity=eq.BuilderContent"));
  await page.goto("/character/new");
  await content;
}

test("trocar a C.A.S.A. principal descarta o Núcleo Único anterior", async ({ page }, testInfo) => {
  await openBuilder(page);
  await choose(page, "Delta");
  await step(page, "C.A.S.A. 1 (Principal)");
  await choose(page, "Bubukianos");
  await next(page);
  const nucleus = page.getByText("Núcleo Único", { exact: true }).locator("..");
  await nucleus.getByRole("button").first().click();
  await step(page, "Confirmar");
  await choose(page, "Mahō");

  await step(page, "Vínculos");
  await step(page, "Plano Imaginário");
  const astral = page.getByRole("button", { name: /^Círculo Astral/ });
  await expect(astral).toContainText("Núcleo Único");
  await astral.screenshot({ path: testInfo.outputPath("astral-bloqueado.png") });

  await step(page, "C.A.S.A. 1 (Principal)");
  await choose(page, "Crawlers");
  await step(page, "C.A.S.A. 2");
  await choose(page, "Bubukianos");
  await step(page, "C.A.S.A. 1 (Principal)");
  await choose(page, "Mahō");
  await step(page, "Vínculos");
  await step(page, "Plano Imaginário");
  await expect(astral).toHaveText("Círculo Astral");
  await expect(card(page, "FOGO").getByRole("button", { name: "Escolher" })).toBeEnabled();
  await card(page, "FOGO").screenshot({ path: testInfo.outputPath("astral-liberado.png") });
  await choose(page, "FOGO");
  await expect(page.getByRole("button", { name: "Remover FOGO" })).toBeVisible();

  await step(page, "C.A.S.A. 1 (Principal)");
  await choose(page, "Crawlers");
  await step(page, "Vínculos");
  await step(page, "Plano Imaginário");
  await expect(astral).toContainText("Requer C.A.S.A. Mahō");
  await expect(page.getByRole("button", { name: "Remover FOGO" })).toHaveCount(0);
  await choose(page, "Destruição");
  await step(page, "Plano Material");
  const celeste = page.getByRole("button", { name: "Círculo Celeste", exact: true });
  await expect(celeste).toBeVisible();
  await choose(page, "Pyrus — As Chamas Vivas");
  await expect(page.getByRole("button", { name: "Remover Pyrus — As Chamas Vivas" })).toBeVisible();
});

test("reavalia classe secundária e raça híbrida vindas do cadastro", async ({ page }) => {
  const records = [
    builderRecord("origem", "Origem", 0, [{ name: "ALPHA" }]),
    builderRecord("raca", "Raça", 1, [{ name: "Humano" }, { name: "Qaréen" }]),
    builderRecord("classe", "Classe", 2, [
      { name: "Guerreiro" },
      { name: "Mago" },
      { name: "OCULTISTA", prerequisites: [{ type: "origem", value: "Alpha" }, { type: "raca", value: "Qareen" }] },
    ]),
    builderRecord("vinculos", "Vínculos", 3),
  ];
  await openBuilder(page, records);
  await choose(page, "ALPHA");
  await step(page, "Classe 1");
  await choose(page, "Guerreiro");
  await step(page, "Classe 2");
  await expect(page.getByRole("button", { name: /^OCULTISTA Requer/ })).toBeVisible();

  await step(page, "Raça");
  await page.getByRole("button", { name: /Raça Híbrida/ }).click();
  await choose(page, "Humano");
  await choose(page, "Qaréen");
  await next(page);
  await page.getByRole("heading", { name: "Humano" }).locator("..").getByRole("button", { name: /^Vantagem/ }).click();
  const qareen = page.getByRole("heading", { name: "Qaréen" }).locator("..");
  await expect(qareen.getByRole("button", { name: /^Desvantagem/ })).not.toHaveText("Desvantagem—");
  await qareen.getByRole("button", { name: /^Desvantagem/ }).click();
  await step(page, "OK");
  await step(page, "Classe 2");
  await choose(page, "OCULTISTA");
  await next(page);
  await page.getByRole("button", { name: /^Conhecimento Proibido/ }).click();
  await page.getByRole("button", { name: /^Véu Sombrio/ }).click();
  await step(page, "OK");

  await step(page, "Vínculos");
  await step(page, "Outro Lado");
  await choose(page, "❈ Conhecimento");
  await step(page, "Plano Imaginário");
  await choose(page, "Os Punhos de Titânio (Elemento Físico)");
  await expect(page.getByText("2 / 2", { exact: true })).toBeVisible();

  await step(page, "Raça");
  await card(page, "Qaréen").getByRole("button", { name: "Selecionado" }).click();
  await step(page, "Vínculos");
  await step(page, "Outro Lado");
  await expect(page.getByRole("button", { name: /^Círculo Paranormal/ })).toContainText("Requer a classe Ocultista");
  await step(page, "Plano Imaginário");
  await expect(page.getByRole("button", { name: /^Círculos Espirituais/ })).toContainText("Requer a raça Qareen");
  await expect(page.getByText("0 / 2", { exact: true })).toBeVisible();
});

test("C.A.S.A. secundária libera o Astral após o vínculo obrigatório", async ({ page }) => {
  await openBuilder(page, [
    builderRecord("origem", "Origem", 0, [{ name: "DÉLTA" }]),
    builderRecord("casa", "C.A.S.A.", 1, [{ name: "Shadows" }, { name: "Maho" }]),
    builderRecord("vinculos", "Vínculos", 2),
  ]);
  await choose(page, "DÉLTA");
  await step(page, "C.A.S.A. 1 (Principal)");
  await choose(page, "Shadows");
  await step(page, "C.A.S.A. 2");
  await choose(page, "Maho");
  await step(page, "Vínculos");
  await step(page, "Plano Imaginário");
  await expect(page.getByRole("button", { name: /^FOGO Escolha primeiro/ })).toBeVisible();
  await choose(page, "Sombras");
  await choose(page, "FOGO");
  await expect(page.getByText("2 / 2", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^TECH Signo incompatível/ })).toBeVisible();
});

test("preserva a incompatibilidade Terreno/Corrompido e o limite Beta", async ({ page }) => {
  await openBuilder(page);
  await choose(page, "Zeta");
  await step(page, "Vínculos");
  await page.getByPlaceholder("Buscar elemento...").fill("Estrela");
  await choose(page, "Estrela");
  await page.getByPlaceholder("Buscar elemento...").fill("Podridão");
  await expect(page.getByRole("button", { name: /^Podridão Trancado/ })).toBeVisible();

  await step(page, "Origem");
  await choose(page, "Beta");
  await step(page, "Vínculos");
  await expect(page.getByRole("button", { name: /^Círculo Terreno Origem Beta/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remover Estrela" })).toHaveCount(0);
  await choose(page, "Podridão");
  await choose(page, "Sangue Maldito");
  await expect(page.getByRole("button", { name: "Remover Podridão" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remover Sangue Maldito" })).toBeVisible();
  await expect(page.getByText("1 / 1", { exact: true })).toBeVisible();
});

for (const scenario of [
  { circle: "Círculo Celeste", plane: "Plano Material", origin: "Ômega", step: "C.A.S.A.", requirement: "Bubukianos", element: "Pyrus — As Chamas Vivas" },
  { circle: "Círculo Astral", plane: "Plano Imaginário", origin: "Ômega", step: "C.A.S.A.", requirement: "Mahō", element: "FOGO" },
  { circle: "Círculo Paranormal", plane: "Outro Lado", origin: "Zeta", step: "Classe", requirement: "Ocultista", element: "❈ Conhecimento" },
  { circle: "Círculos Espirituais", plane: "Plano Imaginário", origin: "Zeta", step: "Raça", requirement: "Qareen", element: "Os Punhos de Titânio (Elemento Físico)" },
]) {
  test(`${scenario.circle}: desbloqueia ao selecionar o pré-requisito`, async ({ page }, testInfo) => {
    await openBuilder(page);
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
    await card(page, scenario.element).screenshot({ path: testInfo.outputPath("liberado.png") });
    await choose(page, scenario.element);
    await expect(card(page, scenario.element).getByRole("button", { name: "Selecionado" })).toBeVisible();
    await expect(page.getByRole("button", { name: `Remover ${scenario.element}`, exact: true })).toBeVisible();
  });
}
