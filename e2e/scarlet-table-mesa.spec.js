import { expect, test } from "@playwright/test";
import { ME, campaign, mockSupabase, signIn } from "./supabase-mock.js";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const C1 = "c0000000-0000-4000-8000-000000000001";
const T1 = "t0000000-0000-4000-8000-000000000001";
const JOGADOR = "00000000-0000-4000-8000-0000000000b3";

/** Mesa de teste em memória: os RPCs mudam estes dados e a tela relê. */
function mesaFake({ role = "master", canOwn = true, owner = ME.id } = {}) {
  const state = {
    table: {
      id: T1, campaign_id: C1, name: "Mesa de Sexta", description: "Toda sexta, 20h", cover_image: "",
      rpg_system: "Scarlet Travellers", settings: {}, session_state: "idle", owner_id: owner, archived_at: null,
      created_at: "2026-11-29T00:00:00Z", updated_at: "2026-11-29T00:00:00Z",
    },
    members: [
      { table_id: T1, user_id: ME.id, role, display_name: "Mestre Teste", joined_at: "2026-11-29T00:00:00Z" },
      { table_id: T1, user_id: JOGADOR, role: "player", display_name: "Beto", joined_at: "2026-11-29T01:00:00Z" },
    ],
    invites: [],
    events: [
      { table_id: T1, id: 2, at: "2026-11-29T01:00:00Z", actor_name: "Beto", kind: "member_joined", detail: { name: "Beto", role: "player" } },
      { table_id: T1, id: 1, at: "2026-11-29T00:00:00Z", actor_name: "Mestre Teste", kind: "table_created", detail: { name: "Mesa de Sexta" } },
    ],
  };
  const options = {
    records: [campaign({ id: C1, title: "A Fenda Escarlate" })],
    rows: {
      st_tables: () => (state.table ? [state.table] : []),
      st_table_members: () => state.members,
      st_invitations: () => state.invites,
      st_table_events: () => state.events,
    },
    rpc: {
      st_role: () => (state.table ? role : null),
      st_can_own: () => canOwn,
      st_list_my_tables: () => [],
      st_set_session_state: ({ p_state }) => void (state.table.session_state = p_state),
      st_set_member_role: ({ p_user, p_role }) => void (state.members.find((m) => m.user_id === p_user).role = p_role),
      st_remove_member: ({ p_user }) => void (state.members = state.members.filter((m) => m.user_id !== p_user)),
      st_create_invitation: ({ p_role }) => {
        state.invites.unshift({
          table_id: T1, id: "i1", code: "QWER2345", role: p_role, expires_at: "2099-01-01T00:00:00Z",
          max_uses: 20, uses: 0, revoked_at: null, created_at: "2026-11-30T00:00:00Z",
        });
        return "QWER2345";
      },
      st_revoke_invitation: () => void (state.invites[0].revoked_at = "2026-11-30T00:00:00Z"),
      st_update_table: ({ p_name }) => void (state.table.name = p_name),
      st_delete_table: () => void (state.table = null),
      st_leave_table: () => null,
      st_accept_invitation: () => T1,
    },
  };
  return { state, options };
}

test("mestre dono: vê a mesa, inicia e encerra a sessão", async ({ page }) => {
  const { options } = mesaFake();
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);

  await expect(page.getByRole("heading", { name: "Mesa de Sexta" })).toBeVisible();
  await expect(page.getByText("A Fenda Escarlate · Scarlet Travellers · Você é mestre")).toBeVisible();
  const header = page.locator("main header");
  await expect(header.getByText("Sem sessão")).toBeVisible();
  for (const tab of ["Participantes", "Convites", "Configurações", "Histórico"]) {
    await expect(page.getByRole("tab", { name: tab })).toBeVisible();
  }

  await page.getByRole("button", { name: "Iniciar sessão" }).click();
  await expect(header.getByText("Sessão em andamento")).toBeVisible();
  await page.getByRole("button", { name: "Encerrar sessão" }).click();
  await expect(header.getByText("Sessão encerrada")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reabrir sessão" })).toBeVisible();
  expect(calls.filter((c) => c.name === "st_set_session_state").map((c) => c.body.p_state)).toEqual(["live", "ended"]);
});

test("mestre muda o papel e tira um participante (com confirmação)", async ({ page }) => {
  const { options } = mesaFake();
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);

  const lista = page.getByRole("list", { name: "Participantes" });
  await expect(lista.getByRole("listitem")).toHaveCount(2);
  await expect(lista.getByRole("listitem").first()).toContainText("Dono");
  // Ninguém mexe no próprio papel nem no do dono.
  await expect(page.getByRole("combobox", { name: "Papel de Mestre Teste" })).toHaveCount(0);

  await page.getByRole("combobox", { name: "Papel de Beto" }).click();
  await page.getByRole("option", { name: "Observador" }).click();
  await expect(page.getByText("Papel alterado")).toBeVisible();
  expect(calls.find((c) => c.name === "st_set_member_role").body).toEqual({ p_table: T1, p_user: JOGADOR, p_role: "observer" });

  await page.getByRole("button", { name: "Tirar Beto da mesa" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Tirar da mesa?");
  await page.getByRole("alertdialog").getByRole("button", { name: "Tirar da mesa" }).click();
  await expect(lista.getByRole("listitem")).toHaveCount(1);
  expect(calls.find((c) => c.name === "st_remove_member").body).toEqual({ p_table: T1, p_user: JOGADOR });
});

test("convites: criar copia o link; cancelar tira dos ativos", async ({ page }) => {
  const { options } = mesaFake();
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);
  await page.getByRole("tab", { name: "Convites" }).click();
  await expect(page.getByText("Nenhum convite ativo.")).toBeVisible();

  await page.getByLabel("Convidar como").click();
  await page.getByRole("option", { name: "Observador" }).click();
  await page.getByLabel("Vale por").click();
  await page.getByRole("option", { name: "1 dia" }).click();
  await page.getByRole("button", { name: "Criar convite" }).click();

  await expect(page.getByText("Link do convite copiado")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/mesas\?convite=QWER2345$/);
  expect(calls.find((c) => c.name === "st_create_invitation").body).toEqual({ p_table: T1, p_role: "observer", p_hours: 24 });
  const ativos = page.getByRole("region", { name: "Convites ativos" });
  await expect(ativos).toContainText("QWER2345");

  await page.getByRole("button", { name: "Cancelar o convite QWER2345" }).click();
  await expect(page.getByText("Nenhum convite ativo.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Convites antigos" })).toContainText("Cancelado");
});

test("configurações: salvar e excluir de vez (com confirmação)", async ({ page }) => {
  const { options } = mesaFake();
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);
  await page.getByRole("tab", { name: "Configurações" }).click();

  await page.getByLabel("Nome da mesa").fill("Mesa de Sábado");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("heading", { name: "Mesa de Sábado" })).toBeVisible();
  expect(calls.find((c) => c.name === "st_update_table").body).toMatchObject({ p_table: T1, p_name: "Mesa de Sábado" });

  await page.getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Isso não tem volta");
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir de vez" }).click();
  await expect(page).toHaveURL(/\/mesas$/);
  expect(calls.some((c) => c.name === "st_delete_table")).toBe(true);
});

test("co-mestre (não dono) não vê duplicar, excluir nem transferir", async ({ page }) => {
  const { options } = mesaFake({ canOwn: false, owner: JOGADOR });
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);
  await expect(page.getByRole("button", { name: /transferir a mesa/i })).toHaveCount(0);
  await page.getByRole("tab", { name: "Configurações" }).click();
  await expect(page.getByRole("button", { name: "Arquivar mesa" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Duplicar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Excluir" })).toHaveCount(0);
});

test("histórico mostra o que aconteceu, em frases", async ({ page }) => {
  const { options } = mesaFake();
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);
  await page.getByRole("tab", { name: "Histórico" }).click();
  const historico = page.getByRole("list", { name: "Histórico da mesa" });
  await expect(historico.getByRole("listitem").nth(0)).toContainText("Beto entrou como jogador");
  await expect(historico.getByRole("listitem").nth(1)).toContainText('Mestre Teste criou a mesa "Mesa de Sexta"');
});

test("jogador: só vê participantes, sem controles de mestre, e pode sair", async ({ page }) => {
  const { options } = mesaFake({ role: "player", canOwn: false, owner: JOGADOR });
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);

  await expect(page.getByText("Você é jogador")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(2); // Participantes e Fichas
  await expect(page.getByRole("button", { name: /iniciar sessão/i })).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);

  await page.getByRole("button", { name: "Sair da mesa" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/mesas$/);
  expect(calls.some((c) => c.name === "st_leave_table")).toBe(true);
});

test("mesa inexistente ou sem acesso", async ({ page }) => {
  const { state, options } = mesaFake();
  state.table = null;
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto(`/mesas/${T1}`);
  await expect(page.getByRole("alert")).toContainText("Mesa não encontrada");
});

test("link de convite preenche o código e, ao entrar, abre a mesa", async ({ page }) => {
  const { options } = mesaFake();
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto("/mesas?convite=qwer-2345");
  await expect(page.getByLabel(/convite para uma mesa/i)).toHaveValue("QWER2345");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(new RegExp(`/mesas/${T1}$`));
  await expect(page.getByRole("heading", { name: "Mesa de Sexta" })).toBeVisible();
  expect(calls.find((c) => c.name === "st_accept_invitation").body).toEqual({ p_code: "QWER2345" });
});
