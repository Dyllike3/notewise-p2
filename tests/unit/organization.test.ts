// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { Capture, RecordType } from "../../src/types/api";

vi.mock("server-only", () => ({}));
// Exercise the public route boundary, including the pre-implementation 404.
const modules = import.meta.glob<{ POST: (req: Request, ctx: { params: Promise<{captureId: string}> }) => Promise<Response> }>(
  "../../app/api/v1/captures/*/organize/route.ts",
);
const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("../../src/auth/server", () => ({ authenticatedUser: auth }));
const owner = randomUUID();
const proposal = (text: string, type: RecordType) => ({
  type, topic: null, title: text.trim(), body: text, sourceExcerpt: text, reason: "Based on the capture.",
});

async function organize(text: string, output: unknown, hint: Partial<Capture> = {}) {
  const load = Object.values(modules)[0];
  if (!load) return new Response(null, { status: 404 });
  const { createClient } = await import("@supabase/supabase-js");
  const row = { id: randomUUID(), owner_id: owner, project_id: randomUUID(), created_at: new Date().toISOString(),
    raw_text: text, hint_mode: hint.hintMode ?? "auto", type_hint: hint.typeHint ?? null };
  const database = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/captures")) return Response.json([row]);
    if (url.pathname.endsWith("/organizations") || url.pathname.endsWith("/records")) return Response.json([]);
    if (url.pathname.endsWith("/rpc/reserve_ai_call")) return Response.json(true);
    if (url.pathname.endsWith("/rpc/publish_organization")) {
      const payload = JSON.parse(String(init?.body)).p_items;
      return Response.json(payload.map((p: object) => ({ ...p, captureId: row.id, id: randomUUID() })));
    }
    throw new Error("Unexpected datastore operation");
  });
  const client = createClient("http://localhost:54321", "fixture", { accessToken: async () => "fixture", global: { fetch: database } });
  auth.mockResolvedValue({ id: owner, client });
  vi.stubEnv("AI_API_KEY", "fixture");
  vi.stubEnv("AI_BASE_URL", "http://127.0.0.1:9876/v1");
  vi.stubEnv("AI_MODEL", "fixture");
  vi.stubEnv("AI_WRITE_SECRET", "fixture-signing-material");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] })));
  try {
    const req = new Request("http://localhost/api/v1/captures/" + row.id + "/organize", {
      method: "POST", headers: { origin: "http://localhost", host: "localhost" },
    });
    return await (await load()).POST(req, { params: Promise.resolve({ captureId: row.id }) });
  } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
}

it.each([
  ["Maybe use PostgreSQL", "idea"], ["We decided to use PostgreSQL", "decision"],
  ["Lecture notes on indexes", "reference"],
] as const)("returns a grounded %s proposal without forcing a topic", async (raw, type) => {
  const item = proposal(raw, type);
  const result = await organize(raw, { suggestions: [item] }, { hintMode: "prefer", typeHint: "idea" });
  expect(result.status).toBe(200);
  expect((await result.json()).data.suggestions[0]).toMatchObject(item);
});

it("accepts an empty result and preserves one complete locked proposal", async () => {
  expect((await organize("...", { suggestions: [] })).status).toBe(200);
  const raw = "Maybe use SQL.\nTODO: compare options.";
  const hint = { hintMode: "locked", typeHint: "idea" } as const;
  const item = { ...proposal(raw, "idea"), title: "Maybe use SQL" };
  expect((await organize(raw, { suggestions: [item] }, hint)).status).toBe(200);
  for (const suggestions of [[], [{ ...item, type: "task" }], [{ ...item, body: "Maybe use SQL." }]]) {
    expect((await organize(raw, { suggestions }, hint)).status).toBe(502);
  }
});

it("accepts grounded independent items and rejects an entire invalid batch", async () => {
  const raw = "Maybe use SQL.\nTODO: compare options.";
  const mixed = [proposal("Maybe use SQL.", "idea"), proposal("TODO: compare options.", "task")];
  expect((await organize(raw, { suggestions: mixed })).status).toBe(200);
  for (const bad of [{ ...mixed[0], type: "decision" }, { ...mixed[0], type: "question" }, { ...mixed[0], type: "task" },
    { ...mixed[0], body: "Ship an unsupported feature" }, { ...mixed[0], sourceExcerpt: "invented" },
    { ...mixed[0], type: "newType" }, { ...mixed[0], topic: "Cooking" }]) {
    expect((await organize(raw, { suggestions: [mixed[1], bad] })).status).toBe(502);
  }
  expect((await organize(raw, { wrong: [] })).status).toBe(502);
});
