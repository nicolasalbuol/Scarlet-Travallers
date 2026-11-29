import { expect, test } from "@playwright/test";
import { ME, campaign, mockSupabase, signIn } from "./supabase-mock.js";

const C1 = "c0000000-0000-4000-8000-000000000001";
const T1 = "t0000000-0000-4000-8000-000000000001";
const BETO = "00000000-0000-4000-8000-0000000000b3";
const LYRA = "f0000000-0000-4000-8000-000000000001";
const KAEL = "f0000000-0000-4000-8000-000000000002";
const BRAN = "f0000000-0000-4000-8000-000000000003";

const lyraData = {
  name: "Lyra", race: "Humana", char_class: "Arcanista", level: 3, origin: "Alpha",
  attributes: { FOR: 1, DES: 2, CON: 1, INT: 4, SAB: 3, CAR: 2 },
  pv: { total: 20, current: 15 }, pe: { total: 10, current: 10 }, ps: { total: 8, current: 8 },
  ca_physical: 12, ca_magical: 14, skills: [], inventory: "Grimório, 3 poções",
};
const character = (id, data) => ({
  id, entity: "Character", data, created_by: ME.email, created_date: "2026-11-01T00:00:00Z", updated_date: "2026-11-01T00:00:00Z",
});
const summary = (d) => ({ name: d.name, image: "", race: d.race || "", char_class: d.char_class || "", level: d.level ?? null, origin: d.origin || "" });

function mesaComFichas({ role = "player", myCharacters = [character(LYRA, lyraData), character(KAEL, { name: "Kael", level: 1 })] } = {}) {
  const brandData = { name: "Bran", race: "Elfo", char_class: "Guardião", level: 2, pv: { total: 30, current: 30 } };
  const state = { mine: null }; // id da ficha que eu uso nesta mesa
  const table = {
    id: T1, campaign_id: C1, name: "Mesa de Sexta", description: "", cover_image: "", rpg_system: "Scarlet Travellers",
    settings: {}, session_state: "idle", owner_id: BETO, archived_at: null,
  };
  const options = {
    records: [campaign({ id: C1, title: "A Fenda Escarlate" }), ...myCharacters],
    rows: {
      st_tables: () => [table],
      st_table_members: () => [
        { table_id: T1, user_id: BETO, role: "master", display_name: "Beto", joined_at: "2026-11-29T00:00:00Z" },
        { table_id: T1, user_id: ME.id, role, display_name: "Mestre Teste", joined_at: "2026-11-29T01:00:00Z" },
      ],
    },
    rpc: {
      st_role: () => role,
      st_can_own: () => false,
      st_table_characters: () => {
        const rows = [
          { user_id: BETO, display_name: "Beto", role: "player", character_id: BRAN, is_mine: false, summary: summary(brandData), sheet: role === "master" ? brandData : null },
        ];
        if (state.mine) {
          const d = myCharacters.find((c) => c.id === state.mine).data;
          rows.push({ user_id: ME.id, display_name: "Mestre Teste", role, character_id: state.mine, is_mine: true, summary: summary(d), sheet: d });
        }
        return rows;
      },
      st_link_character: ({ p_character }) => void (state.mine = p_character),
    },
  };
  return { state, options };
}

test("jogador escolhe a própria ficha e a vê completa; da outra pessoa vê só o resumo", async ({ page }) => {
  const { options } = mesaComFichas();
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);
  await page.getByRole("tab", { name: "Fichas" }).click();

  const minha = page.getByRole("region", { name: "Sua ficha nesta mesa" });
  await expect(minha).toContainText("Você ainda não escolheu uma ficha para esta mesa.");
  const naMesa = page.getByRole("region", { name: "Fichas na mesa" });
  await expect(naMesa.getByRole("listitem")).toHaveCount(1);
  await expect(naMesa).toContainText("Bran");
  await expect(naMesa).toContainText("Elfo • Guardião • Nível 2");
  await expect(naMesa.getByRole("button", { name: "Ver ficha" })).toHaveCount(0); // ficha alheia: só resumo
  await expect(page.getByText("Das fichas dos outros jogadores você vê só o resumo")).toBeVisible();

  await minha.getByRole("combobox", { name: "Escolher ficha" }).click();
  await page.getByRole("option", { name: "Lyra" }).click();
  await minha.getByRole("button", { name: "Usar nesta mesa" }).click();
  await expect(page.getByText("Ficha escolhida para esta mesa")).toBeVisible();
  expect(calls.find((c) => c.name === "st_link_character").body).toEqual({ p_table: T1, p_character: LYRA });

  await expect(minha).toContainText("Você joga com Lyra");
  await expect(minha.getByRole("link", { name: "Abrir ficha completa" })).toHaveAttribute("href", `/character/${LYRA}`);
  await expect(naMesa.getByRole("listitem")).toHaveCount(2);

  await naMesa.getByRole("listitem").filter({ hasText: "Lyra" }).getByRole("button", { name: "Ver ficha" }).click();
  const painel = page.getByRole("dialog");
  await expect(painel.getByRole("heading", { name: "Lyra" })).toBeVisible();
  await expect(painel).toContainText("15/20"); // vida atual, lida da ficha do Travellers
  await expect(painel.getByRole("link", { name: "Abrir para editar" })).toHaveAttribute("href", `/character/${LYRA}`);
});

test("jogador tira a própria ficha da mesa", async ({ page }) => {
  const { state, options } = mesaComFichas();
  state.mine = LYRA;
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);
  await page.getByRole("tab", { name: "Fichas" }).click();
  await page.getByRole("button", { name: "Tirar minha ficha" }).click();
  await expect(page.getByText("Ficha tirada da mesa")).toBeVisible();
  expect(calls.find((c) => c.name === "st_link_character").body).toEqual({ p_table: T1, p_character: null });
  await expect(page.getByRole("region", { name: "Sua ficha nesta mesa" })).toContainText("ainda não escolheu");
});

test("mestre vê a ficha completa dos jogadores, só para leitura", async ({ page }) => {
  const { options } = mesaComFichas({ role: "master" });
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);
  await page.getByRole("tab", { name: "Fichas" }).click();
  await page.getByRole("region", { name: "Fichas na mesa" }).getByRole("button", { name: "Ver ficha" }).click();
  const painel = page.getByRole("dialog");
  await expect(painel.getByRole("heading", { name: "Bran" })).toBeVisible();
  await expect(painel).toContainText("só leitura");
  await expect(painel).toContainText("30/30");
  await expect(painel.getByRole("link", { name: "Abrir para editar" })).toHaveCount(0); // ficha de outra pessoa
});

test("observador não escolhe ficha", async ({ page }) => {
  const { options } = mesaComFichas({ role: "observer" });
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);
  await page.getByRole("tab", { name: "Fichas" }).click();
  await expect(page.getByRole("region", { name: "Fichas na mesa" })).toContainText("Bran");
  await expect(page.getByRole("region", { name: "Sua ficha nesta mesa" })).toHaveCount(0);
});

test("jogador sem fichas recebe o caminho para criar uma", async ({ page }) => {
  const { options } = mesaComFichas({ myCharacters: [] });
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);
  await page.getByRole("tab", { name: "Fichas" }).click();
  await expect(page.getByRole("link", { name: "Criar uma ficha" })).toHaveAttribute("href", "/character/new");
});

test("link público da ficha continua igual (componente reaproveitado)", async ({ page }) => {
  await mockSupabase(page, {
    rpc: {
      character_by_token: () => [
        { id: LYRA, entity: "Character", data: lyraData, created_by: null, created_date: "2026-11-01T00:00:00Z", updated_date: "2026-11-01T00:00:00Z" },
      ],
    },
  });
  await page.goto("/shared/TOKENPUBLICO123");
  await expect(page.getByRole("heading", { level: 1, name: "Lyra" })).toBeVisible();
  await expect(page.getByText("Humana • Arcanista • Nível 3")).toBeVisible();
  await expect(page.getByText("15/20")).toBeVisible();
  for (const tab of ["Perícias", "Rituais", "Habilidades", "Magias", "Inventário"]) {
    await expect(page.getByRole("tab", { name: tab })).toBeVisible();
  }
  await page.getByRole("tab", { name: "Inventário" }).click();
  await expect(page.getByText("Grimório, 3 poções")).toBeVisible();
  await expect(page.getByText("Apenas visualização")).toBeVisible();
});
