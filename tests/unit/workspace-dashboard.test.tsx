import * as React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ProjectsDashboard from "../../app/projects/page";
import type { ListProjectsRequest, ListProjectsResponse } from "../../src/types/api";

const { listProjects } = vi.hoisted(() => ({
  listProjects: vi.fn<(request: ListProjectsRequest) => Promise<ListProjectsResponse>>(),
}));

vi.mock("../../src/api/workspace-client", () => ({ workspaceClient: { listProjects } }));
afterEach(cleanup);

it("announces loading and shows the returned project when the list arrives", async () => {
  const pending = Promise.withResolvers<ListProjectsResponse>();
  listProjects.mockReturnValue(pending.promise);
  render(<ProjectsDashboard />);

  expect(screen.getByRole("status").textContent).toMatch(/loading/i);
  expect(screen.queryByText("No projects yet.")).toBeNull();

  const project = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Lecture notes",
    description: null,
    createdAt: "2026-11-11T18:00:00.000Z",
    updatedAt: "2026-11-11T18:00:00.000Z",
  };
  await act(async () => pending.resolve({ data: [project], nextCursor: null }));
  expect(screen.getByRole("link", { name: project.name }).getAttribute("href")).toBe(
    `/projects/${project.id}`,
  );
});
