# NoteWise P2 API contract

Issue #4 implements the v1 Project collection/item, Capture collection and per-Capture organize routes. The six v1 Record, acceptance and re-evaluation operations below are specified for future implementation. [Shared TypeScript types](../src/types/api.ts) describe v1. The project-wide v2 extension at the end is proposed. Keep the two interfaces distinct in clients and published OpenAPI.

## Common HTTP rules

- All 13 operations below use the `/api/v1` prefix and require a verified same-origin Supabase session cookie. Supabase manages sign-up, sign-in, refresh and sign-out. Each handler derives identity from the verified session. Missing, expired or invalid session → 401. Mutating browser requests must pass a same-origin/CSRF check; a foreign origin → 403.
- Authorize every parent, child, suggestion and evidence reference on the server, with owner-scoped queries and RLS. An unknown UUID, another owner's UUID or a mismatched resource relationship → the same 404 and message. A collection is empty only for an accessible parent. Never take an owner ID, AI context or provenance from an untrusted body. Keep authenticated data out of shared caches.
- JSON uses camelCase. Requests with a body use `Content-Type: application/json`. A success is `{"data": ...}`; a list also has `nextCursor`. All responses, including DELETE success, have a JSON body. TypeScript request objects describe transport parts: substitute `path` into the URL, serialize `query` into the query string, send `headers` as HTTP headers, and serialize only `body` as JSON. An absent part means none. A cookie is implicit in every example.
- IDs are canonical hyphenated UUID strings. Timestamps are server-generated ISO 8601 UTC strings with a Z suffix. Record versions are positive integers starting at 1. Output objects include every declared required field, including nulls. On PATCH, omission preserves the value and null clears a nullable field. Reject unknown body fields, query parameters, repeated query keys, malformed JSON, invalid IDs/enums and unexpected bodies with 400. The server maps JSON fields to database columns internally.
- Text limits count Unicode code points. Preserve `rawText` exactly, including whitespace and line endings, but reject whitespace-only input. For human-authored names, titles, topics and descriptions, trim surrounding whitespace before validating. Nullable text uses null for absence; reject empty strings. Bodies must contain non-whitespace text. Render all text as plain text.
- All lists use keyset pagination: `limit` is a decimal integer 1–100 (default 25). Sort by `createdAt DESC, id DESC`. An opaque `cursor` resumes strictly after the last returned tuple in this order. Bind it to the authenticated owner, collection, parent and active filters; invalid or mismatched cursors → 400. Recheck ownership on every page. End or empty list → `nextCursor: null`. Cursor ordering is stable across title edits; refresh from page one for newer items.

## Models and limits

| Wire type | Fields and semantics |
|---|---|
| `Project` | `id`, `name` (1–120), `description` (null or 1–1000), `createdAt`, `updatedAt`. |
| `Capture` | `id`, `projectId`, immutable `rawText` (1–5000), `hintMode`, `typeHint` (nullable), `createdAt`. History returns the original input even after rejection, edits or AI errors. |
| `RecordType` | `idea`, `question`, `decision`, `task`, `reference`, `unsorted`. The UI label “Open Question” maps to `question`. |
| `HintMode` | `auto` has null typeHint; `prefer` and `locked` require a RecordType. Omitting both defaults to auto. Inconsistent combinations → 400. |
| Shared content | `type`, `topic` (null or 1–120), `title` (1–160), `body` (1–5000). Type and Topic are independent. “Unknown Topic” is the display for null. |
| `SuggestedRecord` | Shared content plus server-issued `id`, `captureId`, exact nonempty `sourceExcerpt` (≤5000), and `reason` (1–500). Each ID identifies one verified proposal for that capture. |
| `RecordItem` | Shared content plus `id`, `projectId`, nullable `captureId` and `sourceExcerpt`, `typeLocked`, `taskDone`, `version`, `createdAt`, `updatedAt`. Provenance survives edits. A standalone manual record has both provenance fields null. |
| `ApiError` | `error.code` is a stable machine-readable value, `error.message` is safe for display, and optional `error.field` identifies the failing input, e.g. `items[0].confirmDecision`. Branch on the code. Never include private input, provider output, tokens or database detail in errors. |

### Shared errors

Every operation can return 400 `validationError`, 401 `unauthenticated`, or 500 `internalError`. Every resource-scoped operation can return 404 `notFound`. All writes and AI POSTs can return 403 `forbiddenOrigin`. Endpoint entries identify additional failures.

| HTTP | Additional error codes | Client behavior |
|---|---|---|
| 409 | `idempotencyConflict`, `alreadyAccepted`, `staleVersion`, `ineligibleRecord` | Resolve the specific conflict before retrying. Refresh saved records for stale edits or duplicate approvals. |
| 429 | `rateLimited` | AI budget/rate limit. Respect `Retry-After` in seconds before retrying. |
| 502 | `invalidAiOutput` | Invalid, ungrounded or unsupported provider result. Keep the saved source; offer retry or manual entry. |
| 503 | `aiUnavailable` | AI timeout or unavailable provider. Retry the AI operation on the same resource. |

Example error bodies:

```json
{"error":{"code":"validationError","message":"Confirm the Decision before saving.","field":"items[0].confirmDecision"}}
```

```json
{"error":{"code":"notFound","message":"Resource not found."}}
```

## Save, organize, review

1. Create the Capture and wait for the committed response. If saving fails or the response is lost, keep the local draft. Retry with the same key. Show “Capture saved” only after success.
2. Organize by saved capture ID. Validate the entire provider result before offering it for review. Each excerpt must be an exact substring of the original, and each claim must be supported by it. A successful empty array is a review outcome. Malformed or ungrounded output is an error. Never manufacture categories to fill the array.
3. In auto/prefer mode, return 0–6 grounded proposals. A preference may be overridden with a reason. A successful first locked organization returns one proposal of the selected type covering the complete input, even for mixed text. Its body and excerpt preserve the full original. When the provider fails, the user can retry or create a manual record. A locked result never silently changes type.
4. A proposal stays separate from accepted records. Draft policy: retain one successful organization result per capture (including a successful empty result); concurrent successful calls converge on the same proposal IDs. Failed attempts do not replace a successful result. Further organize calls return outstanding proposals from that result; after approval, an empty array is valid even for a locked capture. Rejection is local deselection. “Keep raw capture only” makes no acceptance request. Dismissed, unaccepted items may reappear when review is reopened.
5. Accept only explicitly selected items. Allow human edits to type, topic, title and body; copy the excerpt and origin from the verified server proposal. For any resulting Decision on creation or approval, require `confirmDecision: true` after an explicit user action. For manual updates require it when changing into Decision. Without explicit evidence, AI classifies “Maybe use PostgreSQL” as Idea in auto mode. “We decided to use PostgreSQL” can be proposed as Decision. For a user-locked tentative Decision, preserve the selected type, show the exact tentative wording, and ask the user to affirm that they are **now making the decision**. The confirmation supplies the human decision; the AI must never rewrite the source as evidence that a decision was made earlier.
6. An item from a locked capture inherits `typeLocked: true`. An explicit human unlock sends `unlockType: true`; this can accompany a human type edit. Without it, changing a locked type → 400. Unlock affects only the record being saved. Omit `unlockType` for unlocked items and `confirmDecision` where confirmation is inapplicable. Keep pending edits on save failure. Scope async UI results to their capture, record version and active request so late responses cannot replace newer work.

### Retries and database guarantees

Only two operations use `Idempotency-Key`: create Capture and accept suggestions. Generate a UUID per deliberate submission; retain it with the pending body across timeouts, double-clicks and reconnects. Retry the same body with the same key. Intentional new submissions get a fresh key. Compare validated payloads after defaults, ignoring JSON object key order and preserving array order and exact raw text.

Scope the key to owner + operation + parent ID. Enforce uniqueness in the database and atomically store the request fingerprint, status and success response with the write. Concurrent identical requests yield one write and the same original success response (including IDs and status). Reusing a successful key with a different body → 409 idempotencyConflict. Rolled-back attempts leave no successful receipt. Retain receipts for the lifetime of the parent; authorize the parent before any replay. A replay acknowledges the original operation; reload lists for subsequent edits or deletions.

For approval, also enforce one successful acceptance per server suggestion ID, across keys and concurrent batches. Keep the consumed ID for the capture lifetime even if the record is later deleted. On a fresh key, any consumed item → 409 alreadyAccepted and zero writes for the entire batch. Check replay first. Network failure is an unknown outcome: retry with the original key before reporting success. Other creation POSTs have no replay guarantee; reconcile against the list before resubmitting. Retry organization on the saved capture ID without submitting another capture.

## Endpoint reference

Each example is independent. Request examples show the TypeScript transport object; the HTTP path and response status appear above each pair. Common HTTP and error rules apply to every entry.

### GET /api/v1/projects

List the session owner's projects. Optional query: limit, cursor. No body.

Request · `ListProjectsRequest`

```json
{
  "query": {
    "limit": 25
  }
}
```

200 · `ListProjectsResponse`

```json
{
  "data": [
    {
      "id": "00000000-0000-4000-8000-000000000001",
      "name": "AI Coding Class",
      "description": null,
      "createdAt": "2026-11-11T18:00:00.000Z",
      "updatedAt": "2026-11-11T18:00:00.000Z"
    }
  ],
  "nextCursor": null
}
```

### POST /api/v1/projects

Body requires name; description defaults to null. No query. Assign ownership and timestamps on the server.

Request · `CreateProjectRequest`

```json
{
  "body": {
    "name": "AI Coding Class"
  }
}
```

201 · `CreateProjectResponse`

```json
{
  "data": {
    "id": "00000000-0000-4000-8000-000000000001",
    "name": "AI Coding Class",
    "description": null,
    "createdAt": "2026-11-11T18:00:00.000Z",
    "updatedAt": "2026-11-11T18:00:00.000Z"
  }
}
```

### PATCH /api/v1/projects/{projectId}

Body accepts name and description; require at least one. No query. Omitted fields retain their values. Return the updated project.

Request · `UpdateProjectRequest`

```json
{
  "path": {
    "projectId": "00000000-0000-4000-8000-000000000001"
  },
  "body": {
    "description": "Lecture notes and decisions."
  }
}
```

200 · `UpdateProjectResponse`

```json
{
  "data": {
    "id": "00000000-0000-4000-8000-000000000001",
    "name": "AI Coding Class",
    "description": "Lecture notes and decisions.",
    "createdAt": "2026-11-11T18:00:00.000Z",
    "updatedAt": "2026-11-11T18:05:00.000Z"
  }
}
```

### DELETE /api/v1/projects/{projectId}

Require the UI's explicit user confirmation, then send the query confirm=true. Missing or false → 400. No body. Delete the project, its captures, proposals, receipts and records atomically. Cancel sends no request. A subsequent delete returns 404.

Request · `DeleteProjectRequest`

```json
{
  "path": {
    "projectId": "00000000-0000-4000-8000-000000000001"
  },
  "query": {
    "confirm": true
  }
}
```

200 · `DeleteProjectResponse`

```json
{
  "data": {
    "id": "00000000-0000-4000-8000-000000000001"
  }
}
```

### GET /api/v1/projects/{projectId}/captures

Return original captures from this owned project, including captures whose organization failed. Optional query: limit, cursor. No body.

Request · `ListCapturesRequest`

```json
{
  "path": {
    "projectId": "00000000-0000-4000-8000-000000000001"
  },
  "query": {
    "limit": 25
  }
}
```

200 · `ListCapturesResponse`

```json
{
  "data": [
    {
      "id": "00000000-0000-4000-8000-000000000002",
      "projectId": "00000000-0000-4000-8000-000000000001",
      "rawText": "The lecture covered context windows.",
      "hintMode": "prefer",
      "typeHint": "reference",
      "createdAt": "2026-11-11T18:00:00.000Z"
    }
  ],
  "nextCursor": null
}
```

### POST /api/v1/projects/{projectId}/captures

Require an Idempotency-Key header and a body containing rawText. Optional hintMode and typeHint must satisfy the hint rules. No query. Commit the immutable capture before responding; this operation never calls AI. A mismatched replay returns 409 idempotencyConflict.

Request · `CreateCaptureRequest`

```json
{
  "path": {
    "projectId": "00000000-0000-4000-8000-000000000001"
  },
  "headers": {
    "Idempotency-Key": "00000000-0000-4000-8000-000000000006"
  },
  "body": {
    "rawText": "The lecture covered context windows.",
    "hintMode": "prefer",
    "typeHint": "reference"
  }
}
```

201 · `CreateCaptureResponse`

```json
{
  "data": {
    "id": "00000000-0000-4000-8000-000000000002",
    "projectId": "00000000-0000-4000-8000-000000000001",
    "rawText": "The lecture covered context windows.",
    "hintMode": "prefer",
    "typeHint": "reference",
    "createdAt": "2026-11-11T18:00:00.000Z"
  }
}
```

### POST /api/v1/captures/{captureId}/organize

No query or body. Use the stored source and hints. Any context used must be authorized for this capture's project and owner. Return outstanding server-verified suggestions; write no accepted records. Empty success: `{"data":{"suggestions":[]}}`. AI errors: 429, 502, 503. Keep the capture available through the history endpoint.

Request · `OrganizeCaptureRequest`

```json
{
  "path": {
    "captureId": "00000000-0000-4000-8000-000000000002"
  }
}
```

200 · `OrganizeCaptureResponse`

```json
{
  "data": {
    "suggestions": [
      {
        "id": "00000000-0000-4000-8000-000000000003",
        "captureId": "00000000-0000-4000-8000-000000000002",
        "type": "reference",
        "topic": null,
        "title": "Context windows",
        "body": "The lecture covered context windows.",
        "sourceExcerpt": "The lecture covered context windows.",
        "reason": "The capture describes lecture material."
      }
    ]
  }
}
```

### POST /api/v1/captures/{captureId}/accept

Require Idempotency-Key. No query. Send 1–6 distinct suggestion IDs with the final reviewed type, topic, title and body for each. Review flags follow the rules above. Reject duplicate IDs within a request with 400 and inaccessible or wrong-capture IDs with 404. Verify server provenance and validate every edit. Insert all selected records atomically, returning them in request order. Unselected proposals create nothing. Conflicts: 409 idempotencyConflict or alreadyAccepted.

Request · `AcceptSuggestionsRequest`

```json
{
  "path": {
    "captureId": "00000000-0000-4000-8000-000000000002"
  },
  "headers": {
    "Idempotency-Key": "00000000-0000-4000-8000-000000000007"
  },
  "body": {
    "items": [
      {
        "suggestionId": "00000000-0000-4000-8000-000000000003",
        "type": "reference",
        "topic": null,
        "title": "Context windows",
        "body": "The lecture covered context windows."
      }
    ]
  }
}
```

201 · `AcceptSuggestionsResponse`

```json
{
  "data": [
    {
      "id": "00000000-0000-4000-8000-000000000004",
      "projectId": "00000000-0000-4000-8000-000000000001",
      "captureId": "00000000-0000-4000-8000-000000000002",
      "type": "reference",
      "topic": null,
      "title": "Context windows",
      "body": "The lecture covered context windows.",
      "sourceExcerpt": "The lecture covered context windows.",
      "typeLocked": false,
      "taskDone": false,
      "version": 1,
      "createdAt": "2026-11-11T18:00:00.000Z",
      "updatedAt": "2026-11-11T18:00:00.000Z"
    }
  ]
}
```

### GET /api/v1/projects/{projectId}/records

Return accepted records only. No body. Optional query: limit, cursor, type, topic, unknownTopic=true, q (1–200). Combine filters with AND. Topic uses case-insensitive exact match; unknownTopic=true selects null. Supplying both → 400. Keyword q is a case-insensitive literal substring of title or body. No filters returns all accessible records in page order.

Request · `ListRecordsRequest`

```json
{
  "path": {
    "projectId": "00000000-0000-4000-8000-000000000001"
  },
  "query": {
    "type": "reference",
    "unknownTopic": true,
    "q": "context"
  }
}
```

200 · `ListRecordsResponse`

```json
{
  "data": [
    {
      "id": "00000000-0000-4000-8000-000000000004",
      "projectId": "00000000-0000-4000-8000-000000000001",
      "captureId": "00000000-0000-4000-8000-000000000002",
      "type": "reference",
      "topic": null,
      "title": "Context windows",
      "body": "The lecture covered context windows.",
      "sourceExcerpt": "The lecture covered context windows.",
      "typeLocked": false,
      "taskDone": false,
      "version": 1,
      "createdAt": "2026-11-11T18:00:00.000Z",
      "updatedAt": "2026-11-11T18:00:00.000Z"
    }
  ],
  "nextCursor": null
}
```

### POST /api/v1/projects/{projectId}/records

Explicit manual save, including AI-free recovery. Body requires all four shared content fields. Optional captureId defaults to null. For recovery from a capture, send its ID: verify ownership and project, preserve the link, and copy rawText as the source excerpt. Standalone records use null provenance. Apply locked-type and Decision rules. Initial taskDone=false and version=1. No query.

Request · `CreateRecordRequest`

```json
{
  "path": {
    "projectId": "00000000-0000-4000-8000-000000000001"
  },
  "body": {
    "type": "reference",
    "topic": null,
    "title": "Context windows",
    "body": "The lecture covered context windows.",
    "captureId": "00000000-0000-4000-8000-000000000002"
  }
}
```

201 · `CreateRecordResponse`

```json
{
  "data": {
    "id": "00000000-0000-4000-8000-000000000005",
    "projectId": "00000000-0000-4000-8000-000000000001",
    "captureId": "00000000-0000-4000-8000-000000000002",
    "type": "reference",
    "topic": null,
    "title": "Context windows",
    "body": "The lecture covered context windows.",
    "sourceExcerpt": "The lecture covered context windows.",
    "typeLocked": false,
    "taskDone": false,
    "version": 1,
    "createdAt": "2026-11-11T18:00:00.000Z",
    "updatedAt": "2026-11-11T18:00:00.000Z"
  }
}
```

### PATCH /api/v1/records/{recordId}

Body requires expectedVersion plus at least one edit to type, topic, title, body, taskDone or an explicit unlock. No query. Apply the write only if the stored version still matches; atomically increment it and update updatedAt. Otherwise 409 staleVersion. taskDone is writable only for a resulting task; changing away from task resets it to false. Entering task starts false unless explicitly set. Preserve all provenance. To apply a re-evaluation use its baseVersion and only the fields the user approves.

Request · `UpdateRecordRequest`

```json
{
  "path": {
    "recordId": "00000000-0000-4000-8000-000000000004"
  },
  "body": {
    "expectedVersion": 1,
    "topic": "Language models"
  }
}
```

200 · `UpdateRecordResponse`

```json
{
  "data": {
    "id": "00000000-0000-4000-8000-000000000004",
    "projectId": "00000000-0000-4000-8000-000000000001",
    "captureId": "00000000-0000-4000-8000-000000000002",
    "type": "reference",
    "topic": "Language models",
    "title": "Context windows",
    "body": "The lecture covered context windows.",
    "sourceExcerpt": "The lecture covered context windows.",
    "typeLocked": false,
    "taskDone": false,
    "version": 2,
    "createdAt": "2026-11-11T18:00:00.000Z",
    "updatedAt": "2026-11-11T18:05:00.000Z"
  }
}
```

### DELETE /api/v1/records/{recordId}

Require expectedVersion in the query (positive decimal integer). No body. Compare and delete atomically; a mismatched version returns 409 staleVersion. Preserve the capture, its history and any consumed proposal identity. A subsequent delete returns 404.

Request · `DeleteRecordRequest`

```json
{
  "path": {
    "recordId": "00000000-0000-4000-8000-000000000004"
  },
  "query": {
    "expectedVersion": 1
  }
}
```

200 · `DeleteRecordResponse`

```json
{
  "data": {
    "id": "00000000-0000-4000-8000-000000000004"
  }
}
```

### POST /api/v1/records/{recordId}/re-evaluate

Explicit user request. Body requires expectedVersion. No query. Only unsorted type or null topic is eligible; an already resolved record returns 409 ineligibleRecord. Check version at entry and before returning; mismatch → 409 staleVersion. Read the target plus at most eight other recent accepted records, same owner and project, newest createdAt first with id descending as tie-breaker. The client cannot supply context IDs. Return only unresolved fields that have evidence; a locked type can never be proposed for change. A proposed Decision requires explicit decision evidence. Include a reason and only verified evidence IDs from the target/context set (1–9 distinct IDs). Do not change the saved record or its version. If evidence is insufficient or no eligible field can change, return suggestion:null with the same recordId and baseVersion. AI errors: 429, 502, 503.

Request · `ReevaluateRecordRequest`

```json
{
  "path": {
    "recordId": "00000000-0000-4000-8000-000000000004"
  },
  "body": {
    "expectedVersion": 1
  }
}
```

200 · `ReevaluateRecordResponse`

```json
{
  "data": {
    "recordId": "00000000-0000-4000-8000-000000000004",
    "baseVersion": 1,
    "suggestion": {
      "topic": "Language models",
      "reason": "A later accepted lecture record identifies the topic of context windows.",
      "sourceRecordIds": [
        "00000000-0000-4000-8000-000000000008"
      ]
    }
  }
}
```

## Frontend and backend acceptance cases

| Scenario | Observable result |
|---|---|
| Lecture reference with unknown topic | `type: "reference"` and `topic: null` survive review, list filters and reload. |
| Only ideas; mixed ideas and questions; same text with locked Idea | Only grounded ideas in the first case, a split is allowed in the second, exactly one locked Idea on first successful organization in the third. |
| Auto or preferred Decision with only “Maybe”; explicit decision language; user-locked tentative Decision | First case stays tentative; explicit decision language can yield a proposal; locked tentative Decision requires the separate human affirmation before save. |
| Zero results, timeout or bad excerpt | Empty success or the applicable AI error; history still contains the original capture and there are zero new accepted records. |
| Two users, or mismatched capture and project | Lists, writes, proposal IDs and re-evaluation evidence stay within the authorized scope. Foreign IDs produce the same error as missing ones. |
| Lost capture/approval response; overlapping batches | Same-key retry recovers the original result. A different key cannot accept the same proposal again. No partial batch success. |
| New context suggests a topic; a user edits the target before approval | Re-evaluation alone leaves the original record intact. Applying the old baseVersion returns 409; reload the record and request a fresh proposal if still eligible. |
| User rejects everything, deletes a record or deletes the project | Rejection saves no records. Deleting one record retains its source capture. Confirmed project deletion removes its contents. |

## Project-wide v2 extension (proposed)

Paths below are relative to `/api/v2/projects/{projectId}`. Keep every v1 path, status, success shape, free-text Topic projection and replay rule above. All v2 operations inherit the v1 cookie, CSRF, private cache, ownership, validation and error rules. A GET never calls the model. Use a GET to reopen Review, even though the legacy organize POST can reuse a saved result.

### Proposed TypeScript wire types

Use the existing v1 primitives. These declarations describe the planned client interface. All IDs and timestamps use v1 formats. Versions are positive integers issued by the server.

```ts
import type { UUID, Timestamp, RecordItem, RecordType } from "../src/types/api";

type One<T> = { data: T };
type Page<T> = { data: T[]; nextCursor: string | null };
type Paging = { cursor?: string; limit?: number };
type Topic = { id: UUID; projectId: UUID; name: string; version: number };
type Catalog = { version: number; maxActive: number; topics: Topic[] };
type TopicChoice = { kind: "unassigned" } | { kind: "existing"; topicId: UUID }
  | { kind: "candidate"; name: string };
type OverviewRecord = RecordItem & { topicId: UUID | null };
type EntityRef = { kind: "capture" | "record"; id: UUID };
type Evidence = { source: EntityRef; recordVersion: number | null; excerpt: string };
type Scope = { mode: "new" | "all" } | { mode: "selected"; targets: EntityRef[] };
type StartRun = { scope: Scope; includeRecordContext: boolean };
type Target = { ref: EntityRef; baseVersion: number | null;
  outcome: "pending" | "proposed" | "empty" | "reused" | "stale" | "deleted" };
type Run = { id: UUID; projectId: UUID; mode: Scope["mode"]; includeRecordContext: boolean;
  createdAt: Timestamp; version: number; generation: "queued" | "running" | "failed" | "finished";
  totalTargets: number; completedTargets: number; pendingProposals: number;
  lastError: "aiUnavailable" | "invalidAiOutput" | "rateLimited" | null };
type Fields = Pick<RecordItem, "title" | "body" | "type">;
type Base = { id: UUID; projectId: UUID; createdAt: Timestamp; version: number;
  catalogVersion: number; reason: string; evidence: Evidence[];
  status: "pending" | "accepted" | "rejected" | "stale"; typeLocked: boolean };
type Proposal = Base & (
  | { kind: "create"; captureId: UUID; after: Fields & { topic: TopicChoice } }
  | { kind: "update"; recordId: UUID; baseVersion: number; before: OverviewRecord;
      after: Fields & { topic: TopicChoice } });
type ReviewItem = { proposalId: UUID; expectedVersion: number } & (
  | { action: "reject" }
  | { action: "accept"; fields: Fields & { topicId: UUID | null };
      confirmDecision?: true; unlockType?: true });
type Review = { expectedCatalogVersion: number; items: ReviewItem[] };
type ReviewResult = { proposalId: UUID; status: "accepted" | "rejected"; recordId: UUID | null };
type CreateTopic = { name: string; expectedCatalogVersion: number };
type RenameTopic = CreateTopic & { expectedVersion: number };
type MergePair = { destinationId: UUID };
type MergePreview = MergePair & { sourceId: UUID; affectedRecords: number;
  expectedCatalogVersion: number; previewToken: string };
type ConfirmMerge = MergePair & { expectedCatalogVersion: number; previewToken: string; confirm: true };
type MapLegacy = { legacyLabel: string; topicId: UUID; expectedCatalogVersion: number };
type LegacyLabel = { label: string; recordCount: number };
type Summary = { id: UUID; createdAt: Timestamp; stale: boolean;
  coverage: { considered: number; eligible: number };
  claims: { text: string; evidence: Evidence[] }[] };
type Grouping = "type" | "topic";
type Reevaluate = { expectedVersion: number };
type ReevaluateResult = { recordId: UUID; baseVersion: number; runId: UUID;
  proposalId: UUID | null };
```

### Operations

| Method and relative URL | Query or JSON body | Success |
|---|---|---|
| GET `/topics` | None | 200 `One<Catalog>` |
| POST `/topics` | `CreateTopic` | 201 `One<Catalog>`. Approve a primary Topic. |
| PATCH `/topics/{topicId}` | `RenameTopic` | 200 `One<Catalog>` |
| GET `/topics/{topicId}/merge-preview` | `MergePair` query | 200 `One<MergePreview>` |
| POST `/topics/{topicId}/merge` | `ConfirmMerge` | 200 `One<Catalog>` |
| GET `/legacy-topic-labels` | `Paging` query | 200 `Page<LegacyLabel>` |
| POST `/legacy-topic-labels/map` | `MapLegacy` | 200 `One<{mappedRecords: number}>` |
| POST `/runs` | `StartRun` | 201 `One<Run>`. Freeze targets without calling the provider. |
| GET `/runs` | `Paging` query | 200 `Page<Run>` including historical single-Capture runs |
| GET `/runs/{runId}` | None | 200 `One<Run>` |
| GET `/runs/{runId}/targets` | `Paging` query | 200 `Page<Target>` |
| POST `/runs/{runId}/advance` | `{expectedVersion: number}` | 200 `One<Run>` after one checkpoint or if already finished |
| GET `/runs/{runId}/proposals` | `Paging` query with optional `status` from `Proposal` | 200 `Page<Proposal>` |
| POST `/runs/{runId}/review` | `Review` | 200 `One<ReviewResult[]>` in request order |
| POST `/records/{recordId}/re-evaluate` | `Reevaluate` | 200 `One<ReevaluateResult>`. Explicit paid request, persists the proposal or empty outcome. |
| GET `/overview` | `Paging` query plus required `groupBy: Grouping` | 200 `Page<OverviewRecord>` |
| GET `/summary` | None | 200 `One<Summary \| null>` |
| POST `/summary/refresh` | No body | 200 `One<Summary>`, possibly with empty claims |

### Mutation and read semantics

**Retries and errors.** Require a UUID `Idempotency-Key` on every v2 mutation. Scope receipts to owner, Project, operation and path parent. Compare normalized bodies, replay the same status and object on identical successful requests and return 409 `idempotencyConflict` for changed payloads. Check authorization before replay, then receipts before version checks. Retain receipts for the parent lifetime. Concurrent in-flight calls can return 409 `operationInProgress` with `Retry-After`. Serialize conflicting operations. Use the shared v1 error envelope and 400/401/403/404/429/502/503/500 meanings. Additional v2-only 409 codes are `topicLimit`, `topicNameConflict` and `operationInProgress`. Version, outdated evidence, preview and catalog conflicts return 409 `staleVersion`. Previously consumed acceptance returns 409 `alreadyAccepted`. Never accept ownership, generated evidence, arbitrary context, or replacement scope from clients.

**Catalog.** List active Topics by normalized name then ID. Default `maxActive` is four. Unassigned is null, outside the count. Compare trimmed names case-insensitively within each Project. Use 1–120 Unicode code points and reserve the Unassigned display label. Enforce cap, unique names and expected versions under lock. AI tries an existing ID first, then Unassigned or a candidate label. Candidates occupy no slot. To use a candidate, explicitly approve the Topic, reload the catalog and select its ID. Rename preserves ID. Merge requires distinct active IDs and confirmation of an owner-bound preview token covering both versions and the affected Record ID/version set. Changed membership invalidates the preview. Atomically reassign Records, update v1 projections and Record versions, retire the source and increment catalog revision. Preserve Record identity and Capture evidence.

**Legacy mapping.** List unmatched non-null historical Record labels grouped by exact text, sorted by label with a cursor bound to that order. Mapping explicitly assigns the currently matching, unassigned Records in one transaction. Lock/recheck the predicate so concurrent manual assignments survive. Increment affected Record versions. For `OverviewRecord` the `topic` field keeps the v1 projection, including legacy text when `topicId` is null. Use `topicId` for grouping. The [migration plan](ARCHITECTURE.md) covers historical proposals, dual writes and rollback.

**Scope and progress.** New freezes all Captures without a successful organization marker. Selected requires 1–100 unique typed references. Empty/duplicate lists give 400. A foreign or mismatched target rejects the entire request with 404. All snapshots all Captures and accepted Records including older ones. Require affirmative user confirmation in the UI. Optional context adds up to eight same-Project accepted Records per batch and never expands targets. A Capture reuses its canonical first set of create proposals, including empty and consumed results. A targeted Record can yield an update against its snapshotted version. A context-only Record cannot be patched. Return targets in frozen ordinal order, with cursor bound to the run. Limit each batch to eight targets and a configured maximum token count.

Start queued, or finished for zero targets. Advance moves queued/failed → running → running or finished. A provider error records failed. Increment run version on generation state/checkpoint changes. Fetch current state before explicitly retrying a failed checkpoint with a fresh key and version. On a lost acknowledgement first replay the original request. Fence expired leases and discard late results. Completed counts include reused, empty, stale and deleted targets. Earlier checkpoints stay available through failure. Generation completion and pending review are independent. Closing the foreground client stops further dispatch. Reopening reads progress and proposals through GET.

**Review.** Submit 1–100 distinct items belonging to the run. Require displayed catalog revision, current selected Topic IDs, proposal versions and target Record base versions. If the catalog changed since generation, show the current choices for human reconfirmation. Capture create proposals cite the immutable Capture itself. Optional context can inform the choice among approved Topics but cannot supply missing facts. Changed or removed cited Record evidence makes a dependent update stale. Reject stale items at their current proposal version, or start a fresh review for the affected target. Accept or reject submitted items atomically. A conflicting item blocks the whole submission. Preserve status and identity across runs that reference the same Capture proposal. Close pending → accepted/rejected, or pending → stale → rejected. Accepted and rejected are terminal. `recordId` is null on rejection. Skipping sends no decision. v1 local deselection continues to leave a proposal outstanding. v2 rejection persists. The legacy organize response still projects its unaccepted set; a client trying the planned v1 acceptance for a v2-rejected item receives 409 `staleVersion`. All approval paths share the database consumption check.

Use v1 field limits, explicit Decision affirmation and human unlock rules. An accepted patch keeps immutable provenance, preserves untouched fields and increments the version. Clear `taskDone` when a confirmed retype leaves Task. Paginate pending and historical proposals separately using the status filter. Saved proposals and decisions survive browser restarts. Unsubmitted edits remain local.

**Manual re-evaluation.** The v2 action creates a selected, single-Record run and completes one bounded batch under the same mutation key. Only Unsorted Type or null controlled Topic ID is eligible. An already resolved target returns 409 `ineligibleRecord`. Check the expected version at entry and before publication. Read up to eight other recent accepted Records from this owner and Project. Propose only supported changes to unresolved fields. Keep locks intact and try approved Topics first. Store the result, even when empty (`proposalId: null`). Reopen through the run GETs and apply through explicit, versioned review. A provider failure must leave the Record unchanged. Keep the v1 re-evaluation operation and its free-text eligibility/response unchanged.

**Overview and Summary.** Page all accepted Records in v1 deterministic order for either grouping. Clients append pages into groups keyed by Type or approved Topic ID, including null. Summary GET returns null before first refresh. On refresh consider up to 32 recently created Captures/accepted Records (createdAt and ID descending, kind as tiebreaker), using bounded windows and input/output budgets. Report eligible and actually considered source counts. Count a Capture and its derived Records as one lineage toward the minimum of two independent lineages across cited claims. Return empty claims when insufficiently supported. Require an exact excerpt, authorized source ID and, for Records, source version on every claim. Recheck at publication. Preserve previous success on refresh failure. Mark outdated results stale, suppress claims with missing/changed evidence and reapply the minimum-evidence rule on retrieval. Summary refresh writes only its snapshot and receipt.

### Example exchanges

A selected-run request authorizes one Capture. Context can inform its result.

```json
{"scope":{"mode":"selected","targets":[{"kind":"capture","id":"c0fba961-9b7b-4a82-99fc-8720d53bc747"}]},"includeRecordContext":true}
```

201 response before any provider work:

```json
{"data":{"id":"e2653ef3-d581-4871-915f-949082cba2a2","projectId":"44676954-2913-49aa-8ac6-8cccbb48c428","mode":"selected","includeRecordContext":true,"createdAt":"2026-11-13T12:00:00Z","version":1,"generation":"queued","totalTargets":1,"completedTargets":0,"pendingProposals":0,"lastError":null}}
```

An empty saved proposal page is a valid 200. Reopening repeats only the GET.

```json
{"data":[],"nextCursor":null}
```

A stale acceptance returns 409 with zero changes applied.

```json
{"error":{"code":"staleVersion","message":"This Record changed after the proposal was created. Reload to compare the current version."}}
```

### Items for engineering review

Confirm proposed endpoint names, numerical batch/selection limits, finite Summary coverage and frontend work packages with the teammate. Set provider budgets, quotas and timeouts for the deployment before enabling live calls. Benchmark the Summary window with multi-Capture Projects. Any change to a shipped v1 response requires separate compatibility review.
