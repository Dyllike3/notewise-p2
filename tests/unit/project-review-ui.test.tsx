import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectReview, type ProjectReviewClient } from "../../src/components/project-review";
import type { Catalog, OverviewRecord, Proposal, Run } from "../../src/types/api";

afterEach(cleanup);
const projectId = crypto.randomUUID(), userId = crypto.randomUUID(), runId = crypto.randomUUID(), topicId = crypto.randomUUID();
const before: OverviewRecord = { id: crypto.randomUUID(), projectId, captureId: null, sourceExcerpt: null,
  title: "Original decision", body: "Maybe use PostgreSQL.", type: "decision", typeLocked: true,
  topicId: null, topic: "Legacy", taskDone: false, version: 3,
  createdAt: "2026-11-13T12:00:00Z", updatedAt: "2026-11-13T12:00:00Z" };
const proposal: Proposal = { id: crypto.randomUUID(), projectId, kind: "update", recordId: before.id, before,
  baseVersion: before.version, typeLocked: true, version: 1, catalogVersion: 1, status: "pending",
  createdAt: before.createdAt, reason: "Keep the supported classification.", after: {
    type: "decision", title: "Proposed decision", body: before.body, topic: { kind: "existing", topicId },
  }, evidence: [{ source: { kind: "record", id: before.id }, recordVersion: 3, excerpt: before.body }] };
const catalog: Catalog = { version: 1, maxActive: 4, topics: [{ id: topicId, projectId, name: "Architecture", version: 1 }] };
const run: Run = { id: runId, projectId, mode: "selected", includeRecordContext: true, version: 1,
  createdAt: before.createdAt, generation: "finished", totalTargets: 1, completedTargets: 1, pendingProposals: 1, lastError: null };
function fixture() {
  const client = { runs: { list: vi.fn().mockResolvedValue({ data: [run], nextCursor: null }), get: vi.fn().mockResolvedValue({ data: run }),
    proposals: vi.fn().mockResolvedValue({ data: [proposal], nextCursor: null }), review: vi.fn().mockResolvedValue({ data: [
      { proposalId: proposal.id, status: "accepted", recordId: before.id } ] }), reevaluate: vi.fn().mockResolvedValue({
      data: { recordId: before.id, baseVersion: 3, runId, proposalId: null } }) },
    topics: { list: vi.fn().mockResolvedValue({ data: catalog }) },
    overview: vi.fn().mockResolvedValue({ data: [before], nextCursor: null }) };
  return { client: client as unknown as ProjectReviewClient, mocks: client };
}
function mount(client: ProjectReviewClient) { return render(<ProjectReview projectId={projectId} userId={userId} client={client} />); }

it("reads proposals, compares before/after and exposes versioned evidence without any write", async () => {
  const { client, mocks } = fixture(); mount(client);
  await screen.findByRole("heading", { name: "Proposed decision" });
  expect(within(screen.getByRole("region", { name: "Before" })).getByText(before.body)).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Reviewed Type" }).getAttribute("disabled")).not.toBeNull();
  expect(screen.getByText(/evidence version 3/i)).toBeTruthy();
  expect(mocks.runs.review).not.toHaveBeenCalled();
  expect(mocks.runs.reevaluate).not.toHaveBeenCalled();
});

it("requires explicit Decision confirmation and sends only the chosen proposal with approved Topic identity", async () => {
  const { client, mocks } = fixture(); mount(client);
  const accept = await screen.findByRole("button", { name: "Accept reviewed proposal" });
  fireEvent.change(screen.getByRole("textbox", { name: "Reviewed title" }), { target: { value: "My decision" } });
  fireEvent.click(accept);
  expect(mocks.runs.review).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox", { name: "I am making this decision now" }));
  fireEvent.click(accept);
  await screen.findByText("Record saved.");
  expect(mocks.runs.review).toHaveBeenCalledWith(projectId, runId, { expectedCatalogVersion: 1, items: [{
    proposalId: proposal.id, expectedVersion: 1, action: "accept", confirmDecision: true,
    fields: { type: "decision", title: "My decision", body: before.body, topicId },
  }] }, expect.any(String));
});

it("keeps edited fields and replays exactly the same request after a lost review response", async () => {
  const { client, mocks } = fixture(); mocks.runs.review.mockRejectedValueOnce(new TypeError("lost response")); mount(client);
  await screen.findByRole("textbox", { name: "Reviewed title" });
  fireEvent.change(screen.getByRole("textbox", { name: "Reviewed title" }), { target: { value: "Retained draft" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I am making this decision now" }));
  fireEvent.click(screen.getByRole("button", { name: "Accept reviewed proposal" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retry unacknowledged review" }));
  await screen.findByText("Record saved.");
  expect(mocks.runs.review.mock.calls[0]).toEqual(mocks.runs.review.mock.calls[1]);
});

it("preserves a draft after a catalog conflict and requires renewed human review", async () => {
  const { client, mocks } = fixture();
  mocks.runs.review.mockRejectedValueOnce({ error: { code: "staleVersion", message: "Catalog changed." }, status: 409 });
  mocks.topics.list.mockResolvedValueOnce({ data: catalog }).mockResolvedValue({ data: { ...catalog, version: 2 } });
  mount(client);
  fireEvent.change(await screen.findByRole("textbox", { name: "Reviewed title" }), { target: { value: "Keep this draft" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I am making this decision now" }));
  fireEvent.click(screen.getByRole("button", { name: "Accept reviewed proposal" }));
  const acknowledgement = await screen.findByRole<HTMLInputElement>("checkbox", { name: /I reviewed the updated evidence and Topics/i });
  await screen.findByText("Topic catalog version 2");
  await vi.waitFor(() => expect(acknowledgement.disabled).toBe(false));
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Reviewed title" }).value).toBe("Keep this draft");
  fireEvent.click(screen.getByRole("checkbox", { name: /I reviewed the updated evidence and Topics/i }));
  fireEvent.click(screen.getByRole("checkbox", { name: "I am making this decision now" }));
  fireEvent.click(screen.getByRole("button", { name: "Accept reviewed proposal" }));
  await screen.findByText("Record saved.");
  expect(mocks.runs.review.mock.calls[1][2].expectedCatalogVersion).toBe(2);
  expect(mocks.runs.review.mock.calls[1][3]).not.toBe(mocks.runs.review.mock.calls[0][3]);
});

it("allows rejecting a stale proposal at its current version without accepting it", async () => {
  const { client, mocks } = fixture();
  mocks.runs.proposals.mockResolvedValue({ data: [{ ...proposal, status: "stale", version: 2 }], nextCursor: null }); mount(client);
  const reject = await screen.findByRole("button", { name: "Reject proposal" });
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Accept reviewed proposal" }).disabled).toBe(true);
  fireEvent.click(reject);
  await screen.findByText("Proposal rejected.");
  expect(mocks.runs.review.mock.calls[0][2].items).toEqual([{ proposalId: proposal.id, expectedVersion: 2, action: "reject" }]);
});

it("re-evaluates an unresolved locked Record only on explicit action and retains a no-change outcome", async () => {
  const { client, mocks } = fixture(); mount(client);
  const button = await screen.findByRole("button", { name: "Re-evaluate Original decision" });
  expect(mocks.runs.reevaluate).not.toHaveBeenCalled();
  fireEvent.click(button);
  await screen.findByText("No supported change.");
  expect(mocks.runs.reevaluate).toHaveBeenCalledWith(projectId, before.id, { expectedVersion: 3 }, expect.any(String));
  expect(mocks.runs.review).not.toHaveBeenCalled();
});
