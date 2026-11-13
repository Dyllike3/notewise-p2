// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "../../app/api/v1/projects/[projectId]/captures/route";

vi.mock("server-only", () => ({}));
const { identity } = vi.hoisted(() => ({ identity: vi.fn() }));
vi.mock("../../src/auth/server", () => ({ authenticatedUser: identity }));
const owner = randomUUID(), projectId = randomUUID(), key = randomUUID();
const origin = "http://localhost";
const url = origin + "/api/v1/projects/" + projectId + "/captures";
const context = { params: Promise.resolve({ projectId }) };
const http = vi.fn<typeof fetch>();
const row = { id: randomUUID(), project_id: projectId, raw_text: "  source\r\n", created_at: "2026-11-12T12:00:00.123456+00:00" };

beforeEach(() => {
  http.mockReset();
  const client = createClient(origin, "fixture", { accessToken: async () => "fixture", global: { fetch: http } });
  identity.mockResolvedValue({ id: owner, client });
});

function save(data: unknown, submission: string | null = key) {
  const headers = new Headers({ origin, host: "localhost", "content-type": "application/json" });
  if (submission) headers.set("Idempotency-Key", submission);
  return POST(new Request(url, { method: "POST", headers, body: JSON.stringify(data) }), context);
}

it.each([["auto", null], ["prefer", "reference"], ["locked", "idea"]])("saves exact source and the %s hint before any AI operation", async (mode, type) => {
  http.mockResolvedValueOnce(Response.json([{ id: projectId }]))
    .mockResolvedValueOnce(Response.json({ ...row, hint_mode: mode, type_hint: type }));
  const res = await save({ rawText: row.raw_text, hintMode: mode, typeHint: type });
  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({ data: { id: row.id, projectId, rawText: row.raw_text,
    hintMode: mode, typeHint: type, createdAt: "2026-11-12T12:00:00.123456Z" } });
  expect(http).toHaveBeenCalledTimes(2);
  const [target, init] = http.mock.calls[1];
  expect(new URL(String(target)).pathname).toBe("/rest/v1/rpc/save_capture");
  expect(JSON.parse(String(init?.body))).toEqual({ p_key: key, p_project: projectId, p_raw: row.raw_text, p_mode: mode, p_type: type });
});

it("rejects bad keys, input, fields and hint combinations before writing", async () => {
  http.mockImplementation(async () => Response.json([{ id: projectId }]));
  for (const input of [{ rawText: "  " }, { rawText: "x".repeat(5001) }, { rawText: "x", ownerId: owner },
    { rawText: "x", hintMode: null }, { rawText: "x", hintMode: "locked" }, { rawText: "x", typeHint: "task" }]) {
    expect((await save(input)).status).toBe(400);
  }
  for (const id of [null, "bad"]) expect((await save({ rawText: "x" }, id)).status).toBe(400);
  expect(http.mock.calls.every(([target]) => new URL(String(target)).pathname === "/rest/v1/projects")).toBe(true);
});

it("checks the parent before a history read or idempotent replay", async () => {
  http.mockImplementation(async () => Response.json([]));
  for (const res of [await GET(new Request(url), context), await save({ rawText: row.raw_text })]) {
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("notFound");
  }
  expect(http.mock.calls.every(([target]) => new URL(String(target)).searchParams.get("owner_id") === "eq." + owner)).toBe(true);
});

it("returns the contract conflict when the receipt is already bound to a different body", async () => {
  http.mockResolvedValueOnce(Response.json([{ id: projectId }]))
    .mockResolvedValueOnce(Response.json({ code: "PT409" }, { status: 409 }));
  const res = await save({ rawText: "Changed" });
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("idempotencyConflict");
});
