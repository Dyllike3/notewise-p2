import "server-only";
import { providerConfig } from "../ai/provider";
import { synthesize, type SummarySource } from "../ai/summary";
import { collectionKey, identifier } from "../records/http";
import { encodeCursor, invalid, json, noBody, pageOptions, ProjectError, projectRequest, queryParams, type Identity } from "../projects/http";
import type { OverviewRecord, Summary } from "../types/api";

type Context = {params: Promise<{projectId: string}>};
type RefreshClaim = {result: Summary} | {lease: string; sources: SummarySource[]};

async function rpc(user: Identity, name: string, args: Record<string, unknown>, writer?: string) {
  const query = user.client.rpc(name, args);
  if (writer) query.setHeader("x-notewise-writer", writer);
  const {data, error} = await query;
  if (!error) return data;
  if (error.code === "PT404") throw new ProjectError(404, "notFound", "Project not found.");
  if (error.code === "PT409" && error.message === "operationInProgress")
    throw new ProjectError(409, "operationInProgress", "A Summary refresh is already running.");
  if (error.code === "PT409") throw new ProjectError(409, "staleVersion", "Project evidence changed. Refresh again.");
  if (error.code === "PT502") throw new ProjectError(502, "invalidAiOutput", "Summary evidence could not be verified.");
  throw error;
}

export function overview(request: Request, context: Context) {
  return projectRequest(request, async user => {
    const project = identifier((await context.params).projectId);
    await noBody(request);
    const group = new URL(request.url).searchParams.get("groupBy");
    if (group !== "type" && group !== "topic") invalid("Choose type or topic.", "groupBy");
    const binding = collectionKey("overview", [project, group]);
    const {limit, after} = pageOptions(request, user.id, binding, ["groupBy"]);
    const rows: OverviewRecord[] = await rpc(user, "project_overview", {
      p_project: project, p_time: after?.createdAt ?? null, p_id: after?.id ?? null, p_limit: limit + 1,
    });
    const data = rows.slice(0, limit);
    return json({data, nextCursor: rows.length > limit ? encodeCursor(user.id, data[limit - 1], binding) : null});
  });
}

export function savedSummary(request: Request, context: Context) {
  return projectRequest(request, async user => {
    await noBody(request);
    queryParams(request, []);
    return json({data: await rpc(user, "read_project_summary", {p_project: identifier((await context.params).projectId)})});
  });
}

function unavailable() {
  return new ProjectError(503, "aiUnavailable", "Summary generation is unavailable. Try again later.");
}

export function refresh(request: Request, context: Context) {
  return projectRequest(request, async user => {
    await noBody(request);
    queryParams(request, []);
    const project = identifier((await context.params).projectId);
    const key = identifier(request.headers.get("Idempotency-Key"));
    const writer = process.env.AI_WRITE_SECRET;
    if (!writer) throw unavailable();
    const claim: RefreshClaim = await rpc(user, "claim_project_summary", {p_project: project, p_key: key}, writer);
    if ("result" in claim) return json({data: claim.result});
    const args = {p_project: project, p_lease: claim.lease};
    try {
      let claims: Summary["claims"] = [];
      if (new Set(claim.sources.map(s => s.lineage)).size >= 2) {
        const config = providerConfig();
        if (!await rpc(user, "reserve_ai_call", {}, writer)) throw new ProjectError(429, "rateLimited", "Summary refresh limit reached.");
        claims = await synthesize(config, claim.sources);
      }
      return json({data: await rpc(user, "publish_project_summary", {...args, p_claims: claims}, writer)});
    } catch (error) {
      await rpc(user, "release_project_summary", args, writer);
      if (error instanceof ProjectError) {
        if (error.code === "rateLimited") throw new ProjectError(429, "rateLimited", "Summary refresh limit reached.");
        if (error.code === "invalidAiOutput") throw new ProjectError(502, "invalidAiOutput", "Summary evidence could not be verified.");
        if (error.code === "aiUnavailable") throw unavailable();
      }
      throw error;
    }
  });
}
