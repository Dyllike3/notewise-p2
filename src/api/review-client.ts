import type { AcceptSuggestionsRequest, AcceptSuggestionsResponse, Capture, CreateRecordRequest, CreateRecordResponse,
  ListCaptureProposalsResponse, ReviewCaptureRequest, ReviewCaptureResponse } from "../types/api";
import { request } from "./project-workspace-client";

function runPath(source: Capture) {
  return "/api/v2/projects/" + encodeURIComponent(source.projectId) + "/runs/" + encodeURIComponent(source.id);
}
export async function savedReview(source: Capture) {
  const {data} = await request<ListCaptureProposalsResponse>(runPath(source) + "/proposals");
  // Capture runs have at most six proposals, within the default 25-item page.
  let names = new Map<string,string>();
  if (data.some(item=>item.after.topic.kind === "existing")) {
    const catalog = await request<{data:{topics:{id:string; name:string}[]}}>("/api/v2/projects/" + encodeURIComponent(source.projectId) + "/topics");
    names = new Map(catalog.data.topics.map(topic=>[topic.id,topic.name]));
  }
  return data.map(proposal=>{
    const topic = proposal.after.topic;
    const label = topic.kind === "candidate" ? topic.name : topic.kind === "existing" ? names.get(topic.topicId) : "";
    if (label === undefined) throw new Error("Topic changed. Reopen the saved review.");
    return {proposal,label};
  });
}
export function acceptProposal(captureId: string, key: string, item: AcceptSuggestionsRequest["body"]["items"][number]) {
  return request<AcceptSuggestionsResponse>("/api/v1/captures/" + encodeURIComponent(captureId) + "/accept","POST",
    {items:[item]}, {"Idempotency-Key":key});
}
export function rejectProposal(source: Capture, key: string, body: ReviewCaptureRequest["body"]) {
  return request<ReviewCaptureResponse>(runPath(source) + "/review","POST",body,{"Idempotency-Key":key});
}
export function manualRecord(projectId: string, body: CreateRecordRequest["body"]) {
  return request<CreateRecordResponse>("/api/v1/projects/" + encodeURIComponent(projectId) + "/records","POST",body);
}
