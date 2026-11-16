// Loopback-only deterministic Auth/PostgREST boundary for browser UI tests.
// This is not a Supabase integration test or a production application mode.
import { createServer } from "node:http";
import { generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { captureId, catalog, ownerId, projectId, rawText, records } from "./overview-browser-data.mjs";

const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
const kid = randomUUID();
const jwk = { ...keys.publicKey.export({ format: "jwk" }), kid, alg: "ES256", use: "sig" };
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
function cookie(owner) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = encode({ alg: "ES256", typ: "JWT", kid }) + "." +
    encode({ sub: owner, exp, aud: "authenticated", role: "authenticated" });
  const signature = sign("sha256", Buffer.from(token), { key: keys.privateKey, dsaEncoding: "ieee-p1363" });
  return "base64-" + encode({ access_token: token + "." + signature.toString("base64url"), expires_at: exp,
    expires_in: 3600, refresh_token: randomUUID(), token_type: "bearer",
    user: { id: owner, aud: "authenticated", role: "authenticated" } });
}
function subject(request) {
  try {
    const parts = request.headers.authorization.slice(7).split(".");
    if (!verify("sha256", Buffer.from(parts.slice(0, 2).join(".")),
      { key: keys.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(parts[2], "base64url"))) return null;
    return JSON.parse(Buffer.from(parts[1], "base64url")).sub;
  } catch { return null; }
}
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:3191");
  const send = (data, status = 200) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(data)); };
  if (url.pathname === "/health") return send({ ok: true });
  if (url.pathname === "/session") return send({ name: "sb-127-auth-token", value: cookie(url.searchParams.get("other") ? randomUUID() : ownerId) });
  if (url.pathname === "/auth/v1/.well-known/jwks.json") return send({ keys: [jwk] });
  const actor = subject(request);
  if (!actor) return send({ code: "PT401", message: "Unauthenticated fixture" }, 401);
  if (url.pathname === "/rest/v1/captures" && request.method === "GET") {
    const allowed = actor === ownerId && url.searchParams.get("owner_id") === "eq." + actor &&
      url.searchParams.get("project_id") === "eq." + projectId && url.searchParams.get("id") === "eq." + captureId;
    return send(allowed ? { id: captureId, project_id: projectId, raw_text: rawText,
      hint_mode: "auto", type_hint: null, created_at: "2026-11-13T12:00:00Z" } : null);
  }
  let body = "";
  for await (const chunk of request) body += chunk;
  const input = body ? JSON.parse(body) : {};
  if (actor !== ownerId || input.p_project !== projectId) return send({ code: "PT404", message: "Resource not found." }, 404);
  if (url.pathname === "/rest/v1/rpc/topic_catalog") return send(catalog);
  if (url.pathname === "/rest/v1/rpc/project_overview") return send(records.filter(row =>
    !input.p_time || row.createdAt < input.p_time || (row.createdAt === input.p_time && row.id < input.p_id)).slice(0, input.p_limit));
  return send({ code: "unexpectedFixtureRequest", message: "Only Overview reads are supported." }, 500);
});
server.listen(3191, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.close());
