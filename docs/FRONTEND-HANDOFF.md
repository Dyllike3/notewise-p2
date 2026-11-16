# Frontend handoff

Student B's five proposed PRs are independent work packages, pending the teammate's confirmation. Student A owns server contracts and integration. Each package can develop against its own typed fixtures at the client boundary and component harness. Each can merge with its integration gated on the corresponding real endpoint. Do not expose a production mock success, introduce a second API model or require another frontend PR to land first.

| PR | Deliverable and issue alignment | Client dependency and independent acceptance test |
|---|---|---|
| B1 | Project Overview, grouping and Record navigation (#7) | Read overview and catalog. Fixture with multiple pages, same-Type different-Topic Records and a legacy label. Switch grouping, append pages and verify all IDs appear once. |
| B2 | Run scope, progress and recovery (#8) | Start/list/get runs, list targets and advance. Inject a failed second batch. Reload, verify zero provider calls until explicit Resume, and show that a context-only Record is excluded from targets. |
| B3 | Persistent Review and Topic controls (#6, #8) | Read proposals/catalog, review, create/rename/preview/merge and legacy mapping. Compare an old Record patch, confirm a locked Decision, test stale acceptance and retain pending choices on request failure. |
| B4 | Summary, citations and user-facing workflow documentation (#11, #12) | Read/refresh Summary. Use fixtures for partial coverage, unknown sources, stale and insufficient evidence. Verify opening Summary sends only GET, refresh never calls approval and every displayed claim links to evidence. |
| B5 | Keyboard/mobile accessibility and journey tests (#10, #12) | Independently exercise current authenticated Capture/workspace surfaces. Add deterministic interaction scenarios for the new interfaces and run the integrated journey when real routes land. Cover focus return, status announcements and account switching. |

## Connect to the API

- Start with [API availability and operation types](API-CONTRACT.md) and the [screen flows](UI-FLOWS.md). v1 Project CRUD, Capture save/list and organize exist on the Issue #4 base. Issue #6 added persisted review and Record acceptance. Controlled Topics, Organization Runs, Overview and Summary are available after their migrations.
- Keep page components independent of transport. Send same-origin cookies, JSON and operation-specific idempotency keys. Parse the success/error envelope. Key reads by authenticated identity, Project, run, filters and cursor. Clear private state on sign-out. Ignore stale responses after navigation.
- For restoration call list runs → run detail → saved proposals. This also covers legacy organizations after migration. A new run snapshots scope. Advancing it can cost money. Neither navigation nor automatic data revalidation may advance a run or refresh a Summary.
- Show frozen targets separately from supporting context. In Review use the server-issued proposal ID, proposal version, current catalog version and current approved Topic ID. Send only changed user decisions through the review action. Handle 409 by preserving the draft and reloading evidence. A lost response requires same-key replay.
- Group by `topicId`, including null. Never promote a free-text label into the catalog or group it as an approved Topic. A merge requires a fresh server preview and explicit confirmation. A Summary read or refresh cannot initiate Record edits.
- Test direct navigation/reopening in an authenticated browser, two accounts, same-owner different Projects, double clicks, connection loss and keyboard/mobile operation. Distinguish mocked tests from real integration results in each PR.

## Delivery agreement

Before wiring real endpoints, A and B should review error examples, empty lists, stale conflicts, cap limits, DTO changes and fixture parity. Use RED → GREEN → REFACTOR evidence for behavior changes. Each contributor opens their own scoped PRs and the other partner provides genuine formal GitHub reviews. Record actual work and blockers only.

## Controlled Topic backend

The seven Topic and legacy-label operations in the [v2 API contract](API-CONTRACT.md) are implemented on this branch. Apply the controlled Topics migration before connecting the management UI. The [typed client](../src/api/topic-client.ts) covers listing, creation, rename, merge preview/confirmation, legacy-label pagination and explicit mapping. Topic management screens and grouped Overview remain frontend work.

- Use the current catalog version for every mutation and the individual Topic version for rename. Preserve the same key and body when retrying an unknown outcome. On a version conflict, reload before requesting another change.
- Display the preview's affected count, then send its token, destination, catalog version and explicit confirmation. A changed source Record invalidates the preview even if the catalog version stayed the same.
- Show legacy labels exactly as returned. A mapping updates matching Records and their v1 Topic text. It does not add a Topic or increment the catalog version. GET the next labels page using the returned cursor. An unmatched legacy label remains Unassigned in v2.

## Project-wide Organization Runs

The [run client](../src/api/run-client.ts) covers start, list, detail, targets, advance, proposals and review. Keep the active Project and Run IDs together. For example, a deterministic Selected fixture can use `{scope:{mode:"selected",targets:[{kind:"record",id:recordId}]},includeRecordContext:true}`. An empty New run returns `generation:"finished"`, zero targets and zero proposals.

Start freezes targets and their Record versions without calling AI. Confirm All in the UI. Advance one checkpoint per explicit foreground POST. A checkpoint handles one target, with at most eight same-Project context Records. Use the returned version for the next advance. Stop dispatching when the view closes. Reopening needs only list/detail/targets/proposals GETs, including for historical single-Capture runs. Pending review can coexist with failed or unfinished generation. For the first backend release, Record proposals cite the target body. If a proposed change cannot be supported by the target itself, the adapter returns no change or a recoverable validation error. Context-only Records never receive edits.

Keep one UUID and identical body per logical POST. Replay after a lost acknowledgement. On an in-progress conflict respect Retry-After, then GET current progress. A crashed checkpoint's lease expires after 75 seconds. A provider failure leaves the last committed checkpoint intact. Show the safe error, then resume explicitly with the current version and a fresh key. Never infer billing from a missing response.

Review by stable proposal ID. Show before/after for updates, target evidence and the original base version. Reload the catalog on a conflict and ask for human reconfirmation. Stale patches can be rejected at their current proposal version. Legacy free text remains intact when an update to another field keeps a null Topic ID. Authenticated browser wiring, progress controls and responsive Review screens remain Student B's work.

## Project Overview and Summary

Use [summaryClient](../src/api/summary-client.ts) for all three implemented routes under `/api/v2/projects/{projectId}`. Student B owns grouped rendering, citation navigation, refresh controls, responsive layout and accessibility.

- `overview(projectId, "type" | "topic", {limit, cursor})` sends GET `/overview`. Append the flat `data` pages into groups until `nextCursor` is null. Restart pagination on a grouping change. Use the six Type keys or the catalog's stable Topic IDs. A row with `{"topicId":null,"topic":"Legacy","captureId":null}` belongs to Unassigned, retains the legacy label and has no original Capture link. An empty Project returns `{"data":[],"nextCursor":null}`.
- `get(projectId)` sends GET `/summary`. Use this on open, refresh of the browser or return to the Project. Before first generation it returns `{"data":null}`. After a successful refresh, an empty `claims` array is a saved result. Show the actual `coverage.considered` and `coverage.eligible` counts. The bounded recent window can exclude older or longer sources.
- `refresh(projectId, key)` sends an explicit, bodyless POST `/summary/refresh`. Generate a UUID once per user action. Retry an unknown outcome with that key. A completed replay acknowledges the original snapshot. GET again for its current display. For `operationInProgress` wait for Retry-After, then GET. An abandoned worker lease expires after 75 seconds. For `staleVersion` reload before requesting another refresh. Generation errors preserve the last successful snapshot.
- `stale:true` means Project evidence has changed. A stale read drops claims with missing or changed citations and can return zero claims. Link each citation to its `source.kind` and `source.id` and display its exact excerpt. A raw Capture has `recordVersion:null`. A Record citation includes its version. A Capture and Records derived from it share a lineage.

Example saved Summary

```json
{
  "data": {
    "id": "cb8499ed-2642-4d92-9cef-a5090742c585",
    "createdAt": "2026-11-13T12:00:00.000000Z",
    "stale": false,
    "coverage": {
      "considered": 2,
      "eligible": 2
    },
    "claims": [
      {
        "text": "The project has both an idea and a question about “PostgreSQL”. Idea — “Maybe use PostgreSQL.” Question — “Will PostgreSQL fit?”",
        "evidence": [
          {
            "source": {
              "kind": "record",
              "id": "82ca5df4-7801-4ac2-8eed-d1cb58656732"
            },
            "recordVersion": 1,
            "excerpt": "Maybe use PostgreSQL."
          },
          {
            "source": {
              "kind": "record",
              "id": "931e2d7d-cc6b-4e53-bcb1-5fa47b4f3972"
            },
            "recordVersion": 2,
            "excerpt": "Will PostgreSQL fit?"
          }
        ]
      }
    ]
  }
}
```

## Manual Record re-evaluation (#9)

After the manual re-evaluation migration, call `runClient.reevaluate(projectId, recordId, {expectedVersion: record.version}, key)` only from the user's Re-evaluate action. The body and same-origin session go to `POST /api/v2/projects/{projectId}/records/{recordId}/re-evaluate`. Show the action for `type === "unsorted" || topicId === null`, including a Record with a legacy label and no approved Topic ID. A locked Type stays fixed.

- The response contains `{data:{recordId,baseVersion,runId,proposalId}}`. A null proposal ID means “No supported change.” Keep the current Record visible.
- Keep the UUID key with the pending action and reuse it with the same version after a timeout. Respect Retry-After on in-progress responses. A provider failure preserves the Record. Retry explicitly through the same Record operation. On staleVersion reload the Record, retain review edits locally, and require a new action if it remains eligible.
- Reopen with `runClient.get` and `runClient.proposals`. Show the before/after classification, reason and versioned evidence. Use `runClient.review` for explicit acceptance or rejection. Preserve title, body, locks and provenance in the confirmation. Reject stale proposals or request another re-evaluation. Saving a Capture or opening the screen must only perform the intended save or read.
- The loopback AI fixture returns no change for “Fragment.” For a proposed Topic use a target with body “Vector clocks track events.” and another accepted Record with body “Vector clocks order events.” assigned to the approved “Distributed systems” Topic. See `tests/e2e/reevaluation.spec.ts`. Student B owns the action, dialog, responsive states and citation navigation.
- The v1 POST under `/api/v1/records/{recordId}/re-evaluate` uses the legacy free-text eligibility and returns `suggestion` or null without a run ID or receipt key.
