import { beforeEach, expect, it } from "vitest";
import { mockWorkspaceClient as client } from "../../src/api/mock-workspace-client";
import type { CreateCaptureRequest } from "../../src/types/api";

beforeEach(() => window.sessionStorage.clear());

it("rejects blank and over-limit search and topic filters", () => {
  const path = project("Notes");
  for (const query of [{ q: "  " }, { q: "a".repeat(201) }, { topic: " " }, { topic: "a".repeat(121) }]) {
    expect(() => client.listRecords({ path, query })).toThrow(
      expect.objectContaining({ error: expect.objectContaining({ code: "validationError" }) }),
    );
  }
});

function project(name: string) {
  return { projectId: client.createProject({ body: { name } }).data.id };
}

it("replays a capture only for the same project, key and normalized body", () => {
  const path = project("One");
  const second = project("Two");
  const headers = { "Idempotency-Key": crypto.randomUUID() };
  const request = { path, headers, body: { rawText: "  Maybe use SQL.\n" } };
  const capture = client.createCapture(request);
  expect(client.createCapture({ ...request, body: { ...request.body, hintMode: "auto", typeHint: null } })).toEqual(capture);
  expect(() => client.createCapture({ ...request, body: { rawText: "Different" } })).toThrow(
    expect.objectContaining({ error: expect.objectContaining({ code: "idempotencyConflict" }) }),
  );
  const other = client.createCapture({ ...request, path: second });
  expect(other.data.id).not.toBe(capture.data.id);
  expect(client.listCaptures({ path }).data).toEqual([capture.data]);
  client.deleteProject({ path, query: { confirm: true } });
  expect(() => client.listCaptures({ path })).toThrow();
  expect(client.listCaptures({ path: second }).data).toEqual([other.data]);
});

it("counts Unicode code points and rejects invalid capture hints without writing", () => {
  const path = project("📖".repeat(120));
  expect(() => project("📖".repeat(121))).toThrow();
  const headers = { "Idempotency-Key": crypto.randomUUID() };
  expect(() => client.createCapture({ path, headers, body: { rawText: "📖".repeat(5001) } })).toThrow();
  const invalid = { rawText: "A note", hintMode: "locked", typeHint: null };
  expect(() => client.createCapture({ path, headers, body: invalid as CreateCaptureRequest["body"] })).toThrow();
  expect(client.listCaptures({ path }).data).toEqual([]);
  expect(client.createCapture({ path, headers, body: { rawText: "📖".repeat(5000) } }).data.rawText).toBe("📖".repeat(5000));
});
