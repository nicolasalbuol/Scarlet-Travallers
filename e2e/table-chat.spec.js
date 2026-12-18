import { expect, test } from "@playwright/test";
import { ME, campaign, mockSupabase, signIn } from "./supabase-mock.js";

const C1 = "c0000000-0000-4000-8000-000000000001";
const GERAL = "ca000000-0000-4000-8000-000000000001";
const ANA = "00000000-0000-4000-8000-0000000000b2";
const DM = "ca000000-0000-4000-8000-000000000003";
const S1 = "50000000-0000-4000-8000-000000000001";

/** Eu (ME) sou o mestre da C1. Os RPCs mudam `state`; a tela relê. */
function chat() {
  let n = 0;
  const state = {
    channels: [{ id: GERAL, campaign_id: C1, name: "geral", kind: "public", created_at: "2026-12-01T00:00:00Z" }],
    messages: [
      { id: "m-ana", channel_id: GERAL, author_id: ANA, author_name: "Ana", body: "Cheguei na taverna.", reply_to: null,
        created_at: "2026-12-04T22:00:00Z", edited_at: null, deleted_at: null },
    ],
    reactions: [],
  };
  const options = {
    records: [campaign({ id: C1, title: "A Fenda Escarlate", members: [{ user_email: "ana@teste.local", user_name: "Ana" }] })],
    rows: {
      table_sessions: () => [{ id: S1, campaign_id: C1, title: "Sessão 1", status: "active", created_at: "2026-12-04T00:00:00Z" }],
      table_attendance: () => [],
      table_messages: () => [...state.messages].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      table_reactions: () => state.reactions,
    },
    rpc: {
      table_list_channels: () => state.channels,
      table_campaign_people: () => [
        { user_id: ME.id, display_name: "Mestre Teste", role: "master" },
        { user_id: ANA, display_name: "Ana", role: "player" },
      ],
      table_send_message: (b) => {
        const m = { id: `m${++n}`, channel_id: b.p_channel, author_id: ME.id, author_name: "Mestre Teste", body: b.p_body,
          reply_to: b.p_reply_to, created_at: `2026-12-04T23:0${n}:00Z`, edited_at: null, deleted_at: null };
        state.messages.push(m);
        return m;
      },
      table_edit_message: ({ p_message, p_body }) => {
        const m = state.messages.find((x) => x.id === p_message);
        Object.assign(m, { body: p_body, edited_at: "2026-12-04T23:30:00Z" });
      },
      table_delete_message: ({ p_message }) =>
        void Object.assign(state.messages.find((x) => x.id === p_message), { body: "(mensagem apagada)", deleted_at: "2026-12-04T23:40:00Z" }),
      table_toggle_reaction: ({ p_message, p_emoji }) => {
        const i = state.reactions.findIndex((r) => r.message_id === p_message && r.emoji === p_emoji && r.user_id === ME.id);
        if (i >= 0) state.reactions.splice(i, 1);
        else state.reactions.push({ message_id: p_message, user_id: ME.id, emoji: p_emoji });
      },
      table_create_channel: (b) => {
        const id = "ca000000-0000-4000-8000-000000000002";
        state.channels.push({ id, campaign_id: C1, name: b.p_name, kind: "private", created_at: "2026-12-04T00:00:00Z" });
        return id;
      },
      table_direct_channel: () => {
        if (!state.channels.some((channel) => channel.id === DM)) {
          state.channels.push({ id: DM, campaign_id: C1, name: "Conversa direta", kind: "direct", direct_a: ME.id, direct_b: ANA });
        }
        return DM;
      },
    },
  };
  return { state, options };
}

test("envia mensagem com id de reenvio, responde e reage", async ({ page }) => {
  const { options } = chat();
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/table/${C1}`);
  const canal = page.getByRole("region", { name: "Canal geral" });
  await expect(canal).toContainText("Cheguei na taverna.");

  const caixa = canal.getByRole("textbox", { name: "Mensagem para #geral" });
  await caixa.fill("Bem-vindos à Fenda.");
  await caixa.press("Enter");
  await expect(canal.getByRole("article", { name: "Mensagem de Mestre Teste" })).toContainText("Bem-vindos à Fenda.");
  const envio = calls.find((c) => c.name === "table_send_message").body;
  expect(envio).toMatchObject({ p_channel: GERAL, p_body: "Bem-vindos à Fenda.", p_reply_to: null });
  expect(envio.p_client_id).toMatch(/^[0-9a-f-]{36}$/);

  const daAna = canal.getByRole("article", { name: "Mensagem de Ana" });
  await daAna.getByRole("button", { name: "Responder" }).click();
  await expect(canal).toContainText("Respondendo a Ana: Cheguei na taverna.");
  await caixa.fill("Pegue uma mesa.");
  await caixa.press("Enter");
  await expect(canal.getByRole("article").last()).toContainText("Ana: Cheguei na taverna.");
  expect(calls.filter((c) => c.name === "table_send_message")[1].body.p_reply_to).toBe("m-ana");

  await daAna.getByLabel("Reagir", { exact: true }).click();
  await daAna.getByRole("button", { name: "Reagir com 🎲" }).click();
  await expect(daAna.getByRole("button", { name: "🎲 1" })).toHaveAttribute("aria-pressed", "true");
  expect(calls.find((c) => c.name === "table_toggle_reaction").body).toEqual({ p_message: "m-ana", p_emoji: "🎲" });
});

test("edita a própria mensagem e o mestre apaga a de outra pessoa", async ({ page }) => {
  const { options } = chat();
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/table/${C1}`);
  const canal = page.getByRole("region", { name: "Canal geral" });
  await canal.getByRole("textbox", { name: "Mensagem para #geral" }).fill("Rolem iniciativa");
  await canal.getByRole("button", { name: "Enviar" }).click();

  const minha = canal.getByRole("article", { name: "Mensagem de Mestre Teste" });
  await minha.getByRole("button", { name: "Editar" }).click();
  await minha.getByRole("textbox", { name: "Editar mensagem" }).fill("Rolem iniciativa, por favor");
  await minha.getByRole("button", { name: "Salvar" }).click();
  await expect(minha).toContainText("Rolem iniciativa, por favor");
  await expect(minha).toContainText("editada");
  expect(calls.find((c) => c.name === "table_edit_message").body.p_body).toBe("Rolem iniciativa, por favor");

  const daAna = canal.getByRole("article", { name: "Mensagem de Ana" });
  await expect(daAna.getByRole("button", { name: "Editar" })).toHaveCount(0); // não é minha
  await daAna.getByRole("button", { name: "Apagar" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Apagar" }).click();
  await expect(daAna).toContainText("(mensagem apagada)");
  await expect(daAna.getByRole("button", { name: "Responder" })).toHaveCount(0);
});

test("mestre cria canal privado escolhendo quem participa", async ({ page }) => {
  const { options } = chat();
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/table/${C1}`);
  await page.getByRole("button", { name: "Canal privado" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome do canal").fill("sussurros");
  await expect(dialog.getByRole("button", { name: "Criar canal" })).toBeDisabled(); // ninguém escolhido ainda
  await dialog.getByRole("checkbox").click();
  await expect(dialog).toContainText("Vai receber: você e Ana.");
  await dialog.getByRole("button", { name: "Criar canal" }).click();
  await expect(page.getByRole("navigation", { name: "Canais" }).getByRole("button", { name: /sussurros/ })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("region", { name: "Canal sussurros" })).toBeVisible();
  expect(calls.find((c) => c.name === "table_create_channel").body).toEqual({ p_campaign: C1, p_name: "sussurros", p_members: [ANA] });
});

test("atualiza os participantes e distingue homônimos em conversas e grupos privados", async ({ page }) => {
  const { options } = chat();
  const people = options.rpc.table_campaign_people();
  options.rpc.table_campaign_people = () => people;
  await signIn(page);
  const calls = await mockSupabase(page, options);
  await page.goto(`/table/${C1}`);
  const openPrivate = page.getByRole("button", { name: "Privado", exact: true });
  const dialog = page.getByRole("dialog");
  await openPrivate.click();
  await dialog.getByRole("button", { name: "Mensagem para Ana" }).click();
  await expect(page.getByRole("region", { name: "Conversa com Ana" })).toBeVisible();

  const otherId = "00000000-0000-4000-8000-0000000000c3";
  people.push({ user_id: otherId, display_name: "Ana", role: "player" });
  await openPrivate.click();
  await expect(dialog.getByRole("button", { name: "Mensagem para #0000c3 · Ana" })).toBeVisible();
  await dialog.getByRole("button", { name: "Mensagem para #0000b2 · Ana" }).click();
  await expect(page.getByRole("region", { name: "Conversa com #0000b2 · Ana" })).toBeVisible();
  expect(calls.filter((call) => call.name === "table_direct_channel")).toHaveLength(1);

  await page.getByRole("button", { name: "Canal privado" }).click();
  await dialog.getByLabel("Nome do canal").fill("Pistas");
  await dialog.getByRole("checkbox", { name: "#0000c3 · Ana" }).click();
  await expect(dialog).toContainText("Vai receber: você e #0000c3 · Ana.");
  await dialog.getByRole("button", { name: "Criar canal" }).click();
  await expect(page.getByRole("region", { name: "Canal Pistas" })).toBeVisible();
  expect(calls.find((call) => call.name === "table_create_channel").body.p_members).toEqual([otherId]);
});

test("jogador não vê o botão de criar canal", async ({ page }) => {
  const { options } = chat();
  options.records = [campaign({ id: C1, title: "A Fenda Escarlate", masterEmail: "outro@teste.local", members: [{ user_email: ME.email }] })];
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto(`/table/${C1}`);
  await expect(page.getByRole("region", { name: "Canal geral" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Canal privado" })).toHaveCount(0);
});

test("página da sessão tem o chat da mesa", async ({ page }) => {
  const { options } = chat();
  await signIn(page);
  await mockSupabase(page, options);
  await page.goto(`/table/${C1}/session/${S1}`);
  const canal = page.getByRole("region", { name: "Canal geral" });
  await expect(canal).toContainText("Cheguei na taverna.");
  await expect(canal.getByRole("textbox", { name: "Mensagem para #geral" })).toBeVisible();
});

test("mensagem direta entre dois participantes chega sem recarregar e fica fora do geral", async ({ page, browser }) => {
  const { options } = chat();
  const ana = { id: ANA, email: "ana@teste.local", name: "Ana" };
  const other = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await signIn(page);
    const calls = await mockSupabase(page, options);
    await signIn(other, ana);
    await mockSupabase(other, { ...options, user: ana });
    await page.goto(`/table/${C1}/session/${S1}`);
    await page.getByRole("button", { name: "Privado", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Mensagem para Ana" }).click();
    const direct = page.getByRole("region", { name: "Conversa com Ana" });
    await expect(direct).toBeVisible();
    expect(calls.find((call) => call.name === "table_direct_channel").body).toEqual({ p_campaign: C1, p_recipient: ANA });

    await other.goto(`/table/${C1}`);
    await other.getByRole("button", { name: "Privado", exact: true }).click();
    await other.getByRole("dialog").getByRole("button", { name: "Mensagem para Mestre Teste" }).click();
    const recipient = other.getByRole("region", { name: "Conversa com Mestre Teste" });
    await expect(recipient).toContainText("Nenhuma mensagem ainda.");

    const input = direct.getByRole("textbox", { name: "Mensagem para Ana" });
    await input.fill("A chave está no poço.");
    await input.press("Enter");
    await expect(direct).toContainText("A chave está no poço.");
    expect(calls.find((call) => call.name === "table_send_message").body.p_channel).toBe(DM);
    await expect(recipient).toContainText("A chave está no poço.");
    await expect(recipient.getByRole("button", { name: "Apagar" })).toHaveCount(0);

    await input.fill("Rascunho particular");
    await page.getByRole("button", { name: "Público", exact: true }).click();
    const general = page.getByRole("region", { name: "Canal geral" });
    await expect(general.getByRole("textbox")).toHaveValue("");
    await expect(general).toContainText("Cheguei na taverna.");
    await expect(general).not.toContainText("A chave está no poço.");
    await page.getByRole("button", { name: "Privado", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Mensagem para Ana" }).click();
    await expect(direct).toContainText("A chave está no poço.");
    expect(calls.filter((call) => call.name === "table_direct_channel")).toHaveLength(1);
  } finally {
    await other.close();
  }
});
