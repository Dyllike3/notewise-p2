// @vitest-environment node
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "../../app/api/v1/projects/route";
import { DELETE, PATCH } from "../../app/api/v1/projects/[projectId]/route";

vi.mock("server-only", () => ({}));
const { identity } = vi.hoisted(() => ({ identity: vi.fn() }));
vi.mock("../../src/auth/server", () => ({ authenticatedUser: identity }));

const origin = "http://localhost:3100";
const base = origin + "/api/v1/projects";
const owner = randomUUID();
const id = randomUUID();
const row = { id, name: "Notes", description: null,
  created_at: "2026-11-12T12:00:00.123456+00:00", updated_at: "2026-11-12T12:00:00.123456+00:00" };
const context = { params: Promise.resolve({ projectId: id }) };
const http = vi.fn<typeof fetch>();

beforeEach(() => {
  http.mockReset();
  identity.mockReset().mockResolvedValue({ id: owner, client: createClient(origin, "fixture", {
    accessToken: async () => "fixture", global: { fetch: http },
  }) });
});

function mutation(url: string, method: string, data?: unknown) {
  return new Request(url, { method, headers: { host: new URL(url).host, origin, "content-type": "application/json" }, body: JSON.stringify(data) });
}

it("sends only validated project fields and the verified owner to PostgREST", async () => {
  http.mockResolvedValue(Response.json(row));
  const result = await POST(mutation(base, "POST", { name: " Notes " }));
  expect(result.status).toBe(201);
  const [[, init]] = http.mock.calls;
  expect(JSON.parse(String(init?.body))).toEqual({ name: "Notes", owner_id: owner });
  expect((await result.json()).data).toEqual({
    id, name: "Notes", description: null, createdAt: "2026-11-12T12:00:00.123456Z", updatedAt: "2026-11-12T12:00:00.123456Z",
  });
});

it("accepts a browser write to the original loopback host through Next.js", async () => {
  const host = "127.0.0.1:3100";
  const request = new NextRequest("http://" + host + "/api/v1/projects", {
    method: "POST", headers: { host, origin: "http://" + host, "content-type": "application/json" },
    body: JSON.stringify({ name: "Notes" }),
  });
  http.mockResolvedValue(Response.json(row));
  expect((await POST(request)).status).toBe(201);
  expect(http).toHaveBeenCalledOnce();
});

it.each(["http://localhost:3100", "http://127.0.0.1:3101", "https://127.0.0.1:3100"])(
  "rejects Origin %s on a write to 127.0.0.1:3100 even with a matching forwarded host", async origin => {
    const request = new NextRequest("http://127.0.0.1:3100/api/v1/projects", {
      method: "POST", headers: { host: "127.0.0.1:3100", origin, "x-forwarded-host": new URL(origin).host },
    });
    const response = await POST(request);
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("forbiddenOrigin");
    expect(http).not.toHaveBeenCalled();
  },
);

it("keeps microseconds and the tie-breaker across a keyset boundary", async () => {
  http.mockResolvedValueOnce(Response.json([row, { ...row, id: randomUUID() }])).mockResolvedValueOnce(Response.json([]));
  const first = await (await GET(new Request(base + "?limit=1"))).json();
  expect(first.data).toHaveLength(1);
  const second = await GET(new Request(base + "?cursor=" + first.nextCursor));
  expect(await second.json()).toEqual({ data: [], nextCursor: null });
  const query = new URL(String(http.mock.calls[1][0])).searchParams;
  expect(query.get("owner_id")).toBe("eq." + owner);
  expect(query.get("order")).toBe("created_at.desc,id.desc");
  expect(query.get("or")).toContain("created_at.eq.2026-11-12T12:00:00.123456Z,id.lt." + id);
});

it("rejects an impossible calendar date before issuing a database query", async () => {
  const cursor = Buffer.from(JSON.stringify(["projects", owner, "2026-02-31T00:00:00Z", id])).toString("base64url");
  http.mockResolvedValue(Response.json([]));
  const response = await GET(new Request(base + "?cursor=" + cursor));
  expect(response.status).toBe(400);
  expect(http).not.toHaveBeenCalled();
});

it("scopes both mutations to the verified owner and returns identical missing-resource errors", async () => {
  http.mockImplementation(async () => Response.json([]));
  const patch = await PATCH(mutation(base + "/" + id, "PATCH", { description: null }), context);
  const del = await DELETE(mutation(base + "/" + id + "?confirm=true", "DELETE"), context);
  for (const result of [patch, del]) {
    expect(result.status).toBe(404);
    expect(await result.json()).toEqual({ error: { code: "notFound", message: "Resource not found." } });
  }
  for (const [url] of http.mock.calls) {
    const params = new URL(String(url)).searchParams;
    expect(params.get("owner_id")).toBe("eq." + owner);
    expect(params.get("id")).toBe("eq." + id);
  }
});

it("rejects invalid writes before contacting the database", async () => {
  for (const request of [
    mutation(base, "POST", { name: "x", owner_id: owner }),
    mutation(base, "POST", { name: "x", description: "  " }),
    mutation(base, "POST", { name: "📗".repeat(121) }),
    new Request(base, { method: "POST", headers: { host: new URL(base).host, origin, "content-type": "application/json" }, body: "{" }),
  ]) {
    expect((await POST(request)).status).toBe(400);
  }
  const host = new URL(base).host;
  for (const headers of [{ host }, { origin }, { host, origin: "null" }, { host, origin: "https://foreign.example" }] as HeadersInit[]) {
    expect((await POST(new Request(base, { method: "POST", headers }))).status).toBe(403);
  }
  expect((await DELETE(mutation(base + "/" + id + "?confirm=true", "DELETE", {}), context)).status).toBe(400);
  expect(http).not.toHaveBeenCalled();
});

it("keeps database error details private", async () => {
  http.mockResolvedValue(Response.json({ message: "private detail" }, { status: 400 }));
  const response = await GET(new Request(base));
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: { code: "internalError", message: "Unable to complete the project request." } });
});
