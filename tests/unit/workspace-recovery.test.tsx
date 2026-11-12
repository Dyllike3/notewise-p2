import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ProjectsDashboard from "../../app/projects/page";
import { mockWorkspaceClient as mock } from "../../src/api/mock-workspace-client";
import QuickCapture from "../../src/components/quick-capture";
import type { ListProjectsResponse } from "../../src/types/api";

const { listProjects } = vi.hoisted(() => ({
  listProjects: vi.fn<() => ListProjectsResponse | Promise<ListProjectsResponse>>(),
}));
vi.mock("../../src/api/workspace-client", async () => {
  const { mockWorkspaceClient } = await import("../../src/api/mock-workspace-client");
  return { workspaceClient: { ...mockWorkspaceClient, listProjects } };
});
beforeEach(() => {
  window.sessionStorage.clear();
  listProjects.mockReset().mockImplementation(() => mock.listProjects({}));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("keeps a rename draft through a delayed list refresh, failure and retry", async () => {
  mock.createProject({ body: { name: "One" } });
  render(<ProjectsDashboard />);
  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  const rename = () => screen.getByRole<HTMLInputElement>("textbox", { name: "New project name" });
  fireEvent.change(rename(), { target: { value: "Unsubmitted edit" } });
  const refresh = Promise.withResolvers<ListProjectsResponse>();
  listProjects.mockReturnValueOnce(refresh.promise);
  fireEvent.change(screen.getByLabelText("Project name", { exact: true }), { target: { value: "Two" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create project" })); });
  expect(rename().value).toBe("Unsubmitted edit");
  await act(async () => refresh.reject(new Error("Offline")));
  expect(screen.getByRole("alert").textContent).toMatch(/load/i);
  expect(rename().value).toBe("Unsubmitted edit");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(screen.getByRole("link", { name: "Two" })).toBeTruthy();
  expect(rename().value).toBe("Unsubmitted edit");
});

it("reuses the capture receipt after editing and restoring an unacknowledged draft", async () => {
  const { id: projectId } = mock.createProject({ body: { name: "Notes" } }).data;
  const write = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(function (this: Storage, key, value) {
    write.call(this, key, value);
    throw new Error("Acknowledgement lost");
  });
  render(<QuickCapture projectId={projectId} onAdded={() => {}} />);
  const editor = screen.getByLabelText("Capture text");
  const change = (value: string) => fireEvent.change(editor, { target: { value } });
  change("A note");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add capture" })); });
  expect(screen.getByRole("alert")).toBeTruthy();
  change("A note!");
  change("A note");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /capture/i })); });
  expect(mock.listCaptures({ path: { projectId } }).data).toHaveLength(1);
});
