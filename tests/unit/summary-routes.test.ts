// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { GET as read } from "../../app/api/v2/projects/[projectId]/summary/route";
import { POST as refresh } from "../../app/api/v2/projects/[projectId]/summary/refresh/route";
import { GET as overview } from "../../app/api/v2/projects/[projectId]/overview/route";

vi.mock("server-only", () => ({}));
const {identity} = vi.hoisted(() => ({identity: vi.fn()}));
vi.mock("../../src/auth/server", () => ({authenticatedUser: identity}));

const projectId = crypto.randomUUID(), key = crypto.randomUUID(), lease = crypto.randomUUID();
const context = {params: Promise.resolve({projectId})};
const db = vi.fn<typeof fetch>(), provider = vi.fn<typeof fetch>();
const a = {source: {kind:"record",id:crypto.randomUUID()},type:"idea",lineage:"a",recordVersion:2,text:"Maybe use PostgreSQL."};
const b = {...a, source:{kind:"record",id:crypto.randomUUID()}, type:"question",lineage:"b",text:"Will PostgreSQL fit?"};
const snapshot = {id:crypto.randomUUID(),stale:false,coverage:{eligible:2,considered:2},claims:[],createdAt:new Date().toISOString()};
let claim: unknown, quota: boolean;
const calls = () => db.mock.calls.map(([url]) => String(url).split("/").pop());
function post(origin = "http://localhost") {
  return refresh(new Request("http://localhost/summary/refresh", {method:"POST",
    headers:{host:"localhost",origin,"Idempotency-Key":key}}), context);
}

beforeEach(() => {
  db.mockReset(); provider.mockReset(); quota = true; claim = {lease,sources:[a,b]};
  vi.stubEnv("AI_WRITE_SECRET","test-writer"); vi.stubEnv("AI_BASE_URL","http://localhost:12345/v1");
  vi.stubEnv("AI_MODEL","fixture"); vi.stubEnv("AI_API_KEY","fixture");
  const client = createClient("http://localhost","fixture",{accessToken:async()=>"fixture",global:{fetch:db}});
  identity.mockResolvedValue({id:crypto.randomUUID(),client});
  vi.stubGlobal("fetch",provider);
  db.mockImplementation(async (url,init) => {
    const name = String(url).split("/").pop();
    const headers = new Headers(init?.headers);
    if (name === "read_project_summary" || name === "project_overview") {
      expect(headers.has("x-notewise-writer")).toBe(false);
      return Response.json(name === "read_project_summary" ? snapshot : []);
    }
    expect(headers.get("x-notewise-writer")).toBe("test-writer");
    if (name === "claim_project_summary") return Response.json(claim);
    if (name === "reserve_ai_call") return Response.json(quota);
    if (name === "publish_project_summary") return Response.json({...snapshot,claims:JSON.parse(String(init?.body)).p_claims});
    if (name === "release_project_summary") return new Response(null,{status:204});
    throw new Error("Unexpected RPC");
  });
});
afterEach(() => {vi.unstubAllGlobals(); vi.unstubAllEnvs();});

it("reads Overview and saved Summary without writer credentials, reservations or provider calls", async () => {
  vi.stubEnv("AI_WRITE_SECRET","");
  expect(await (await read(new Request("http://localhost/summary"),context)).json()).toEqual({data:snapshot});
  expect(await (await overview(new Request("http://localhost/overview?groupBy=topic"),context)).json()).toEqual({data:[],nextCursor:null});
  expect(calls()).toEqual(["read_project_summary","project_overview"]);
  expect(provider).not.toHaveBeenCalled();
});

it("rejects cross-origin refresh and invalid grouping before reaching data or generation", async () => {
  expect((await post("http://other.test")).status).toBe(403);
  expect((await overview(new Request("http://localhost/overview?groupBy=other"),context)).status).toBe(400);
  expect(db).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
});

it("replays a completed refresh without provider configuration", async () => {
  vi.stubEnv("AI_MODEL",""); claim = {result:snapshot};
  expect(await (await post()).json()).toEqual({data:snapshot});
  expect(calls()).toEqual(["claim_project_summary"]);
  expect(provider).not.toHaveBeenCalled();
});

it("publishes an empty result without charging for repeated lineage", async () => {
  claim = {lease,sources:[a,{...b,lineage:a.lineage}]};
  expect((await (await post()).json()).data.claims).toEqual([]);
  expect(calls()).toEqual(["claim_project_summary","publish_project_summary"]);
  expect(provider).not.toHaveBeenCalled();
});

it("publishes only grounded evidence from the frozen source window", async () => {
  const themes = [{subject:"PostgreSQL",citations:[{index:0,excerpt:a.text},{index:1,excerpt:b.text}]}];
  provider.mockResolvedValue(Response.json({choices:[{message:{content:JSON.stringify({themes})}}]}));
  const response = await post();
  expect(response.status).toBe(200);
  expect((await response.json()).data.claims[0].evidence).toEqual([a,b].map(s=>({source:s.source,recordVersion:2,excerpt:s.text})));
  expect(calls()).toEqual(["claim_project_summary","reserve_ai_call","publish_project_summary"]);
  expect(provider).toHaveBeenCalledTimes(1);
  const payload = JSON.parse(String(provider.mock.calls[0][1]?.body));
  expect(payload.messages[1].content).not.toContain(a.source.id);
  expect(payload.max_completion_tokens).toBe(4096);
});

it.each([[503,"aiUnavailable"],[502,"invalidAiOutput"],[429,"rateLimited"]] as const)(
  "releases failed refresh with status %i and keeps the last success readable", async (status,code) => {
    quota = status !== 429;
    provider.mockResolvedValue(status === 503 ? new Response(null,{status}) : Response.json({choices:[]}));
    const response = await post();
    expect(response.status).toBe(status);
    expect((await response.json()).error.code).toBe(code);
    expect(calls()).toEqual(["claim_project_summary","reserve_ai_call","release_project_summary"]);
    expect(await (await read(new Request("http://localhost/summary"),context)).json()).toEqual({data:snapshot});
    expect(provider).toHaveBeenCalledTimes(status === 429 ? 0 : 1);
  });
