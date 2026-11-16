import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import CapturePage from "../../app/projects/[projectId]/captures/[captureId]/page";

vi.mock("server-only", () => ({}));
const { identity } = vi.hoisted(() => ({ identity: vi.fn() }));
vi.mock("../../src/auth/server", () => ({ authenticatedUser: identity }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error("redirect:" + url); },
  notFound: () => { throw new Error("notFound"); },
}));
const owner = crypto.randomUUID(), projectId = crypto.randomUUID(), captureId = crypto.randomUUID();
const params = Promise.resolve({ projectId, captureId });
const fetcher = vi.fn<typeof fetch>();
const raw = "  Original <script>alert(1)</script>\n  Preserve whitespace.  ";
beforeEach(() => {
  fetcher.mockReset().mockResolvedValue(Response.json({ id: captureId, project_id: projectId,
    raw_text: raw, hint_mode: "auto", type_hint: null, created_at: "2026-11-13T12:00:00Z" }));
  identity.mockResolvedValue({ id: owner, client: createClient("http://localhost", "fixture", {
    accessToken: async () => "fixture", global: { fetch: fetcher },
  }) });
});
afterEach(cleanup);

it("guards direct navigation before querying a Capture", async () => {
  identity.mockResolvedValue(null);
  await expect(CapturePage({ params })).rejects.toThrow("redirect:/login");
  expect(fetcher).not.toHaveBeenCalled();
});

it("reads only this owner and Project's Capture and renders exact original text safely", async () => {
  render(await CapturePage({ params }));
  expect(screen.getByLabelText("Original capture text").textContent).toBe(raw);
  expect(document.querySelector("script")).toBeNull();
  const url = new URL(String(fetcher.mock.calls[0][0]));
  expect(url.searchParams.get("owner_id")).toBe("eq." + owner);
  expect(url.searchParams.get("project_id")).toBe("eq." + projectId);
  expect(url.searchParams.get("id")).toBe("eq." + captureId);
  expect(screen.getByRole("link", { name: "Back to Overview" }).getAttribute("href"))
    .toBe(`/projects/${projectId}/overview`);
});

it("uses the same missing page for an inaccessible or missing Capture", async () => {
  fetcher.mockResolvedValueOnce(Response.json(null));
  await expect(CapturePage({ params })).rejects.toThrow("notFound");
});
