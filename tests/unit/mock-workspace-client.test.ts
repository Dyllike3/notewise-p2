import { beforeEach, expect, it } from "vitest";
import { clearInactiveWorkspaces, createMockWorkspaceClient } from "../../src/api/mock-workspace-client";
import type { CreateCaptureRequest } from "../../src/types/api";

const client = createMockWorkspaceClient("alice");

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

it("isolates two accounts in one tab and ignores the legacy anonymous store", () => {
  const path = project("Alice private");
  client.createCapture({ path, body: { rawText: "Alice capture" }, headers: { "Idempotency-Key": crypto.randomUUID() } });
  const aliceStore = window.sessionStorage.getItem("notewise.workspace.mock.v2.alice");
  window.sessionStorage.setItem("notewise.workspace.mock.v1", aliceStore!);
  const bob = createMockWorkspaceClient("bob");
  expect(bob.listProjects({}).data).toEqual([]);
  expect(() => bob.listCaptures({ path })).toThrow(expect.objectContaining({ error: expect.objectContaining({ code: "notFound" }) }));
  bob.createProject({ body: { name: "Bob private" } });
  expect(client.listProjects({}).data.map(p => p.name)).toEqual(["Alice private"]);
  expect(client.listCaptures({ path }).data.map(c => c.rawText)).toEqual(["Alice capture"]);
});

it("clears inactive accounts on switching and clears signed-in data on logout", () => {
  project("Alice private");
  const bob = createMockWorkspaceClient("bob");
  bob.createProject({ body: { name: "Bob private" } });
  window.sessionStorage.setItem("other-app", "keep");
  clearInactiveWorkspaces("bob");
  expect(client.listProjects({}).data).toEqual([]);
  expect(bob.listProjects({}).data).toHaveLength(1);
  clearInactiveWorkspaces();
  expect(bob.listProjects({}).data).toEqual([]);
  expect(window.sessionStorage.getItem("other-app")).toBe("keep");
});
