// @vitest-environment node
import { randomUUID } from "node:crypto";
import { POST } from "../../app/api/v1/captures/[captureId]/organize/route";
import { expect, it, vi } from "vitest";
import type { Capture, RecordType } from "../../src/types/api";

vi.mock("server-only", () => ({}));
const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("../../src/auth/server", () => ({ authenticatedUser: auth }));
const owner = randomUUID();
const proposal = (text: string, type: RecordType) => ({
  type, topic: null, title: text.trim(), body: text, sourceExcerpt: text, reason: "Based on the capture.",
});

async function organize(text: string, output: unknown, hint: Partial<Capture> = {}, concurrent = false) {
  const { createClient } = await import("@supabase/supabase-js");
  const row = { id: randomUUID(), owner_id: owner, project_id: randomUUID(), created_at: new Date().toISOString(),
    raw_text: text, hint_mode: hint.hintMode ?? "auto", type_hint: hint.typeHint ?? null };
  let published = false;
  const database = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/captures")) return Response.json([row]);
    if (url.pathname.endsWith("/organizations")) return Response.json(published ? [{capture_id:row.id}] : []);
    if (url.pathname.endsWith("/capture_suggestions")) {
      expect(url.searchParams.get("owner_id")).toBe("eq." + owner);
      expect(url.searchParams.get("capture_id")).toBe("eq." + row.id);
      return Response.json([{...proposal(text,"idea"),id:"winning-proposal",captureId:row.id}]);
    }
    if (url.pathname.endsWith("/records")) return Response.json([]);
    if (url.pathname.endsWith("/project_topics")) {
      expect(url.searchParams.get("owner_id")).toBe("eq." + owner);
      expect(url.searchParams.get("project_id")).toBe("eq." + row.project_id);
      return Response.json([{ name: "Architecture" }]);
    }
    if (url.pathname.endsWith("/rpc/reserve_ai_call")) return Response.json(true);
    if (url.pathname.endsWith("/rpc/publish_organization")) {
      if(concurrent) {published=true;return Response.json({code:"23505",message:"duplicate key"},{status:409});}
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
  vi.stubGlobal("fetch", vi.fn(async (_input, init) => {
    const prompt = JSON.parse(JSON.parse(init.body).messages[1].content);
    expect(prompt.approvedTopics).toEqual(["Architecture"]);
    if (output instanceof Error) throw output;
    if (output instanceof Response) return output;
    return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] });
  }));
  try {
    const req = new Request("http://localhost/api/v1/captures/" + row.id + "/organize", {
      method: "POST", headers: { origin: "http://localhost", host: "localhost" },
    });
    return await POST(req, { params: Promise.resolve({ captureId: row.id }) });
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

it("rejects decision evidence clipped out of a negated statement", async () => {
  const result = await organize("We never decided to use PostgreSQL.", {
    suggestions: [proposal("decided to use PostgreSQL.", "decision")],
  });
  expect(result.status).toBe(502);
});

it("does not turn a nearby action into evidence for an ideas-only body", async () => {
  const raw = "Maybe use SQL. TODO: compare storage.";
  const result = await organize(raw, { suggestions: [{ ...proposal("Maybe use SQL.", "task"), sourceExcerpt: raw }] });
  expect(result.status).toBe(502);
});

it("maps malformed replies, timeout, provider outage and rate limits to recoverable errors", async () => {
  for (const [reply, status, code] of [
    [new Response("not JSON"), 502, "invalidAiOutput"],
    [Response.json({ choices: [{ message: { content: "[" } }] }), 502, "invalidAiOutput"],
    [new DOMException("Timed out", "TimeoutError"), 503, "aiUnavailable"],
    [new Response(null, { status: 500 }), 503, "aiUnavailable"],
    [new Response(null, { status: 429 }), 429, "rateLimited"],
  ] as const) {
    const res = await organize("Original source", reply);
    expect(res.status).toBe(status);
    expect((await res.json()).error.code).toBe(code);
    if (status === 429) expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  }
});
it("returns the winning saved proposal when a concurrent first publication hits a uniqueness constraint",async()=>{
  const response=await organize("Maybe use SQL.",{suggestions:[proposal("Maybe use SQL.","idea")]},{},true);
  expect(response.status).toBe(200);
  expect((await response.json()).data.suggestions[0].id).toBe("winning-proposal");
});
