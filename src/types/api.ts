/** Draft v1 wire types. See docs/API-CONTRACT.md for validation and HTTP semantics. */
export type UUID = string;
export type Timestamp = string;
export type RecordType = "idea" | "question" | "decision" | "task" | "reference" | "unsorted";
export type HintMode = "auto" | "prefer" | "locked";

export interface Project {
  id: UUID;
  name: string;
  description: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

type CaptureHint =
  | { hintMode: "auto"; typeHint: null }
  | { hintMode: "prefer" | "locked"; typeHint: RecordType };

export type Capture = CaptureHint & {
  id: UUID;
  projectId: UUID;
  rawText: string;
  createdAt: Timestamp;
};

interface RecordContent {
  type: RecordType;
  topic: string | null;
  title: string;
  body: string;
}

export interface SuggestedRecord extends RecordContent {
  id: UUID;
  captureId: UUID;
  sourceExcerpt: string;
  reason: string;
}

export interface RecordItem extends RecordContent {
  id: UUID;
  projectId: UUID;
  captureId: UUID | null;
  sourceExcerpt: string | null;
  typeLocked: boolean;
  taskDone: boolean;
  version: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type ApiErrorCode =
  | "validationError" | "unauthenticated" | "forbiddenOrigin" | "notFound"
  | "idempotencyConflict" | "alreadyAccepted" | "staleVersion" | "ineligibleRecord"
  | "operationInProgress" | "topicLimit" | "topicNameConflict" | "rateLimited" | "invalidAiOutput" | "aiUnavailable" | "internalError";

export interface ApiError {
  error: {
    code: ApiErrorCode;
    message: string;
    field?: string;
  };
}

type ProjectPath = { projectId: UUID };
type CapturePath = { captureId: UUID };
type RecordPath = { recordId: UUID };
type RetryHeaders = { "Idempotency-Key": UUID };
type PageQuery = { limit?: number; cursor?: string };
type Page<T> = { data: T[]; nextCursor: string | null };

export type ListProjectsRequest = { query?: PageQuery };
export type ListProjectsResponse = Page<Project>;
export type CreateProjectRequest = { body: { name: string; description?: string | null } };
export type CreateProjectResponse = { data: Project };
export type UpdateProjectRequest = {
  path: ProjectPath;
  body: { name?: string; description?: string | null };
};
export type UpdateProjectResponse = { data: Project };
export type DeleteProjectRequest = { path: ProjectPath; query: { confirm: true } };
export type DeleteProjectResponse = { data: { id: UUID } };

export type ListCapturesRequest = { path: ProjectPath; query?: PageQuery };
export type ListCapturesResponse = Page<Capture>;
export type CreateCaptureRequest = {
  path: ProjectPath;
  headers: RetryHeaders;
  body: { rawText: string } & (
    | { hintMode?: "auto"; typeHint?: null }
    | { hintMode: "prefer" | "locked"; typeHint: RecordType }
  );
};
export type CreateCaptureResponse = { data: Capture };

export type OrganizeCaptureRequest = { path: CapturePath };
export type OrganizeCaptureResponse = { data: { suggestions: SuggestedRecord[] } };

export type ListRecordsRequest = {
  path: ProjectPath;
  query?: PageQuery & {
    type?: RecordType;
    topic?: string;
    unknownTopic?: true;
    q?: string;
  };
};
export type ListRecordsResponse = Page<RecordItem>;

// Both flags represent explicit user actions. Cross-field rules are validated by the server.
interface ReviewFlags {
  confirmDecision?: true;
  unlockType?: true;
}

export type CreateRecordRequest = {
  path: ProjectPath;
  body: RecordContent & ReviewFlags & { captureId?: UUID | null };
};
export type CreateRecordResponse = { data: RecordItem };

export type AcceptSuggestionsRequest = {
  path: CapturePath;
  headers: RetryHeaders;
  body: { items: (RecordContent & ReviewFlags & { suggestionId: UUID })[] };
};
export type AcceptSuggestionsResponse = { data: RecordItem[] };

export type UpdateRecordRequest = {
  path: RecordPath;
  body: Partial<RecordContent> & ReviewFlags & { expectedVersion: number; taskDone?: boolean };
};
export type UpdateRecordResponse = { data: RecordItem };
export type DeleteRecordRequest = { path: RecordPath; query: { expectedVersion: number } };
export type DeleteRecordResponse = { data: { id: UUID } };

export type ReevaluateRecordRequest = { path: RecordPath; body: { expectedVersion: number } };
type ProposedChange =
  | { type: Exclude<RecordType, "unsorted">; topic?: string }
  | { topic: string; type?: Exclude<RecordType, "unsorted"> };
export type ReevaluateRecordResponse = {
  data: {
    recordId: UUID;
    baseVersion: number;
    suggestion: (ProposedChange & { reason: string; sourceRecordIds: UUID[] }) | null;
  };
};

// Issue #4 organizations are single-Capture historical runs in the v2 API.
export type TopicChoice = { kind: "unassigned" } | { kind: "existing"; topicId: UUID }
  | { kind: "candidate"; name: string };
export type CaptureProposal = {
  id: UUID; projectId: UUID; captureId: UUID; kind: "create"; createdAt: Timestamp;
  version: number; catalogVersion: number; status: "pending" | "accepted" | "rejected";
  typeLocked: boolean; reason: string; evidence: {source: { kind: "capture"; id: UUID }; recordVersion: null; excerpt: string}[];
  after: Omit<RecordContent, "topic"> & { topic: TopicChoice };
};
export type ReviewCaptureRequest = { path: ProjectPath & {runId: UUID}; headers: RetryHeaders;
  body: { expectedCatalogVersion: number; items: ({proposalId: UUID; expectedVersion: number} & (
    | {action: "reject"} | ({action: "accept"; fields: Omit<RecordContent, "topic"> & {topicId: UUID | null}} & ReviewFlags)
  ))[] } };
export type ReviewCaptureResponse = {data: { proposalId: UUID; status: "accepted" | "rejected"; recordId: UUID | null }[]};
export type ListCaptureProposalsResponse = Page<CaptureProposal>;

export type Topic = { id: UUID; projectId: UUID; name: string; version: number };
export type Catalog = { version: number; maxActive: number; topics: Topic[] };
export type CreateTopic = { name: string; expectedCatalogVersion: number };
export type RenameTopic = CreateTopic & { expectedVersion: number };
export type MergePair = { destinationId: UUID };
export type MergePreview = MergePair & { sourceId: UUID; affectedRecords: number; expectedCatalogVersion: number; previewToken: string };
export type ConfirmMerge = MergePair & { expectedCatalogVersion: number; previewToken: string; confirm: true };
export type MapLegacy = { legacyLabel: string; topicId: UUID; expectedCatalogVersion: number };
export type LegacyLabel = { label: string; recordCount: number };
export type ListLegacyLabelsResponse = Page<LegacyLabel>;

export type EntityRef = { kind: "capture" | "record"; id: UUID };
export type Scope = { mode: "new" | "all" } | { mode: "selected"; targets: EntityRef[] };
export type StartRun = { scope: Scope; includeRecordContext: boolean };
export type Target = { ref: EntityRef; baseVersion: number | null;
  outcome: "pending" | "proposed" | "empty" | "reused" | "stale" | "deleted" };
export type Run = { id: UUID; projectId: UUID; mode: Scope["mode"]; includeRecordContext: boolean;
  createdAt: Timestamp; version: number; generation: "queued" | "running" | "failed" | "finished";
  totalTargets: number; completedTargets: number; pendingProposals: number;
  lastError: "aiUnavailable" | "invalidAiOutput" | "rateLimited" | null };
export type OverviewRecord = RecordItem & {topicId: UUID | null};
export type Evidence = {source: EntityRef; recordVersion: number | null; excerpt: string};
export type UpdateProposal = Omit<CaptureProposal,"kind"|"captureId"|"evidence"|"status"> & {
  kind: "update"; recordId: UUID; baseVersion: number; before: OverviewRecord; evidence: Evidence[];
  status: CaptureProposal["status"] | "stale";
};
export type Proposal = CaptureProposal | UpdateProposal;
export type Review = ReviewCaptureRequest["body"];
export type RunPage<T> = Page<T>;

export type ListOverviewResponse = Page<OverviewRecord>;
export type Grouping = "type" | "topic";
export type Summary = {
  id: UUID;
  createdAt: Timestamp;
  stale: boolean;
  coverage: { considered: number; eligible: number };
  claims: { text: string; evidence: Evidence[] }[];
};

export type Reevaluate = {expectedVersion: number};
export type ReevaluateResult = {recordId: UUID; baseVersion: number; runId: UUID; proposalId: UUID | null};
