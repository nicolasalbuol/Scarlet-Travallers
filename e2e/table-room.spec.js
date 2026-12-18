import { expect, test } from "@playwright/test";
import { campaign, mockSupabase, signIn } from "./supabase-mock.js";

const CAMPAIGN = "c0000000-0000-4000-8000-000000000051";
const SESSION = "50000000-0000-4000-8000-000000000051";
const CHARACTER = "40000000-0000-4000-8000-000000000051";
const PLAYER = { id: "00000000-0000-4000-8000-000000000051", email: "bia@teste.local", name: "Bia" };

async function enterRoom(page) {
  const recordWrites = [];
  const callRequests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/rest/v1/records" && !["GET", "HEAD", "OPTIONS"].includes(request.method())) {
      recordWrites.push(request.method());
    }
  });
  await page.route("**/api/livekit/token", (route) => {
    const request = route.request();
    callRequests.push({
      method: request.method(), body: request.postDataJSON(),
      authenticated: request.headers().authorization?.startsWith("Bearer "),
    });
    return route.fulfill({ status: 403, json: { error: "Acesso negado à chamada." } });
  });
  await signIn(page, PLAYER);
  const members = [{ user_email: PLAYER.email, user_name: PLAYER.name, character_id: CHARACTER, character_name: "Nara" }];
  await mockSupabase(page, {
    user: PLAYER,
    records: [
      campaign({ id: CAMPAIGN, title: "As montanhas", members }),
      {
        id: CHARACTER, entity: "Character", created_by: PLAYER.email,
        data: {
          name: "Nara", race: "Qareen", char_class: "Ocultista", level: 3,
          pv: { current: 17, total: 24 }, attributes: { FOR: 2 },
        },
      },
    ],
    rows: {
      table_sessions: () => [{ id: SESSION, campaign_id: CAMPAIGN, title: "A torre", status: "active", journal: "Chegamos ao cume." }],
      table_attendance: () => [],
      table_maps: () => [],
      table_messages: () => [],
    },
    rpc: {
      table_list_channels: () => [{ id: "geral", name: "geral", kind: "public", campaign_id: CAMPAIGN }],
    },
  });
  await page.goto(`/table/${CAMPAIGN}/session/${SESSION}`);
  const map = page.getByRole("region", { name: "Mapa da sessão" });
  await expect(map).toBeInViewport();
  return {
    map, recordWrites, callRequests,
    sheet: page.getByRole("complementary", { name: "Ficha e sessão" }),
    chat: page.getByRole("complementary", { name: "Comunicação" }),
    tabs: page.getByRole("navigation", { name: "Painéis da mesa" }),
  };
}

test("a ficha vinculada, o mapa e a conversa ficam lado a lado e é possível rolar dados sem editar a ficha", async ({ page }) => {
  const { sheet, map, chat, tabs, recordWrites } = await enterRoom(page);
  await expect(sheet.getByRole("heading", { name: "Nara" })).toBeInViewport();
  await expect(sheet.getByRole("link", { name: "Abrir ficha completa" })).toHaveAttribute("href", `/character/${CHARACTER}`);
  await expect(sheet.getByText("17 / 24")).toBeVisible();
  await expect(sheet.getByRole("combobox")).toHaveCount(0);
  await expect(chat.getByRole("button", { name: "Entrar na chamada" })).toBeInViewport();
  await expect(chat.getByRole("textbox", { name: "Mensagem para #geral" })).toBeInViewport();
  const [left, center, right] = await Promise.all([sheet.boundingBox(), map.boundingBox(), chat.boundingBox()]);
  expect(left.x + left.width).toBeLessThanOrEqual(center.x);
  expect(center.x + center.width).toBeLessThanOrEqual(right.x);

  await sheet.getByRole("button", { name: "Rolar Força" }).click();
  const roll = page.getByRole("dialog", { name: "Força" });
  await roll.getByRole("button", { name: "ROLAR", exact: true }).click();
  await expect(roll).toContainText("Rolados: 2d20");
  await roll.getByRole("button", { name: "Close" }).click();
  await expect(roll).toBeHidden();
  await tabs.getByRole("button", { name: "Sessão" }).click();
  await expect(sheet.getByText("Chegamos ao cume.")).toBeVisible();
  await expect(map).toBeInViewport();
  await expect(chat).toBeInViewport();
  expect(recordWrites).toEqual([]);
});

test("a recusa da chamada mantém o chat disponível sem pedir acesso aos dispositivos", async ({ page }) => {
  await page.addInitScript(() => {
    window.mediaRequests = [];
    for (const method of ["getUserMedia", "getDisplayMedia"]) {
      navigator.mediaDevices[method] = async () => {
        window.mediaRequests.push(method);
        throw new DOMException("Dispositivo bloqueado no teste", "NotAllowedError");
      };
    }
  });
  const { chat, map, callRequests, recordWrites } = await enterRoom(page);
  const call = chat.getByRole("region", { name: "Chamada da mesa" });
  const join = call.getByRole("button", { name: "Entrar na chamada" });
  expect(callRequests).toHaveLength(0);
  await join.click();
  await expect(call.getByRole("alert")).toHaveText("Acesso negado à chamada.");
  expect(callRequests).toEqual([{ method: "POST", body: { sessionId: SESSION }, authenticated: true }]);
  expect(await page.evaluate(() => window.mediaRequests)).toEqual([]);
  await expect(call.getByRole("group", { name: "Controles da chamada" })).toHaveCount(0);
  await expect(join).toBeEnabled();
  await expect(chat.getByRole("textbox", { name: "Mensagem para #geral" })).toBeEditable();
  await expect(map).toBeVisible();
  expect(recordWrites).toEqual([]);
});

test.describe("Mesa no celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("alterna entre mapa, ficha, conversa e sessão sem perder o rascunho", async ({ page }) => {
    const { sheet, map, chat, tabs, recordWrites } = await enterRoom(page);
    const tab = (name) => tabs.getByRole("button", { name, exact: true });
    await expect(tab("Mapa")).toHaveAttribute("aria-pressed", "true");
    await expect(sheet).toBeHidden();
    await expect(chat).toBeHidden();
    await tab("Ficha").tap();
    await expect(sheet.getByRole("heading", { name: "Nara" })).toBeInViewport();
    await expect(map).toBeHidden();
    await tab("Conversa").tap();
    await expect(sheet).toBeHidden();
    await expect(chat.getByRole("button", { name: "Entrar na chamada" })).toBeInViewport();
    await expect(chat.getByRole("button", { name: "Privado", exact: true })).toBeInViewport();
    const message = chat.getByRole("textbox", { name: "Mensagem para #geral" });
    await message.fill("Olhem a torre!");
    await tab("Sessão").tap();
    await expect(sheet.getByText("Chegamos ao cume.")).toBeInViewport();
    await expect(chat).toBeHidden();
    await tab("Mapa").tap();
    await expect(map).toBeInViewport();
    await tab("Conversa").tap();
    await expect(message).toHaveValue("Olhem a torre!");
    expect(recordWrites).toEqual([]);
  });
});
