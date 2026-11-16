import * as React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ProjectsDashboard from "../../src/components/projects-dashboard";
import type { ListProjectsRequest, ListProjectsResponse } from "../../src/types/api";
import { WorkspaceContext } from "../../src/components/workspace-context";
import { createMockWorkspaceClient } from "../../src/api/mock-workspace-client";

const mock = createMockWorkspaceClient("unit-user");

const listProjects = vi.fn<(request: ListProjectsRequest) => Promise<ListProjectsResponse>>();
const client = { ...mock, listProjects };
afterEach(cleanup);

it("announces loading and shows the returned project when the list arrives", async () => {
  const pending = Promise.withResolvers<ListProjectsResponse>();
  listProjects.mockReturnValue(pending.promise);
  render(<WorkspaceContext.Provider value={client}><ProjectsDashboard /></WorkspaceContext.Provider>);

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
