import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WorkspaceContext } from "../../src/components/workspace-context";
import ProjectWorkspace from "../../src/components/project-workspace";
import { createProjectWorkspaceClient } from "../../src/api/project-workspace-client";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("restores the saved proposal after tab switching and a fresh mount using only reads", async () => {
  const projectId = crypto.randomUUID(), captureId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const capture = { id: captureId, projectId, createdAt, rawText: "Source text", hintMode: "auto", typeHint: null };
  const proposal = { id: crypto.randomUUID(), projectId, captureId, kind: "create", status: "pending", version: 1,
    catalogVersion: 1, typeLocked: false, createdAt, reason: "From source",
    evidence: [{ source: { kind: "capture", id: captureId }, recordVersion: null, excerpt: "Source text" }],
    after: { type: "idea", title: "Saved proposal", body: "Source text", topic: { kind: "unassigned" } } };
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(init.method).toBe("GET");
    requests.push(url);
    const path = url.split("?")[0];
    const values = path.endsWith("/proposals") ? [proposal] : path.endsWith("/captures") ? [capture] :
      path.endsWith("/projects") ? [{ id: projectId, name: "Notes", createdAt, updatedAt: createdAt, description: null }] : [];
    return Response.json({ data: values, nextCursor: null });
  });
  const mount = () => render(<WorkspaceContext.Provider value={createProjectWorkspaceClient("owner")}>
    <ProjectWorkspace projectId={projectId} /></WorkspaceContext.Provider>);
  async function open() {
    await screen.findByRole("tab", { name: "Capture History" });
    fireEvent.click(screen.getByRole("tab", { name: "Capture History" }));
    fireEvent.click(await screen.findByRole("button", { name: /open saved review/i }));
    await screen.findByRole("heading", { name: "Saved proposal" });
  }
  const view = mount();
  await open();
  fireEvent.click(screen.getByRole("tab", { name: "Records" }));
  await open();
  view.unmount();
  mount();
  await open();
  expect(requests.filter(url => url.includes("/runs/" + captureId + "/proposals"))).toHaveLength(3);
});
