import { expect, test } from "@playwright/test";
import { campaign, mockSupabase, signIn } from "./supabase-mock.js";

const C1 = "c0000000-0000-4000-8000-000000000001";
const C2 = "c0000000-0000-4000-8000-000000000002";

const mesa = (over = {}) => ({
  id: "t0000000-0000-4000-8000-000000000001",
  campaign_id: C1,
  campaign_title: "A Fenda Escarlate",
  name: "Mesa de Sexta",
  description: "",
  cover_image: "",
  session_state: "idle",
  archived_at: null,
  created_at: "2026-11-29T00:00:00Z",
  my_role: "master",
  members: 3,
  ...over,
});

test("sem login, /mesas mostra a tela de entrada", async ({ page }) => {
  await mockSupabase(page);
  await page.goto("/mesas");
  await expect(page.getByRole("button", { name: /entrar/i }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mesas", exact: true })).toHaveCount(0);
});

test("banco sem a atualização do Scarlet-Table: aviso claro, sem botões que não funcionam", async ({ page }) => {
  await signIn(page);
  await mockSupabase(page, {
    records: [campaign({ id: C1, title: "A Fenda Escarlate" })],
    rpc: { st_list_my_tables: () => ({ status: 404, json: { code: "PGRST202", message: "Could not find the function" } }) },
  });
  await page.goto("/mesas");
  await expect(page.getByRole("alert")).toContainText("ainda não foi ativado");
  await expect(page.getByRole("button", { name: /nova mesa/i })).toHaveCount(0);
  await expect(page.getByLabel(/convite para uma mesa/i)).toHaveCount(0);
});

test("menu tem o item Mesas e o painel vazio explica o próximo passo", async ({ page }) => {
  await signIn(page);
  await mockSupabase(page, {
    records: [
      campaign({ id: C1, title: "A Fenda Escarlate" }),
      campaign({ id: C2, title: "Campanha de Outro", masterEmail: "outro@teste.local", members: [{ user_email: "mestre@teste.local" }] }),
    ],
    rpc: { st_list_my_tables: () => [] },
  });
  await page.goto("/mesas");
  await expect(page.locator('aside a[href="/mesas"]')).toContainText("Mesas");
  await expect(page.getByRole("heading", { name: "Mesas", exact: true })).toBeVisible();
  await expect(page.getByText("Você ainda não está em nenhuma mesa.")).toBeVisible();

  const campanhas = page.getByRole("region", { name: "Suas campanhas" });
  await expect(campanhas.getByRole("listitem")).toHaveCount(2);
  // Só a campanha em que sou mestre oferece "Criar mesa".
  await expect(campanhas.getByRole("button", { name: /criar mesa/i })).toHaveCount(1);
});

test("lista as mesas com campanha, papel e participantes", async ({ page }) => {
  await signIn(page);
  await mockSupabase(page, {
    records: [campaign({ id: C1, title: "A Fenda Escarlate" })],
    rpc: {
      st_list_my_tables: () => [
        mesa(),
        mesa({ id: "t2", name: "Mesa Arquivada", my_role: "observer", members: 1, archived_at: "2026-11-20T00:00:00Z" }),
      ],
    },
  });
  await page.goto("/mesas");
  const minhas = page.getByRole("region", { name: "Minhas mesas" });
  const cards = minhas.getByRole("listitem");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText("Mesa de Sexta");
  await expect(cards.nth(0)).toContainText("A Fenda Escarlate");
  await expect(cards.nth(0)).toContainText("Mestre");
  await expect(cards.nth(0)).toContainText("3 participantes");
  await expect(cards.nth(1)).toContainText("Observador");
  await expect(cards.nth(1)).toContainText("Arquivada");
  await expect(page.getByRole("region", { name: "Suas campanhas" })).toContainText("1 mesa");
});

test("código de convite inválido avisa e não muda a lista", async ({ page }) => {
  await signIn(page);
  const calls = await mockSupabase(page, {
    rpc: { st_list_my_tables: () => [], st_accept_invitation: () => null },
  });
  await page.goto("/mesas");
  await page.getByLabel(/convite para uma mesa/i).fill("ab-cd 12");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Código inválido, vencido ou cancelado")).toBeVisible();
  expect(calls.find((c) => c.name === "st_accept_invitation").body).toEqual({ p_code: "ABCD12" });
});

test("mestre cria uma mesa e ela aparece na lista", async ({ page }) => {
  await signIn(page);
  let created = false;
  const calls = await mockSupabase(page, {
    records: [campaign({ id: C1, title: "A Fenda Escarlate" })],
    rpc: {
      st_list_my_tables: () => (created ? [mesa({ name: "Mesa Nova", members: 1 })] : []),
      st_create_table: () => {
        created = true;
        return "t0000000-0000-4000-8000-000000000001";
      },
    },
  });
  await page.goto("/mesas");
  await page.getByRole("region", { name: "Suas campanhas" }).getByRole("button", { name: /criar mesa/i }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("A Fenda Escarlate");
  const save = dialog.getByRole("button", { name: "Criar mesa" });
  await expect(save).toBeDisabled(); // sem nome não salva
  await dialog.getByLabel("Nome da mesa").fill("  Mesa Nova  ");
  await save.click();

  await expect(page.getByText("Mesa criada!")).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("region", { name: "Minhas mesas" }).getByRole("listitem")).toContainText("Mesa Nova");
  expect(calls.find((c) => c.name === "st_create_table").body).toEqual({
    p_campaign: C1,
    p_name: "Mesa Nova",
    p_description: "",
  });
});

test("erro do servidor ao criar aparece para a pessoa", async ({ page }) => {
  await signIn(page);
  await mockSupabase(page, {
    records: [campaign({ id: C1, title: "A Fenda Escarlate" })],
    rpc: {
      st_list_my_tables: () => [],
      st_create_table: () => ({ status: 400, json: { code: "P0001", message: "muitas mesas criadas seguidas; espere um minuto" } }),
    },
  });
  await page.goto("/mesas");
  await page.getByRole("button", { name: /nova mesa/i }).click();
  await page.getByRole("dialog").getByLabel("Nome da mesa").fill("Outra");
  await page.getByRole("dialog").getByRole("button", { name: "Criar mesa" }).click();
  await expect(page.getByText("muitas mesas criadas seguidas; espere um minuto")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeVisible();
});
