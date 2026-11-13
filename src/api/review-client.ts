import type { AcceptSuggestionsRequest, AcceptSuggestionsResponse, Capture, CreateRecordRequest, CreateRecordResponse,
  ListCaptureProposalsResponse, ReviewCaptureRequest, ReviewCaptureResponse } from "../types/api";
import { request } from "./project-workspace-client";

function runPath(source: Capture) {
  return "/api/v2/projects/" + encodeURIComponent(source.projectId) + "/runs/" + encodeURIComponent(source.id);
}
export function savedReview(source: Capture) {
  return request<ListCaptureProposalsResponse>(runPath(source) + "/proposals");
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
