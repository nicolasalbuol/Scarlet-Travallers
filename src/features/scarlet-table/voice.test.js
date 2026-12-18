import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TokenVerifier } from "livekit-server-sdk";
import handler from "../../../api/livekit/token";

const userId = "00000000-0000-4000-8000-000000000001";
const sessionId = "00000000-0000-4000-8000-000000000002";
const access = { user_id: userId, session_id: sessionId, display_name: "Viajante" };
const apiKey = "test-key";
const apiSecret = "local-test-only-secret-0000000000000000";
const voiceUrl = "wss://example.invalid";
const authorization = "Bearer test-session";

async function request(overrides = {}) {
  const req = Object.assign(Readable.from([JSON.stringify({ sessionId })]), {
    method: "POST",
    headers: { authorization },
    ...overrides,
  });
  const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, end(json) { this.body = JSON.parse(json); } };
  await handler(req, res);
  return res;
}

// O SDK do Supabase faz as duas requisições reais contra este transporte em memória.
function mockLogin() {
  fetch.mockResolvedValueOnce(Response.json({ id: userId }));
}

function mockAccess(role) {
  mockLogin();
  fetch.mockResolvedValueOnce(Response.json(access));
  fetch.mockResolvedValueOnce(Response.json([{ campaign_id: "campanha-da-sessao" }]));
  fetch.mockResolvedValueOnce(Response.json(role));
}

describe("acesso à chamada da mesa", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://test.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "public-test-key");
    vi.stubEnv("VITE_LIVEKIT_URL", voiceUrl);
    vi.stubEnv("LIVEKIT_API_KEY", apiKey);
    vi.stubEnv("LIVEKIT_API_SECRET", apiSecret);
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each([
    [{ method: "GET" }, 405],
    [{ headers: {} }, 401],
    [{ body: "{" }, 400],
    [{ body: { sessionId: "outra-sala" } }, 400],
  ])("recusa requisição inválida %j antes de consultar o banco", async (options, status) => {
    expect((await request(options)).statusCode).toBe(status);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("avisa se a chamada não foi configurada", async () => {
    vi.stubEnv("LIVEKIT_API_SECRET", "");
    expect((await request()).statusCode).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("nega login expirado antes de pedir autorização para a mesa", async () => {
    fetch.mockResolvedValueOnce(Response.json({ message: "invalid" }, { status: 401 }));
    expect((await request()).statusCode).toBe(401);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    [403, { code: "42501" }, 403],
    [429, { code: "PT429" }, 429],
    [404, { code: "PGRST202" }, 503],
    [200, { ...access, user_id: sessionId }, 403],
    [200, { ...access, session_id: userId }, 403],
  ])("nega acesso sem autorização válida da RPC %i %j", async (status, body, expected) => {
    mockLogin();
    fetch.mockResolvedValueOnce(Response.json(body, { status }));
    const response = await request();
    expect(response.statusCode).toBe(expected);
    expect(response.body).not.toHaveProperty("token");
  });

  it("assina uma sala por sessão sem aceitar a identidade, a sala ou as permissões do navegador", async () => {
    mockAccess("player");
    const response = await request({ body: { sessionId, name: "Outro", identity: "outro", room: "outra", roomAdmin: true, role: "master", campaignId: "outra" } });
    expect(response.statusCode).toBe(200);
    expect(response.headers["Cache-Control"]).toContain("no-store");
    expect(response.body.url).toBe(voiceUrl);
    expect(Object.keys(response.body).sort()).toEqual(["token", "url"]);
    const [login, rpc] = fetch.mock.calls;
    expect(String(login[0])).toContain("/auth/v1/user");
    expect(String(rpc[0])).toContain("/rest/v1/rpc/table_call_access");
    for (const call of [login, rpc]) expect(new Headers(call[1].headers).get("Authorization")).toBe(authorization);
    expect(JSON.parse(rpc[1].body)).toEqual({ p_session: sessionId });
    expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({ p_campaign: "campanha-da-sessao" });

    const claims = await new TokenVerifier(apiKey, apiSecret).verify(response.body.token);
    expect(claims.sub).toBe(userId);
    expect(claims.name).toBe(access.display_name);
    expect(claims.metadata).toBe("scarlet-player");
    expect(claims.exp - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(120);
    expect(claims.video).toEqual({
      roomJoin: true,
      room: `scarlet-${sessionId}`,
      canSubscribe: true,
      canPublish: true,
      canPublishSources: ["microphone", "camera", "screen_share"],
      canPublishData: false,
      canUpdateOwnMetadata: false,
    });
  });

  it("reserva a trilha de áudio e os comandos de música ao mestre da campanha", async () => {
    mockAccess("master");
    const response = await request();
    const claims = await new TokenVerifier(apiKey, apiSecret).verify(response.body.token);
    expect(claims.metadata).toBe("scarlet-master");
    expect(claims.video.canPublishSources).toContain("screen_share_audio");
    expect(claims.video.canPublishData).toBe(true);
    expect(claims.video.canUpdateOwnMetadata).toBe(false);
  });

  it("não emite acesso se a participação for removida durante a entrada", async () => {
    mockAccess(null);
    expect((await request()).statusCode).toBe(403);
  });
});
