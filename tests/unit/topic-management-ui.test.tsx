import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TopicManagement } from "../../src/components/topic-management";
import { topicClient } from "../../src/api/topic-client";
import type { Catalog } from "../../src/types/api";
afterEach(cleanup);
const projectId = crypto.randomUUID(), userId = crypto.randomUUID(), source = crypto.randomUUID(), destination = crypto.randomUUID();
const catalog: Catalog = { version: 3, maxActive: 4, topics: [
  { id: source, projectId, name: "Drafts", version: 2 }, { id: destination, projectId, name: "Research", version: 1 },
] };
function fixture() {
  const client = { list: vi.fn().mockResolvedValue({ data: catalog }), legacyLabels: vi.fn().mockResolvedValue({ data: [], nextCursor: null }),
    create: vi.fn().mockResolvedValue({ data: catalog }), rename: vi.fn().mockResolvedValue({ data: catalog }),
    previewMerge: vi.fn().mockResolvedValue({ data: { sourceId: source, destinationId: destination, affectedRecords: 12,
      expectedCatalogVersion: 3, previewToken: "fresh-preview" } }), merge: vi.fn().mockResolvedValue({ data: catalog }),
    mapLegacy: vi.fn().mockResolvedValue({ data: { mappedRecords: 2 } }) };
  return { client: client as typeof topicClient, mocks: client };
}
it("requires a fresh preview and explicit confirmation for a merge", async () => {
  const { client, mocks } = fixture(); render(<TopicManagement projectId={projectId} userId={userId} client={client} />);
  fireEvent.change(await screen.findByRole("combobox", { name: "Merge source" }), { target: { value: source } });
  fireEvent.change(screen.getByRole("combobox", { name: "Merge destination" }), { target: { value: destination } });
  expect(mocks.merge).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Preview merge" }));
  await screen.findByText(/12 records will be reassigned/i);
  const confirm = screen.getByRole<HTMLButtonElement>("button", { name: "Confirm merge" });
  expect(confirm.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: /I confirm this Topic merge/i })); fireEvent.click(confirm);
  await screen.findByText("Topic change saved.");
  expect(mocks.merge).toHaveBeenCalledWith(projectId, source, { destinationId: destination, expectedCatalogVersion: 3,
    previewToken: "fresh-preview", confirm: true }, expect.any(String));
});
it("paginates exact legacy labels and maps them only to a deliberately selected approved Topic", async () => {
  const { client, mocks } = fixture();
  mocks.legacyLabels.mockResolvedValueOnce({ data: [{ label: "Legacy α", recordCount: 2 }], nextCursor: "labels-2" })
    .mockResolvedValueOnce({ data: [{ label: "Legacy β", recordCount: 1 }], nextCursor: null });
  render(<TopicManagement projectId={projectId} userId={userId} client={client} />);
  fireEvent.click(await screen.findByRole("button", { name: "Load more legacy labels" }));
  await screen.findByText("Legacy β");
  fireEvent.change(screen.getByRole("combobox", { name: "Map Legacy α to" }), { target: { value: destination } });
  fireEvent.click(screen.getByRole("button", { name: "Map Legacy α" }));
  await screen.findByText("Topic change saved.");
  expect(mocks.mapLegacy).toHaveBeenCalledWith(projectId, { legacyLabel: "Legacy α", topicId: destination,
    expectedCatalogVersion: 3 }, expect.any(String));
  expect(mocks.create).not.toHaveBeenCalled();
});
it("enforces the visible Topic cap and sends versions for a deliberate rename", async () => {
  const { client, mocks } = fixture();
  mocks.list.mockResolvedValue({ data: { ...catalog, maxActive: 2 } });
  render(<TopicManagement projectId={projectId} userId={userId} client={client} />);
  await screen.findByText(/2 of 2 Topic slots/i);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Approve new Topic" }).disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Rename Drafts" }), { target: { value: "Design" } });
  fireEvent.click(screen.getByRole("button", { name: "Save name for Drafts" }));
  await screen.findByText("Topic change saved.");
  expect(mocks.rename).toHaveBeenCalledWith(projectId, source, { name: "Design", expectedCatalogVersion: 3,
    expectedVersion: 2 }, expect.any(String));
});
it("replays a lost acknowledgement with the original receipt and frozen rename", async () => {
  const { client, mocks } = fixture();
  mocks.rename.mockRejectedValueOnce(new TypeError("lost acknowledgement"));
  render(<TopicManagement projectId={projectId} userId={userId} client={client} />);
  const input = await screen.findByRole<HTMLInputElement>("textbox", { name: "Rename Drafts" });
  fireEvent.change(input, { target: { value: "Design" } });
  fireEvent.click(screen.getByRole("button", { name: "Save name for Drafts" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retry unacknowledged Topic change" }));
  await screen.findByText("Topic change saved.");
  expect(mocks.rename.mock.calls[1]).toEqual(mocks.rename.mock.calls[0]);
});
it("preserves a rename draft after conflict and requires review of the new catalog", async () => {
  const { client, mocks } = fixture();
  mocks.rename.mockRejectedValueOnce({ error: { code: "staleVersion", message: "Topics changed." }, status: 409 });
  mocks.list.mockResolvedValueOnce({ data: catalog }).mockResolvedValue({ data: { ...catalog, version: 4 } });
  render(<TopicManagement projectId={projectId} userId={userId} client={client} />);
  fireEvent.change(await screen.findByRole("textbox", { name: "Rename Drafts" }), { target: { value: "Design" } });
  fireEvent.click(screen.getByRole("button", { name: "Save name for Drafts" }));
  const acknowledgement = await screen.findByRole("checkbox", { name: "I reviewed the updated Topics" });
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Rename Drafts" }).value).toBe("Design");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save name for Drafts" }).closest("fieldset")?.disabled).toBe(true);
  await vi.waitFor(() => expect((acknowledgement as HTMLInputElement).disabled).toBe(false));
  fireEvent.click(acknowledgement);
  fireEvent.click(screen.getByRole("button", { name: "Save name for Drafts" }));
  await screen.findByText("Topic change saved.");
  expect(mocks.rename.mock.calls[1][2]).toEqual({ name: "Design", expectedCatalogVersion: 4, expectedVersion: 2 });
  expect(mocks.rename.mock.calls[1][3]).not.toBe(mocks.rename.mock.calls[0][3]);
});
it("accepts 120 Unicode code points for create and rename without a UTF-16 input cap", async () => {
  const { client, mocks } = fixture();
  render(<TopicManagement projectId={projectId} userId={userId} client={client} />);
  const name = "📚".repeat(120);
  const create = await screen.findByRole<HTMLInputElement>("textbox", { name: "New Topic name", exact: true });
  expect(create.maxLength === -1 || create.maxLength >= name.length).toBe(true);
  fireEvent.change(create, { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Approve new Topic" }));
  await screen.findByText("Topic change saved.");
  expect(mocks.create).toHaveBeenCalledWith(projectId, { name, expectedCatalogVersion: 3 }, expect.any(String));
  const rename = screen.getByRole<HTMLInputElement>("textbox", { name: "Rename Drafts" });
  await vi.waitFor(() => expect(rename.closest("fieldset")?.disabled).toBe(false));
  expect(rename.maxLength === -1 || rename.maxLength >= name.length).toBe(true);
  fireEvent.change(rename, { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Save name for Drafts" }));
  await vi.waitFor(() => expect(mocks.rename).toHaveBeenCalledWith(projectId, source, { name, expectedCatalogVersion: 3, expectedVersion: 2 }, expect.any(String)));
});
it("rejects create and rename beyond 120 Unicode code points before sending", async () => {
  const { client, mocks } = fixture();
  render(<TopicManagement projectId={projectId} userId={userId} client={client} />);
  const name = "📚".repeat(121);
  fireEvent.change(await screen.findByRole("textbox", { name: "New Topic name", exact: true }), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Approve new Topic" }));
  await screen.findByText(/1–120 Unicode characters/);
  expect(mocks.create).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox", { name: "Rename Drafts" }), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Save name for Drafts" }));
  expect(mocks.rename).not.toHaveBeenCalled();
});
