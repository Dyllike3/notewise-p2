# NoteWise P2 API contract · v1 draft

This draft describes the interface the frontend will call and the backend will implement. The TypeScript wire types are in `src/types/api.ts`. The source requirements are AGENTS.md, PROJECT-PLAN.md, docs/PRD.md, docs/ARCHITECTURE.md and docs/UI-FLOWS.md. The final section identifies draft choices for partner approval. OpenAPI publication follows implementation.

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

## Partner review before implementation

The two developers should freeze the following draft choices together. They are specified above so mocks and backend tests can already use the same examples.

- **Wire conventions.** Confirm the success/error envelopes, field limits, cursor pagination, search fields, deletion confirmation query and version checks. The architecture's 5000-character capture limit was illustrative.
- **Review lifetime.** Confirm one successful organization set per capture, stable proposal IDs, local rejection, replay retention until parent deletion, and atomic batch approval. The illustrative database schema needs durable proposal identity, consumed-ID uniqueness, replay receipts and a record version (or equivalent guarantees). No storage schema is prescribed here.
- **Locks and decisions.** General empty results and single-item locked organization both appear in the requirements. This draft uses exactly one on initial successful locked organization, and allows zero outstanding after acceptance. The user's locked-Decision clarification makes explicit human affirmation the source of a *new* decision when the input is tentative. Confirm the review wording and explicit per-record unlock behavior with both partners.
- **AI budgets.** The API exposes 429 with Retry-After; agree on numeric per-user quotas and provider timeouts before enabling live AI. They are deployment settings and do not change request shapes.
