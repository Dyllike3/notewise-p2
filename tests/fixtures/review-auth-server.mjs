// Loopback-only Auth fixture; browser tests intercept API responses explicitly.
// This is not a Supabase integration test or a production application mode.
import { createServer } from "node:http";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
const ownerId = "11111111-1111-4111-8111-111111111111";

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
const server = createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:3193");
  const send = data => { response.writeHead(200, { "Content-Type": "application/json" }); response.end(JSON.stringify(data)); };
  if (url.pathname === "/health") return send({ ok: true });
  if (url.pathname === "/session") return send({ name: "sb-127-auth-token", value: cookie(ownerId) });
  if (url.pathname === "/auth/v1/.well-known/jwks.json") return send({ keys: [jwk] });
  response.writeHead(404); response.end();
});
server.listen(3193, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.close());
