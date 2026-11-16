import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OrganizationRuns, type OrganizationClient } from "../../src/components/organization-runs";
import type { Capture, Proposal, RecordItem, Run, Target } from "../../src/types/api";
import { HttpRequestError } from "../../src/api/project-workspace-client";

afterEach(() => { cleanup(); vi.useRealTimers(); });
const projectId = crypto.randomUUID(), userId = crypto.randomUUID();
const capture: Capture = { id: crypto.randomUUID(), projectId, rawText: "Maybe use PostgreSQL.",
  hintMode: "auto", typeHint: null, createdAt: "2026-11-13T12:00:00Z" };
const context: RecordItem = { id: crypto.randomUUID(), projectId, captureId: null, sourceExcerpt: null,
  title: "Context-only reference", body: "PostgreSQL supports transactions.", type: "reference", topic: null,
  typeLocked: false, taskDone: false, version: 1, createdAt: capture.createdAt, updatedAt: capture.createdAt };
const queued: Run = { id: crypto.randomUUID(), projectId, mode: "new", includeRecordContext: true,
  createdAt: capture.createdAt, version: 1, generation: "queued", totalTargets: 2,
  completedTargets: 0, pendingProposals: 0, lastError: null };
const failed: Run = { ...queued, generation: "failed", version: 5, completedTargets: 1,
  pendingProposals: 1, lastError: "aiUnavailable" };
const proposal: Proposal = { id: crypto.randomUUID(), projectId, captureId: capture.id, kind: "create",
  createdAt: capture.createdAt, version: 1, catalogVersion: 1, status: "pending", typeLocked: false,
  reason: "Tentative source wording.", evidence: [{ source: { kind: "capture", id: capture.id },
    recordVersion: null, excerpt: capture.rawText }],
  after: { title: "Saved proposal", body: capture.rawText, type: "idea", topic: { kind: "unassigned" } } };
const target: Target = { ref: { kind: "capture", id: capture.id }, baseVersion: null, outcome: "pending" };
function fixture(existing: Run[] = []) {
  const runs = {
    list: vi.fn<OrganizationClient["runs"]["list"]>().mockResolvedValue({ data: existing, nextCursor: null }),
    get: vi.fn<OrganizationClient["runs"]["get"]>().mockResolvedValue({ data: existing[0] ?? queued }),
    targets: vi.fn<OrganizationClient["runs"]["targets"]>().mockResolvedValue({ data: [target], nextCursor: null }),
    proposals: vi.fn<OrganizationClient["runs"]["proposals"]>().mockResolvedValue({ data: existing.length ? [proposal] : [], nextCursor: null }),
    start: vi.fn<OrganizationClient["runs"]["start"]>().mockResolvedValue({ data: queued }),
    advance: vi.fn<OrganizationClient["runs"]["advance"]>().mockResolvedValue({ data: { ...queued, generation: "finished", version: 3, completedTargets: 2 } }),
  };
  const client: OrganizationClient = { runs, sources: {
    listCaptures: vi.fn().mockResolvedValue({ data: [capture], nextCursor: null }),
    listRecords: vi.fn().mockResolvedValue({ data: [context], nextCursor: null }),
  } };
  return { client, runs };
}
function mount(client: OrganizationClient) {
  return render(<OrganizationRuns projectId={projectId} userId={userId} client={client} />);
}

it("reopens a failed run and its saved proposals with reads only, including after remount", async () => {
  const { client, runs } = fixture([failed]);
  const view = mount(client);
  await screen.findByText("Saved proposal");
  expect(screen.getByRole("progressbar").getAttribute("value")).toBe("1");
  expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
  expect(runs.start).not.toHaveBeenCalled();
  expect(runs.advance).not.toHaveBeenCalled();
  view.unmount(); mount(client);
  await screen.findByText("Saved proposal");
  expect(runs.proposals).toHaveBeenCalledTimes(2);
  expect(runs.advance).not.toHaveBeenCalled();
});

it("freezes Selected targets without including an unselected supporting Record or calling AI", async () => {
  const { client, runs } = fixture();
  mount(client);
  fireEvent.click(await screen.findByRole("radio", { name: "Selected" }));
  fireEvent.click(screen.getByRole("checkbox", { name: capture.rawText }));
  fireEvent.click(screen.getByRole("button", { name: "Organize Selected" }));
  await screen.findByRole("progressbar");
  expect(runs.start).toHaveBeenCalledWith(projectId, {
    scope: { mode: "selected", targets: [{ kind: "capture", id: capture.id }] }, includeRecordContext: true,
  }, expect.any(String));
  expect(runs.advance).not.toHaveBeenCalled();
  expect(within(screen.getByRole("region", { name: "Frozen targets" })).queryByText(context.title)).toBeNull();
});

it("requires affirmative All confirmation and starts New without an AI call", async () => {
  const { client, runs } = fixture(); mount(client);
  await screen.findByRole("button", { name: "Organize New" });
  fireEvent.click(screen.getByRole("radio", { name: "All" }));
  const all = screen.getByRole<HTMLButtonElement>("button", { name: "Reorganize All" });
  expect(all.disabled).toBe(true);
  fireEvent.click(all);
  expect(runs.start).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox", { name: /I confirm reorganizing/i }));
  expect(all.disabled).toBe(false);
  fireEvent.click(screen.getByRole("radio", { name: "New" }));
  fireEvent.click(screen.getByRole("button", { name: "Organize New" }));
  await screen.findByRole("progressbar");
  expect(runs.start.mock.calls[0][1].scope).toEqual({ mode: "new" });
  expect(runs.advance).not.toHaveBeenCalled();
});

it("replays the identical start body and key after an unknown acknowledgement", async () => {
  const { client, runs } = fixture();
  runs.start.mockRejectedValueOnce(new TypeError("connection lost"));
  mount(client);
  fireEvent.click(await screen.findByRole("button", { name: "Organize New" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retry unacknowledged start" }));
  await screen.findByRole("progressbar");
  expect(runs.start).toHaveBeenCalledTimes(2);
  expect(runs.start.mock.calls[0]).toEqual(runs.start.mock.calls[1]);
});

it("advances only on explicit Resume and replays the same version/key after a lost response", async () => {
  const { client, runs } = fixture([failed]);
  runs.advance.mockRejectedValueOnce(new TypeError("connection lost"));
  runs.get.mockResolvedValueOnce({ data: failed }).mockResolvedValue({ data: {
    ...failed, generation: "finished", lastError: null, completedTargets: 2, version: 7,
  } });
  mount(client);
  fireEvent.click(await screen.findByRole("button", { name: "Resume" }));
  const retry = await screen.findByRole("button", { name: "Retry unacknowledged step" });
  expect(runs.advance).toHaveBeenCalledTimes(1);
  fireEvent.click(retry);
  await screen.findByText("Generation finished.");
  expect(runs.advance.mock.calls[0]).toEqual(runs.advance.mock.calls[1]);
  expect(runs.advance.mock.calls[0].slice(0, 3)).toEqual([projectId, failed.id, failed.version]);
});

it("does not dispatch another checkpoint after closing a view with an in-flight advance", async () => {
  const { client, runs } = fixture([queued]);
  const pending = Promise.withResolvers<{ data: Run }>();
  runs.advance.mockReturnValueOnce(pending.promise);
  const view = mount(client);
  fireEvent.click(await screen.findByRole("button", { name: "Process next target" }));
  view.unmount();
  const reads = runs.get.mock.calls.length;
  await act(async () => pending.resolve({ data: { ...queued, generation: "running", version: 3, completedTargets: 1 } }));
  expect(runs.get).toHaveBeenCalledTimes(reads);
  expect(runs.advance).toHaveBeenCalledTimes(1);
});

it("clears private run state immediately when the authenticated identity changes", async () => {
  const { client, runs } = fixture([failed]);
  const view = mount(client);
  await screen.findByText("Saved proposal");
  const pending = Promise.withResolvers<{ data: Run[]; nextCursor: null }>();
  runs.list.mockReturnValueOnce(pending.promise);
  view.rerender(<OrganizationRuns projectId={projectId} userId="different-owner" client={client} />);
  expect(screen.queryByText("Saved proposal")).toBeNull();
  await act(async () => pending.resolve({ data: [], nextCursor: null }));
  await screen.findByText("No saved runs yet.");
});

it("waits for Retry-After, reads progress, and never automatically repeats a paid checkpoint", async () => {
  const { client, runs } = fixture([queued]);
  runs.advance.mockRejectedValueOnce(new HttpRequestError({ error: { code: "operationInProgress", message: "A checkpoint is in progress." } }, 409, 2000));
  mount(client);
  const process = await screen.findByRole("button", { name: "Process next target" });
  vi.useFakeTimers();
  await act(async () => fireEvent.click(process));
  const retry = screen.getByRole<HTMLButtonElement>("button", { name: "Retry unacknowledged step" });
  expect(retry.disabled).toBe(true);
  const reads = runs.get.mock.calls.length;
  await act(async () => vi.advanceTimersByTimeAsync(1999));
  expect(runs.get).toHaveBeenCalledTimes(reads);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(runs.get).toHaveBeenCalledTimes(reads + 1);
  expect(runs.advance).toHaveBeenCalledTimes(1);
  expect(retry.disabled).toBe(false);
});

it("retains the first checkpoint after the second fails, then uses fresh state for an explicit Resume", async () => {
  const running: Run = { ...queued, generation: "running", version: 3, completedTargets: 1, pendingProposals: 1 };
  const { client, runs } = fixture([running]);
  runs.proposals.mockResolvedValue({ data: [proposal], nextCursor: null });
  runs.get.mockResolvedValueOnce({ data: running }).mockResolvedValueOnce({ data: failed }).mockResolvedValue({ data: {
    ...failed, generation: "finished", lastError: null, version: 7, completedTargets: 2,
  } });
  runs.advance.mockRejectedValueOnce(new HttpRequestError({ error: { code: "aiUnavailable", message: "Provider unavailable." } }, 503, null));
  mount(client);
  fireEvent.click(await screen.findByRole("button", { name: "Process next target" }));
  await screen.findByRole("button", { name: "Resume" });
  expect(screen.getByText("Saved proposal")).toBeTruthy();
  expect(screen.getByRole("progressbar").getAttribute("value")).toBe("1");
  expect(runs.advance).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Resume" }));
  await screen.findByText("Generation finished.");
  expect(runs.advance.mock.calls[1][2]).toBe(failed.version);
  expect(runs.advance.mock.calls[1][3]).not.toBe(runs.advance.mock.calls[0][3]);
});

it("suppresses duplicate dispatches while a start is in flight", async () => {
  const { client, runs } = fixture();
  const pending = Promise.withResolvers<{ data: Run }>();
  runs.start.mockReturnValueOnce(pending.promise);
  mount(client);
  const start = await screen.findByRole("button", { name: "Organize New" });
  fireEvent.click(start); fireEvent.click(start);
  expect(runs.start).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve({ data: queued }));
  await screen.findByRole("progressbar");
});

it("restores the linked run rather than a newer historical single-Capture organization", async () => {
  const historical: Run = { ...queued, id: crypto.randomUUID(), generation: "finished", totalTargets: 1, completedTargets: 1 };
  const { client, runs } = fixture([historical, failed]);
  runs.get.mockImplementation(async (_project, id) => ({ data: id === failed.id ? failed : historical }));
  render(<OrganizationRuns projectId={projectId} userId={userId} client={client} initialRunId={failed.id} />);
  await screen.findByText("Saved proposal");
  expect(runs.get).toHaveBeenCalledWith(projectId, failed.id);
  expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
  expect(runs.advance).not.toHaveBeenCalled();
});

it("links the visible run to its persistent review without a write", async () => {
  const {client, runs} = fixture([failed]);
  mount(client);
  await screen.findByText("Saved proposal");
  expect(screen.getByRole("link", { name: "Review this run" }).getAttribute("href")).toBe(
    `/projects/${projectId}/review?run=${failed.id}`,
  );
  expect(runs.advance).not.toHaveBeenCalled();
});
