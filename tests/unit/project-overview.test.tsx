import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectOverview, type OverviewClient } from "../../src/components/project-overview";
import type { Catalog, ListOverviewResponse, OverviewRecord } from "../../src/types/api";

afterEach(cleanup);

const projectId = "00000000-0000-4000-8000-000000000001";
const captureId = "00000000-0000-4000-8000-000000000002";
const catalog: Catalog = { version: 2, maxActive: 4, topics: [
  { id: "topic-a", projectId, name: "Architecture", version: 1 },
  { id: "topic-b", projectId, name: "Research", version: 1 },
] };
function record(id: string, topicId: string | null, topic: string | null): OverviewRecord {
  return { id, projectId, topicId, topic, type: "reference", title: `Record ${id}`, body: `Body ${id}`,
    captureId: id === "one" ? captureId : null, sourceExcerpt: id === "one" ? "Exact source" : null,
    typeLocked: false, taskDone: false, version: 1,
    createdAt: "2026-11-13T12:00:00.000Z", updatedAt: "2026-11-13T12:00:00.000Z" };
}
const one = record("one", "topic-a", "Architecture"), two = record("two", "topic-b", "Research");
const legacy = record("legacy", null, "Old label");
function fixture() {
  const overview = vi.fn<OverviewClient["overview"]>().mockImplementation(async (_id, _group, paging) =>
    paging?.cursor ? { data: [one, two, legacy], nextCursor: null } : { data: [one], nextCursor: "page-2" });
  const client: OverviewClient = { overview, catalog: vi.fn().mockResolvedValue({ data: catalog }) };
  return { client, overview };
}

it("appends pages once, groups by Type, and retains exact legacy and source navigation", async () => {
  const { client, overview } = fixture();
  render(<ProjectOverview projectId={projectId} client={client} />);
  await screen.findByText(/showing 1 record/i);
  fireEvent.click(screen.getByRole("button", { name: "Load more records" }));
  await screen.findByText(/all 3 records/i);
  expect(screen.getAllByText("Record one", { exact: true })).toHaveLength(1);
  expect(within(screen.getByRole("region", { name: "Reference" })).getAllByRole("listitem")).toHaveLength(3);
  fireEvent.click(screen.getByText("Record one", { exact: true }));
  expect(screen.getByRole("link", { name: "View original capture" }).getAttribute("href"))
    .toBe(`/projects/${projectId}/captures/${captureId}`);
  expect(screen.getByText("Legacy label: Old label")).toBeTruthy();
  expect(overview.mock.calls[1][2]?.cursor).toBe("page-2");
});

it("restarts pagination on grouping changes and never promotes a legacy label to an approved Topic", async () => {
  const { client, overview } = fixture();
  render(<ProjectOverview projectId={projectId} client={client} />);
  await screen.findByText("Record one");
  fireEvent.click(screen.getByRole("button", { name: "Group by Topic" }));
  await screen.findByRole("region", { name: "Architecture" });
  fireEvent.click(screen.getByRole("button", { name: "Load more records" }));
  await screen.findByRole("region", { name: "Research" });
  expect(within(screen.getByRole("region", { name: "Unassigned" })).getByText("Record legacy")).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Old label" })).toBeNull();
  expect(overview.mock.calls.filter(([, grouping]) => grouping === "topic")[0][2]?.cursor).toBeUndefined();
});

it("preserves loaded records after a failed page and retries the same cursor", async () => {
  const { client, overview } = fixture();
  overview.mockResolvedValueOnce({ data: [one], nextCursor: "page-2" }).mockRejectedValueOnce(new TypeError("offline"));
  render(<ProjectOverview projectId={projectId} client={client} />);
  fireEvent.click(await screen.findByRole("button", { name: "Load more records" }));
  await screen.findByRole("alert");
  expect(screen.getByText("Record one")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Retry loading records" }));
  await screen.findByText(/all 3 records/i);
  expect(overview.mock.calls.slice(1).map(([, , page]) => page?.cursor)).toEqual(["page-2", "page-2"]);
});

it("ignores a late Type page after switching to Topic", async () => {
  const { client, overview } = fixture();
  const pending = Promise.withResolvers<ListOverviewResponse>();
  overview.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ data: [two], nextCursor: null });
  render(<ProjectOverview projectId={projectId} client={client} />);
  fireEvent.click(screen.getByRole("button", { name: "Group by Topic" }));
  await screen.findByRole("region", { name: "Research" });
  await act(async () => pending.resolve({ data: [one], nextCursor: "old-cursor" }));
  expect(screen.queryByText("Record one")).toBeNull();
  expect(screen.queryByRole("button", { name: "Load more records" })).toBeNull();
});

it("does not retain private rows or accept late responses after a Project change", async () => {
  const { client, overview } = fixture();
  const pending = Promise.withResolvers<ListOverviewResponse>();
  overview.mockResolvedValueOnce({ data: [one], nextCursor: null }).mockReturnValueOnce(pending.promise);
  const view = render(<ProjectOverview projectId={projectId} client={client} />);
  await screen.findByText("Record one");
  view.rerender(<ProjectOverview projectId="another-project" client={client} />);
  expect(screen.queryByText("Record one")).toBeNull();
  await act(async () => pending.resolve({ data: [], nextCursor: null }));
  await screen.findByText("No records yet.");
});

it("shows a catalog read error as an error, with an explicit retry", async () => {
  const { client } = fixture();
  vi.mocked(client.catalog).mockRejectedValueOnce({ error: { code: "notFound", message: "Project not found." } });
  render(<ProjectOverview projectId={projectId} client={client} />);
  expect((await screen.findByRole("alert")).textContent).toContain("Project not found.");
  expect(screen.queryByText("No records yet.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry loading records" }));
  await screen.findByText("Record one");
});
