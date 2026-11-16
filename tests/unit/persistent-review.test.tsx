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

it("retains edited fields and the approval key after a lost response", async()=>{
  const {ReviewEditor} = await import("../../src/components/review-editor");
  const projectId=crypto.randomUUID(), id=crypto.randomUUID();
  const createdAt=new Date().toISOString();
  const source={projectId,id,createdAt,rawText:"Maybe use PostgreSQL",hintMode:"locked" as const,typeHint:"decision" as const};
  const proposal={id:crypto.randomUUID(),kind:"create" as const,projectId,captureId:id,createdAt,status:"pending" as const,
    version:1,catalogVersion:1,typeLocked:true,reason:"Locked by user",evidence:[],
    after:{type:"decision" as const,title:"Database",body:source.rawText,topic:{kind:"unassigned" as const}}};
  const fetcher=vi.fn().mockRejectedValueOnce(new TypeError("lost acknowledgement")).mockResolvedValueOnce(Response.json({data:[]}));
  vi.stubGlobal("fetch",fetcher);
  render(<ReviewEditor projectId={projectId} source={source} proposal={proposal}/>);
  const accept=screen.getByRole("button",{name:"Accept proposal"});
  fireEvent.change(screen.getByLabelText("Record title"),{target:{value:"User decision"}});
  fireEvent.click(accept);
  expect(screen.getByRole("alert").textContent).toMatch(/confirm/i);
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox",{name:/making this decision/i}));
  fireEvent.click(accept);
  await screen.findByText(/unable to confirm the review/i);
  fireEvent.click(accept);
  await screen.findByText("Record saved.");
  expect(fetcher.mock.calls[0]).toEqual(fetcher.mock.calls[1]);
  const init=fetcher.mock.calls[0][1];
  expect(init.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
  expect(JSON.parse(init.body).items).toEqual([{suggestionId:proposal.id,title:"User decision",body:source.rawText,
    type:"decision",topic:null,confirmDecision:true}]);
});
