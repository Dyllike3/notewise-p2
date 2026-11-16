import { afterEach, expect, it, vi } from "vitest";
import { request } from "../../src/api/project-workspace-client";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each([409, 429])("preserves HTTP %i and retry delay alongside the compatible error envelope", async status => {
  const envelope = { error: { code: status === 409 ? "operationInProgress" : "rateLimited", message: "Please wait." } };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(envelope, { status, headers: { "Retry-After": "2" } })));
  await expect(request("/api/fixture")).rejects.toMatchObject({ ...envelope, status, retryAfterMs: 2000 });
});

it("supports an HTTP-date Retry-After value without inventing a negative delay", async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-15T20:00:00Z"));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: { code: "rateLimited", message: "Wait." } },
    { status: 429, headers: { "Retry-After": "Sun, 15 Nov 2026 20:00:05 GMT" } })));
  await expect(request("/api/fixture")).rejects.toMatchObject({ retryAfterMs: 5000 });
});
