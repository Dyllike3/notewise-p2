import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WorkspaceSession } from "../../src/components/workspace-session";
import ProjectsDashboard from "../../src/components/projects-dashboard";
import type { Project } from "../../src/types/api";

vi.mock("../../app/login/actions", () => ({ signOut: vi.fn() }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("loads existing projects from the API and sends a new project from the dashboard", async () => {
  const project: Project = { id: crypto.randomUUID(), name: "Existing project", description: null,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  const rows = [project];
  const http = vi.fn(async (input: string, init?: RequestInit) => {
    expect(input.split("?")[0]).toBe("/api/v1/projects");
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      const created = { ...project, ...body, id: crypto.randomUUID() };
      rows.push(created);
      return Response.json({ data: created }, { status: 201 });
    }
    return Response.json({ data: rows, nextCursor: null });
  });
  vi.stubGlobal("fetch", http);
  render(<WorkspaceSession userId={crypto.randomUUID()}><ProjectsDashboard /></WorkspaceSession>);
  await screen.findByRole("link", { name: project.name });
  fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Another project" } });
  fireEvent.click(screen.getByRole("button", { name: "Create project" }));
  await screen.findByRole("link", { name: "Another project" });
  expect(rows.map(p => p.name)).toEqual(["Existing project", "Another project"]);
});
