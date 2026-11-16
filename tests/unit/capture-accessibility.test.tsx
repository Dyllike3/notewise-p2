import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import QuickCapture from "../../src/components/quick-capture";
import { WorkspaceContext } from "../../src/components/workspace-context";
import { createMockWorkspaceClient } from "../../src/api/mock-workspace-client";
afterEach(cleanup);
function mount() {
 const client={...createMockWorkspaceClient(crypto.randomUUID()),createCapture:vi.fn().mockResolvedValue({data:{}})};
 render(<WorkspaceContext.Provider value={client}><QuickCapture projectId={crypto.randomUUID()} onAdded={()=>{}}/></WorkspaceContext.Provider>);
 return client;
}
it("focuses invalid Capture text and associates its error for screen readers",()=>{
 const client=mount(); fireEvent.click(screen.getByRole("button",{name:"Add capture"}));
 const input=screen.getByRole("textbox",{name:"Capture text"});
 expect(document.activeElement).toBe(input); expect(input.getAttribute("aria-invalid")).toBe("true");
 expect(input.getAttribute("aria-describedby")).toContain(screen.getByRole("alert").id);
 expect(client.createCapture).not.toHaveBeenCalled();
});
it("focuses a missing hint Type without incorrectly marking the Capture text",()=>{
 mount(); fireEvent.change(screen.getByRole("textbox",{name:"Capture text"}),{target:{value:"A note"}});
 fireEvent.click(screen.getByRole("radio",{name:"Locked Type"})); fireEvent.click(screen.getByRole("button",{name:"Add capture"}));
 const type=screen.getByRole("combobox",{name:"Record type"}); expect(document.activeElement).toBe(type);
 expect(type.getAttribute("aria-invalid")).toBe("true"); expect(screen.getByRole("textbox",{name:"Capture text"}).getAttribute("aria-invalid")).not.toBe("true");
});
it("exposes saving as busy and announces the acknowledged result atomically",async()=>{
 const client=mount(); let resolve!:(v:unknown)=>void; client.createCapture.mockImplementation(()=>new Promise(r=>{resolve=r;}));
 fireEvent.change(screen.getByRole("textbox",{name:"Capture text"}),{target:{value:"A note"}});
 fireEvent.click(screen.getByRole("button",{name:"Add capture"}));
 expect(screen.getByRole("textbox",{name:"Capture text"}).closest("form")?.getAttribute("aria-busy")).toBe("true");
 await act(async()=>resolve({data:{}})); expect(screen.getByRole("status").getAttribute("aria-atomic")).toBe("true");
});
