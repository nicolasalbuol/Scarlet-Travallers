// Simula o Supabase no navegador do teste: sessão falsa no localStorage e respostas prontas para
// as chamadas do site. Qualquer outra chamada ao Supabase é bloqueada, para nunca chegar à produção.
export const PROJECT = "https://gyvkmxpyxbjhstzfqnbp.supabase.co";
const STORAGE_KEY = "sb-gyvkmxpyxbjhstzfqnbp-auth-token";

export const ME = { id: "00000000-0000-4000-8000-0000000000a2", email: "mestre@teste.local", name: "Mestre Teste" };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

export async function signIn(page, user = ME) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const session = {
    access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, email: user.email, role: "authenticated", exp })}.teste`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    refresh_token: "teste",
    user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated", user_metadata: { st_name: user.name } },
  };
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(session)]);
}

/**
 * rpc: { nome_da_funcao: (body) => ({ status, json }) | valor }  · records: linhas de `records`.
 * rows: { table_sessions: () => [...], ... } (funções: o teste pode mudar os dados).
 * Devolve `calls`, com cada chamada de RPC feita ({ name, body }).
 */
export async function mockSupabase(page, { user = ME, records = [], rpc = {}, rows = {} } = {}) {
  const calls = [];
  // Tempo real: a conexão fica aberta só dentro do teste, sem chegar ao servidor.
  await page.routeWebSocket(/supabase.co/, () => {});
  await page.route(/fonts\.(googleapis|gstatic)\.com|media\.base44\.com/, (route) => route.abort());
  await page.route(`${PROJECT}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

    if (url.pathname === "/auth/v1/user") {
      return json({ id: user.id, email: user.email, aud: "authenticated", role: "authenticated", user_metadata: { st_name: user.name } });
    }
    if (url.pathname === "/rest/v1/profiles") {
      const row = { full_name: user.name, role: "user" };
      return json((req.headers().accept || "").includes("vnd.pgrst.object") ? row : [row]);
    }
    const wantsObject = (req.headers().accept || "").includes("vnd.pgrst.object");
    // Filtros simples "coluna=eq.valor", como o supabase-js manda.
    const filtered = (list) =>
      list.filter((r) =>
        [...url.searchParams].every(([k, v]) => !v.startsWith("eq.") || String(r[k]) === v.slice(3) || r[k] === undefined)
      );
    const answer = (list) => {
      if (!wantsObject) return json(list);
      return list.length ? json(list[0]) : json({ code: "PGRST116", message: "0 rows" }, 406);
    };
    if (url.pathname === "/rest/v1/records") {
      const entity = (url.searchParams.get("entity") || "").replace(/^eq\./, "");
      const id = (url.searchParams.get("id") || "").replace(/^eq\./, "");
      return answer(records.filter((r) => (!entity || r.entity === entity) && (!id || r.id === id)));
    }
    const t = url.pathname.match(/^\/rest\/v1\/(\w+)$/);
    if (t && rows[t[1]]) return answer(filtered(rows[t[1]]()));
    const m = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
    if (m && rpc[m[1]]) {
      const body = req.postDataJSON() || {};
      calls.push({ name: m[1], body });
      const out = await rpc[m[1]](body);
      return out && out.status ? json(out.json, out.status) : json(out ?? null);
    }
    return route.abort(); // nada vaza para o Supabase de verdade
  });
  return calls;
}

export function campaign({ id, title, masterEmail = ME.email, members = [] }) {
  return {
    id,
    entity: "Campanha",
    data: { title, master_email: masterEmail, master: "Mestre", invite_code: "ABCD1234", members },
    created_by: masterEmail,
    created_date: "2026-11-01T00:00:00Z",
    updated_date: "2026-11-01T00:00:00Z",
  };
}
