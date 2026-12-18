import { expect, test } from "@playwright/test";
import { ME, campaign, mockSupabase, signIn } from "./supabase-mock.js";

const C1 = "c0000000-0000-4000-8000-000000000001";
const C2 = "c0000000-0000-4000-8000-000000000002";
const S1 = "50000000-0000-4000-8000-000000000001";
const S2 = "50000000-0000-4000-8000-000000000002";

const session = (over) => ({
  id: S1, campaign_id: C1, title: "A Fenda se abre", description: "Primeira sessão", scheduled_at: "2026-12-10T23:00:00Z",
  status: "scheduled", journal: "", started_at: null, ended_at: null, created_at: "2026-12-01T00:00:00Z", ...over,
});

/** Mestre (ME) da C1 e jogador da C2. Os RPCs mudam `state`, e a tela relê. */
function mesa({ sessions = [session()], attendance = [] } = {}) {
  const state = { sessions, attendance };
  const options = {
    records: [
      campaign({ id: C1, title: "A Fenda Escarlate", members: [{ user_email: "jogadora@teste.local", user_name: "Ana", character_name: "Lyra" }] }),
      campaign({ id: C2, title: "Ecos de Ômega", masterEmail: "outro@teste.local", members: [{ user_email: ME.email, user_name: "Mestre Teste", character_name: "Kael" }] }),
    ],
    rows: { table_sessions: () => state.sessions, table_attendance: () => state.attendance },
    rpc: {
      table_create_session: (b) => {
        state.sessions.push(session({ id: S2, title: b.p_title, description: b.p_description, scheduled_at: b.p_scheduled_at }));
        return S2;
      },
      table_set_session_status: ({ p_session, p_status }) => {
        const s = state.sessions.find((x) => x.id === p_session);
        s.status = p_status;
        if (p_status === "active") s.started_at ||= "2026-12-10T23:05:00Z";
        if (p_status === "ended") s.ended_at = "2026-12-11T02:00:00Z";
      },
      table_update_session: ({ p_session, p_journal }) => void (state.sessions.find((x) => x.id === p_session).journal = p_journal),
      table_answer_attendance: ({ p_session, p_answer }) => {
        state.attendance = state.attendance.filter((a) => !(a.session_id === p_session && a.user_id === ME.id));
        state.attendance.push({ session_id: p_session, user_id: ME.id, display_name: "Mestre Teste", answer: p_answer });
      },
    },
  };
  return { state, options };
}

test("lobby: sessão em andamento, próximas sessões e as mesas com papel e ficha", async ({ page }) => {
  const { options } = mesa({ sessions: [session({ status: "active" }), session({ id: S2, campaign_id: C2, title: "Ecos 3" })] });
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto("/table");
  await expect(page.locator('aside a[href="/table"]')).toContainText("Mesa");
  await expect(page.getByRole("region", { name: "Sessão em andamento" })).toContainText("A Fenda se abre");
  await expect(page.getByRole("region", { name: "Próximas sessões" })).toContainText("Ecos 3");
  const mesas = page.getByRole("region", { name: "Suas mesas" }).getByRole("listitem");
  await expect(mesas).toHaveCount(2);
  await expect(mesas.filter({ hasText: "A Fenda Escarlate" })).toContainText("Você é o mestre");
  await expect(mesas.filter({ hasText: "Ecos de Ômega" })).toContainText("Sua ficha: Kael");
});

test("banco sem a atualização da Mesa: aviso claro", async ({ page }) => {
  const { options } = mesa();
  options.rows = {};
  options.rpc = {};
  await signIn(page);
  await mockSupabase(page, options);
  // A tabela não existe: o simulador responde como o Supabase responderia.
  await page.route(/\/rest\/v1\/table_sessions/, (r) =>
    r.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "PGRST205", message: "not found" }) }));
  await page.goto("/table");
  await expect(page.getByRole("alert")).toContainText("A Mesa ainda não foi ativada");
});

test("mestre cria sessão com data; jogador confirma presença", async ({ page }) => {
  const { options } = mesa({ sessions: [] });
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/table/${C1}`);
  await expect(page.getByText("Nenhuma sessão agendada.")).toBeVisible();
  await page.getByRole("button", { name: "Nova sessão" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome da sessão").fill("  Sessão Zero ");
  await dialog.getByLabel("Data e horário (opcional)").fill("2026-12-12T20:30");
  await dialog.getByRole("button", { name: "Criar sessão" }).click();
  await expect(page.getByText("Sessão criada")).toBeVisible();
  const body = calls.find((c) => c.name === "table_create_session").body;
  expect(body.p_campaign).toBe(C1);
  expect(body.p_title).toBe("Sessão Zero");
  expect(new Date(body.p_scheduled_at).getHours()).toBe(20); // hora local de quem marcou

  const agendadas = page.getByRole("region", { name: "Agendadas" });
  await expect(agendadas).toContainText("Sessão Zero");
  await agendadas.getByRole("button", { name: "Vou", exact: true }).click();
  await expect(agendadas.getByRole("button", { name: "Vou", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(calls.find((c) => c.name === "table_answer_attendance").body).toEqual({ p_session: S2, p_answer: "yes" });
});

test("mestre inicia, pausa, retoma, escreve o diário e encerra a sessão", async ({ page }) => {
  const { options } = mesa();
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/table/${C1}/session/${S1}`);
  const estado = page.getByRole("region", { name: "Estado da sessão" });
  await expect(estado).toContainText("Agendada");

  await estado.getByRole("button", { name: "Iniciar sessão" }).click();
  await expect(estado).toContainText("Em andamento");
  await estado.getByRole("button", { name: "Pausar" }).click();
  await expect(estado).toContainText("Pausada");
  await estado.getByRole("button", { name: "Retomar" }).click();
  await expect(estado).toContainText("Em andamento");

  await page.getByRole("button", { name: "Sessão", exact: true }).click();
  await page.getByRole("textbox", { name: "Diário da sessão" }).fill("Os viajantes cruzaram a Fenda.");
  await page.getByRole("button", { name: "Salvar diário" }).click();
  await expect(page.getByText("Diário salvo")).toBeVisible();
  expect(calls.find((c) => c.name === "table_update_session").body.p_journal).toBe("Os viajantes cruzaram a Fenda.");

  await estado.getByRole("button", { name: "Encerrar" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Encerrar" }).click();
  await expect(estado).toContainText("Encerrada");
  await expect(estado.getByRole("button", { name: /iniciar|retomar|pausar/i })).toHaveCount(0);
  expect(calls.filter((c) => c.name === "table_set_session_status").map((c) => c.body.p_status)).toEqual(["active", "paused", "active", "ended"]);
});

test("jogador vê a sessão sem controles de mestre e lê o diário", async ({ page }) => {
  const { options } = mesa({ sessions: [session({ id: S2, campaign_id: C2, title: "Ecos 3", status: "active", journal: "Kael encontrou a chave." })] });
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto(`/table/${C2}/session/${S2}`);
  await expect(page.getByRole("heading", { name: "Ecos 3" })).toBeVisible();
  await page.getByRole("button", { name: "Sessão", exact: true }).click();
  await expect(page.getByText("Kael encontrou a chave.")).toBeVisible();
  await expect(page.getByRole("button", { name: /pausar|encerrar|iniciar/i })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Diário da sessão" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Sua presença" })).toBeVisible();
});

test("página da campanha ganhou 'Entrar na Mesa', que leva à sessão aberta", async ({ page }) => {
  const { options } = mesa({ sessions: [session({ status: "paused" })] });
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto(`/campaigns/${C1}`);
  const botao = page.getByRole("link", { name: /Entrar na Mesa/ });
  await expect(botao).toContainText("Sessão em andamento");
  await expect(botao).toHaveAttribute("href", `/table/${C1}/session/${S1}`);
});
