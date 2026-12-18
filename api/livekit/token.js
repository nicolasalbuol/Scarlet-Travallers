import { createClient } from "@supabase/supabase-js";
import { AccessToken, TrackSource } from "livekit-server-sdk";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// A Vercel fornece o JSON pronto. O servidor de desenvolvimento entrega o stream do Node.
async function readSessionId(request) {
  let body = request.body;
  if (body === undefined) {
    body = "";
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 4096) return null;
    }
  }
  if (typeof body === "string" || Buffer.isBuffer(body)) body = JSON.parse(body.toString());
  const id = body?.sessionId;
  return typeof id === "string" && UUID.test(id) ? id.toLowerCase() : null;
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "private, no-store");
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  const send = (status, body) => {
    response.statusCode = status;
    response.end(JSON.stringify(body));
  };
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return send(405, { error: "Use POST para entrar na chamada." });
  }
  const jwt = /^Bearer (\S+)$/i.exec(request.headers.authorization || "")?.[1];
  if (!jwt) return send(401, { error: "Faça login para entrar na chamada." });

  let sessionId;
  try {
    sessionId = await readSessionId(request);
  } catch {
    return send(400, { error: "Dados da sessão inválidos." });
  }
  if (!sessionId) return send(400, { error: "Sessão inválida." });

  const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  if (!VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY || !VITE_LIVEKIT_URL?.startsWith("wss://") ||
      !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    return send(503, { error: "A chamada ainda não foi configurada nesta mesa." });
  }

  try {
    // Cada requisição usa o próprio JWT do jogador, inclusive para executar a RPC com RLS.
    const supabase = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser(jwt);
    if (authError || !user?.id) return send(401, { error: "Sua sessão expirou. Faça login novamente." });

    const { data: access, error } = await supabase.rpc("table_call_access", { p_session: sessionId });
    if (error?.code === "PT429") return send(429, { error: "Muitas tentativas. Aguarde um minuto." });
    if (error && error.code !== "42501") return send(503, { error: "Não foi possível verificar o acesso à chamada." });
    if (error || access?.user_id !== user.id || access.session_id !== sessionId) {
      return send(403, { error: "Você não tem acesso à chamada desta sessão." });
    }

    // A sessão determina a campanha. Nunca aceite o papel nem a campanha informados pelo cliente.
    const { data: meeting, error: lookupError } = await supabase.from("table_sessions")
      .select("campaign_id").eq("id", sessionId).in("status", ["active", "paused"]).maybeSingle();
    if (lookupError) return send(503, { error: "Não foi possível verificar a mesa." });
    if (!meeting?.campaign_id) return send(403, { error: "Esta chamada está indisponível." });
    const { data: role, error: roleError } = await supabase.rpc("table_role", { p_campaign: meeting.campaign_id });
    if (roleError) return send(503, { error: "Não foi possível verificar a participação na mesa." });
    if (role !== "master" && role !== "player") return send(403, { error: "Você não participa desta mesa." });
    const master = role === "master";
    const sources = [TrackSource.MICROPHONE, TrackSource.CAMERA, TrackSource.SCREEN_SHARE];
    if (master) sources.push(TrackSource.SCREEN_SHARE_AUDIO);
    const token = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity: user.id,
      name: access.display_name?.trim().slice(0, 80) || "Participante",
      metadata: master ? "scarlet-master" : "scarlet-player",
      ttl: 120,
    });
    token.addGrant({
      roomJoin: true,
      room: `scarlet-${sessionId}`,
      canSubscribe: true,
      canPublish: true,
      canPublishSources: sources,
      canPublishData: master,
      canUpdateOwnMetadata: false,
    });
    return send(200, { token: await token.toJwt(), url: VITE_LIVEKIT_URL });
  } catch {
    return send(503, { error: "O serviço de chamada está indisponível. Tente novamente." });
  }
}
