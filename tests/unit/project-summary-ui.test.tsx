import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectSummary, type ProjectSummaryClient } from "../../src/components/project-summary";
import type { Summary } from "../../src/types/api";
afterEach(cleanup);
const projectId = crypto.randomUUID(), userId = crypto.randomUUID(), sourceId = crypto.randomUUID();
const summary: Summary = { id: crypto.randomUUID(), createdAt: "2026-11-13T12:00:00Z", stale: false,
 coverage: { considered: 2, eligible: 7 }, claims: [{ text: "PostgreSQL is under consideration.", evidence: [
 { source: { kind: "record", id: sourceId }, recordVersion: 3, excerpt: "Maybe use PostgreSQL." }] }] };
function fixture() {
 const client = { get: vi.fn().mockResolvedValue({ data: summary }), refresh: vi.fn().mockResolvedValue({ data: summary }), overview: vi.fn() };
 return { client: client as ProjectSummaryClient, mocks: client };
}
it("opens saved claims with coverage and source links without generation", async () => {
 const {client,mocks}=fixture(); render(<ProjectSummary projectId={projectId} userId={userId} client={client}/>);
 await screen.findByText(summary.claims[0].text); screen.getByText(/2 of 7 eligible sources considered/);
 const link=screen.getByRole("link",{name:/Record source · version 3/});
 expect(link.getAttribute("href")).toBe(`/projects/${projectId}/summary/sources/record/${sourceId}`);
 expect(screen.getByText("Maybe use PostgreSQL.")).toBeTruthy(); expect(mocks.refresh).not.toHaveBeenCalled();
});
it("distinguishes no saved result from a saved insufficient-evidence result", async () => {
 const {client,mocks}=fixture(); mocks.get.mockResolvedValueOnce({data:null}).mockResolvedValue({data:{...summary,claims:[]}});
 render(<ProjectSummary projectId={projectId} userId={userId} client={client}/>);
 await screen.findByText(/No saved Summary yet/); fireEvent.click(screen.getByRole("button",{name:"Reload saved Summary"}));
 await screen.findByText(/Insufficient supported evidence/); expect(mocks.refresh).not.toHaveBeenCalled();
});
it("preserves the previous result on generation failure and replays its receipt", async () => {
 const {client,mocks}=fixture(); mocks.refresh.mockRejectedValueOnce(new TypeError("lost response"));
 render(<ProjectSummary projectId={projectId} userId={userId} client={client}/>);
 await screen.findByText(summary.claims[0].text); fireEvent.click(screen.getByRole("button",{name:"Refresh Summary"}));
 fireEvent.click(await screen.findByRole("button",{name:"Retry unacknowledged refresh"}));
 await screen.findByText("Summary refresh acknowledged."); expect(mocks.refresh.mock.calls[0]).toEqual(mocks.refresh.mock.calls[1]);
 expect(screen.getByText(summary.claims[0].text)).toBeTruthy();
});
it("uses GET for the current display after acknowledging an old receipt", async () => {
 const {client,mocks}=fixture(); mocks.get.mockResolvedValueOnce({data:summary}).mockResolvedValue({data:{...summary,stale:true,claims:[]}});
 render(<ProjectSummary projectId={projectId} userId={userId} client={client}/>);
 await screen.findByText(summary.claims[0].text); fireEvent.click(screen.getByRole("button",{name:"Refresh Summary"}));
 await screen.findByText(/Project evidence has changed/); expect(screen.queryByText(summary.claims[0].text)).toBeNull();
 expect(mocks.get).toHaveBeenCalledTimes(2);
});
it("renders unfamiliar citation kinds as unavailable rather than inventing a link", async () => {
 const {client,mocks}=fixture(); mocks.get.mockResolvedValue({data:{...summary,claims:[{text:"Unverifiable claim",evidence:[{source:{kind:"unknown",id:sourceId},recordVersion:null,excerpt:"A fragment."}]}]}});
 render(<ProjectSummary projectId={projectId} userId={userId} client={client}/>);
 await screen.findByText(/Source unavailable/); expect(screen.queryByRole("link",{name:/source ·/})).toBeNull();
});
it("blocks duplicate refreshes until the current submission resolves", async () => {
 const {client,mocks}=fixture(); let resolve!: (value: {data:Summary})=>void;
 mocks.refresh.mockImplementation(()=>new Promise(r=>{resolve=r;}));
 render(<ProjectSummary projectId={projectId} userId={userId} client={client}/>);
 await screen.findByText(summary.claims[0].text); const button=screen.getByRole("button",{name:"Refresh Summary"});
 fireEvent.click(button); fireEvent.click(button); expect(mocks.refresh).toHaveBeenCalledTimes(1);
 resolve({data:summary}); await screen.findByText("Summary refresh acknowledged.");
});
