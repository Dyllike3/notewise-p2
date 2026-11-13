"use client";

import type { Reevaluate, ReevaluateResult, Proposal, Review, ReviewCaptureResponse, Run, RunPage, StartRun, Target, UUID } from "../types/api";
import { request } from "./project-workspace-client";

type Paging = {limit?: number; cursor?: string};
const base = (p: UUID) => "/api/v2/projects/" + encodeURIComponent(p) + "/runs";
const detail = (p: UUID,r: UUID) => base(p) + "/" + encodeURIComponent(r);
const headers = (key: UUID) => ({"Idempotency-Key":key});
function page(query: Paging & {status?: Proposal["status"]}) {
  const params=new URLSearchParams();
  for(const [key,value] of Object.entries(query)) if(value!==undefined) params.set(key,String(value));
  return params.size ? "?"+params : "";
}

export const runClient = {
  reevaluate(projectId: UUID,recordId: UUID,input: Reevaluate,key: UUID) {
    const path="/api/v2/projects/"+encodeURIComponent(projectId)+"/records/"+encodeURIComponent(recordId)+"/re-evaluate";
    return request<{data:ReevaluateResult}>(path,"POST",input,headers(key));
  },
  start(projectId: UUID,input: StartRun,key: UUID) {
    return request<{data:Run}>(base(projectId),"POST",input,headers(key));
  },
  list(projectId: UUID,query: Paging={}) {
    return request<RunPage<Run>>(base(projectId)+page(query));
  },
  get(projectId: UUID,runId: UUID) {
    return request<{data:Run}>(detail(projectId,runId));
  },
  targets(projectId: UUID,runId: UUID,query: Paging={}) {
    return request<RunPage<Target>>(detail(projectId,runId)+"/targets"+page(query));
  },
  advance(projectId: UUID,runId: UUID,expectedVersion: number,key: UUID) {
    return request<{data:Run}>(detail(projectId,runId)+"/advance","POST",{expectedVersion},headers(key));
  },
  proposals(projectId: UUID,runId: UUID,query: Paging & {status?: Proposal["status"]}={}) {
    return request<RunPage<Proposal>>(detail(projectId,runId)+"/proposals"+page(query));
  },
  review(projectId: UUID,runId: UUID,input: Review,key: UUID) {
    return request<ReviewCaptureResponse>(detail(projectId,runId)+"/review","POST",input,headers(key));
  },
};
