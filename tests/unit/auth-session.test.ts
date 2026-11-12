// @vitest-environment node
import { randomUUID, generateKeyPairSync, sign } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ProjectsPage from "../../app/projects/page";
import WorkspacePage from "../../app/projects/[projectId]/page";
import { proxy } from "../../proxy";
import { authenticatedUser, requirePageUser } from "../../src/auth/server";

vi.mock("server-only", () => ({}));
const { requestCookies } = vi.hoisted(() => ({ requestCookies: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: requestCookies }));

const endpoint = "http://127.0.0.1:54321";
const name = "sb-127-auth-token";
const owner = randomUUID();
const kid = randomUUID();
const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...keys.publicKey.export({ format: "jwk" }), kid, alg: "ES256", use: "sig" };
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function session() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const payload = encode({ sub: owner, exp, aud: "authenticated", role: "authenticated" });
  const parts = encode({ alg: "ES256", typ: "JWT", kid }) + "." + payload;
  const signature = sign("sha256", Buffer.from(parts), { key: keys.privateKey, dsaEncoding: "ieee-p1363" });
  return {
    access_token: parts + "." + signature.toString("base64url"), expires_at: exp,
    expires_in: 3600, refresh_token: randomUUID(), token_type: "bearer",
    user: { id: owner, aud: "authenticated", role: "authenticated" },
  };
}

function cookie(value: ReturnType<typeof session>) {
  return { name, value: "base64-" + encode(value) };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", endpoint);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "fixture-public-key");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("authorizes a verified subject independently of the proxy and ignores the editable cookie user", async () => {
  const value = session();
  value.user.id = randomUUID();
  requestCookies.mockResolvedValue({ getAll: () => [cookie(value)] });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ keys: [jwk] })));
  expect((await authenticatedUser())?.id).toBe(owner);
  expect(await requirePageUser()).toBe(owner);
});

it("rejects a forged signature at the page guard even when proxy is absent", async () => {
  const value = session();
  value.access_token = value.access_token.replace(/[^.]+$/, Buffer.alloc(64).toString("base64url"));
  requestCookies.mockResolvedValue({ getAll: () => [cookie(value)] });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ keys: [jwk] })));
  expect(await authenticatedUser()).toBeNull();
  await expect(ProjectsPage()).rejects.toThrow(/NEXT_REDIRECT/);
  await expect(WorkspacePage({ params: Promise.resolve({ projectId: randomUUID() }) })).rejects.toThrow(/NEXT_REDIRECT/);
});

it("forwards a refreshed session to both the page and the browser with private cache controls", async () => {
  const old = session();
  old.expires_at = 1;
  const refreshed = session();
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.pathname.endsWith("/token") && url.searchParams.get("grant_type") === "refresh_token") {
      return Response.json(refreshed);
    }
    if (url.pathname.endsWith("/.well-known/jwks.json")) return Response.json({ keys: [jwk] });
    throw new Error("Unexpected Auth request");
  });
  vi.stubGlobal("fetch", fetch);
  const req = new NextRequest("http://localhost/projects", { headers: { cookie: name + "=" + cookie(old).value } });
  const res = await proxy(req);
  expect(res.headers.get("location")).toBeNull();
  expect(fetch.mock.calls.some(([url]) => String(url).includes("grant_type=refresh_token"))).toBe(true);
  const updated = res.cookies.get(name);
  expect(updated?.httpOnly).toBe(true);
  expect(updated?.sameSite).toBe("lax");
  expect(res.headers.get("cache-control")).toMatch(/private, no-store/);
  expect(res.headers.get("x-middleware-request-cookie")).toContain(updated!.value);
  const stored = JSON.parse(Buffer.from(updated!.value.slice("base64-".length), "base64url").toString());
  expect(stored.refresh_token === refreshed.refresh_token).toBe(true);
});

it("fails closed when the project configuration is missing", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
  requestCookies.mockResolvedValue({ getAll: () => [cookie(session())] });
  expect(await authenticatedUser()).toBeNull();
});
