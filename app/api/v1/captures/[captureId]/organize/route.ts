import { generate, providerConfig, rateLimited, unavailable } from "../../../../../../src/ai/provider";
import { captureFromRow, fields, databaseError } from "../../../../../../src/captures/data";
import { invalid, json, noBody, projectRequest, queryParams, uuid } from "../../../../../../src/projects/http";
import { requireRow } from "../../../../../../src/projects/rows";

export function POST(request: Request, context: RouteContext<"/api/v1/captures/[captureId]/organize">) {
  return projectRequest(request, async ({ id, client }) => {
    const { captureId } = await context.params;
    if (!uuid.test(captureId)) invalid("Invalid capture ID.", "captureId");
    queryParams(request, []);
    await noBody(request);
    const source = await client.from("captures").select(fields).eq("owner_id", id).eq("id", captureId).maybeSingle();
    if (source.error) throw source.error;
    const capture = captureFromRow(requireRow(source.data));
    async function savedResult() {
      const saved = await client.from("organizations").select("capture_id").eq("owner_id", id).eq("capture_id", captureId).maybeSingle();
      if (saved.error) throw saved.error;
      if (!saved.data) return null;
      const { data, error } = await client.from("capture_suggestions")
        .select("id,captureId:capture_id,type,topic,title,body,sourceExcerpt:source_excerpt,reason")
        .eq("owner_id", id).eq("capture_id", captureId).is("accepted_at", null).order("ordinal");
      if (error) throw error;
      return json({ data: { suggestions: data } });
    }
    const saved = await savedResult();
    if (saved) return saved;
    const config = providerConfig();
    const budget = await client.rpc("reserve_ai_call").setHeader("x-notewise-writer", config.writer);
    if (budget.error) throw unavailable();
    if (!budget.data) throw rateLimited();
    const records = await client.from("records").select("type,topic,title").eq("owner_id", id)
      .eq("project_id", capture.projectId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(8);
    if (records.error) throw records.error;
    const topics = await client.from("project_topics").select("name").eq("owner_id", id).eq("project_id", capture.projectId);
    if (topics.error) throw topics.error;
    const items = await generate(config, capture, records.data, topics.data.map(topic => topic.name));
    const { data, error } = await client.rpc("publish_organization", { p_capture: captureId, p_items: items })
      .setHeader("x-notewise-writer", config.writer);
    if (error?.code === "23505") {
      // A competing publication can win the second unique index on the same
      // Capture. Only acknowledge it after reading the canonical saved result.
      const winner = await savedResult();
      if (winner) return winner;
    }
    if (error) databaseError(error);
    return json({ data: { suggestions: data } });
  });
}
