import { expect, test } from "@playwright/test";
import { ME, campaign, mockSupabase, signIn } from "./supabase-mock.js";

const CAMPAIGN = "c0000000-0000-4000-8000-000000000041";
const SESSION = "50000000-0000-4000-8000-000000000041";
const CHARACTER = "40000000-0000-4000-8000-000000000041";
const ANA = { id: "00000000-0000-4000-8000-000000000041", email: "ana@teste.local", name: "Ana" };

async function openMap(page, user, pieces = []) {
  const recordWrites = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path === "/rest/v1/records" && !["GET", "HEAD", "OPTIONS"].includes(request.method())) {
      recordWrites.push(request.method());
    }
  });
  const session = { id: SESSION, campaign_id: CAMPAIGN, title: "A travessia", status: "active" };
  const members = [{ user_email: ANA.email, user_name: ANA.name, character_id: CHARACTER, character_name: "Lyra" }];
  const map = {
    session_id: SESSION, image_url: "", revision: pieces.length,
    tokens: Object.fromEntries(pieces.map((piece) => [piece.id, piece])),
  };
  await signIn(page, user);
  const calls = await mockSupabase(page, {
    user,
    records: [
      campaign({ id: CAMPAIGN, title: "A Fenda", members }),
      { id: CHARACTER, entity: "Character", created_by: ANA.email, data: { name: "Lyra", level: 2 } },
    ],
    rows: {
      table_sessions: () => [session],
      table_attendance: () => [],
      table_maps: () => map.revision ? [map] : [],
      table_messages: () => [],
    },
    rpc: {
      table_list_channels: () => [{ id: "geral", name: "geral", kind: "public", campaign_id: CAMPAIGN }],
      table_set_session_status: ({ p_status }) => { session.status = p_status; },
      table_map_action: ({ p_action, p_token, p_character, p_label, p_x, p_y }) => {
        map.revision++;
        if (p_action === "remove") {
          delete map.tokens[p_token];
        } else {
          const piece = map.tokens[p_token] || {
            id: p_token, character_id: p_character, label: p_character === CHARACTER ? "Lyra" : p_label,
          };
          map.tokens[p_token] = { ...piece, x: p_x, y: p_y, version: map.revision };
        }
        return map;
      },
    },
  });
  await page.goto(`/table/${CAMPAIGN}/session/${SESSION}`);
  const board = page.getByRole("region", { name: "Mapa da sessão" });
  await expect(board).toBeVisible();
  return { board, recordWrites, actions: () => calls.filter((call) => call.name === "table_map_action").map((call) => call.body) };
}

test("mestre adiciona a ficha ao mapa, arrasta a peça, remove um marcador e encerra a sessão", async ({ page }) => {
  const { board, actions, recordWrites } = await openMap(page, ME);
  const add = board.getByRole("button", { name: "Adicionar peça" });
  const dialog = page.getByRole("dialog");
  await add.click();
  await dialog.getByRole("combobox", { name: "Peça" }).selectOption(CHARACTER);
  await dialog.getByRole("button", { name: "Adicionar ao mapa" }).click();
  const lyra = board.getByRole("button", { name: "Peça Lyra" });
  await expect(lyra).toBeVisible();
  const created = actions()[0];
  expect(created).toMatchObject({ p_action: "add", p_session: SESSION, p_character: CHARACTER });

  const box = await lyra.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 2.5, box.y + box.height * 1.5, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => actions()[1]).toMatchObject({
    p_action: "move", p_token: created.p_token, p_x: created.p_x + 2, p_y: created.p_y + 1, p_version: 1,
  });
  await expect.poll(async () => (await lyra.boundingBox()).x).toBeCloseTo(box.x + box.width * 2, 0);

  await add.click();
  await expect(dialog.getByRole("option", { name: /Lyra/ })).toHaveCount(0);
  await dialog.getByLabel("Nome do marcador").fill("Portal");
  await dialog.getByRole("button", { name: "Adicionar ao mapa" }).click();
  const marker = board.getByRole("button", { name: "Peça Portal" });
  await marker.click();
  await board.getByRole("button", { name: "Remover peça" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remover", exact: true }).click();
  await expect(marker).toHaveCount(0);
  expect(actions()[3]).toMatchObject({ p_action: "remove", p_token: actions()[2].p_token, p_version: 3 });

  await page.getByRole("region", { name: "Estado da sessão" }).getByRole("button", { name: "Encerrar" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Encerrar", exact: true }).click();
  await expect(add).toHaveCount(0);
  await lyra.press("ArrowRight");
  await expect(board.getByRole("button", { name: "Remover peça" })).toHaveCount(0);
  expect(actions()).toHaveLength(4);
  expect(recordWrites).toEqual([]);
});

test("jogadora move só a peça da própria ficha e reencontra a posição ao voltar", async ({ page }) => {
  const own = { id: "10000000-0000-4000-8000-000000000041", character_id: CHARACTER, label: "Lyra", x: 7, y: 8, version: 1 };
  const other = { id: "10000000-0000-4000-8000-000000000042", character_id: "40000000-0000-4000-8000-000000000042", label: "Kael", x: 9, y: 8, version: 2 };
  const { board, actions, recordWrites } = await openMap(page, ANA, [own, other]);
  const lyra = board.getByRole("button", { name: "Peça Lyra" });
  await expect(lyra).toBeVisible();
  await expect(board.getByRole("button", { name: /Alterar mapa|Adicionar peça/ })).toHaveCount(0);
  const kael = board.getByRole("button", { name: "Peça Kael" });
  await kael.click();
  await kael.press("ArrowRight");
  await expect(board.getByRole("button", { name: "Remover peça" })).toHaveCount(0);
  await lyra.press("ArrowDown");
  await expect.poll(actions).toEqual([
    { p_session: SESSION, p_action: "move", p_token: own.id, p_x: 7, p_y: 9, p_version: 1 },
  ]);
  await page.reload();
  await expect(lyra).toBeVisible();
  await lyra.press("ArrowLeft");
  await expect.poll(() => actions()[1]).toMatchObject({ p_action: "move", p_token: own.id, p_x: 6, p_y: 9, p_version: 3 });
  expect(recordWrites).toEqual([]);
});
