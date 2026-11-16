# Persistent review and approved Topics

Open **Review saved proposals** from a Project workspace. Select an existing run, or use `/projects/:projectId/review?run=:runId`. Reopening only reads saved proposals, evidence, accepted Records and the approved Topic catalog; it never advances generation. Selecting a run updates the URL so reload restores that run. Unsaved edits stay in the mounted card across read retries and catalog conflicts; they are not persisted across navigation or page reload.

Each card compares its proposed values with exact source excerpts and, for Record updates, the versioned before snapshot. Accept/Edit/Reject submits one proposal with its current version and catalog version. Locked Type needs an explicit unlock; Decision needs a fresh human confirmation. A suggested Topic label remains Unassigned until an owner approves a Topic and deliberately selects its ID. Stale proposals can be rejected, but cannot be accepted. When versions change, reload evidence, preserve the draft, and require renewed review before acceptance.

Unresolved Records offer an explicit **Re-evaluate** action. This may call AI but cannot mutate accepted Records. A supported result links to its saved review; a successful empty result displays **No supported change**. Original Captures remain immutable.

**Manage approved Topics** supports the visible catalog cap, deliberate creation and versioned rename. Merge requires a read-only preview, exact source/destination pair, current catalog version, preview token and explicit confirmation. A changed catalog invalidates the preview. Mapping paged legacy labels requires choosing an existing approved Topic; it never approves a free-text label automatically.

Mutations use unique receipt keys. A lost acknowledgement freezes its original input and offers an explicit same-key retry. Known conflicts reload reads and require confirmation with a new key. Retry-After delays disable writes; timer expiry only reloads saved data. Receipt recovery is retained within the current mounted view; after closing it, inspect saved server state before another action.

## Validation boundaries

- Vitest covers read-only restoration, before/evidence display, locked Type and Decision, per-proposal review, stale rejection, lost acknowledgement, preserved conflict drafts, no-change re-evaluation, merge confirmation, legacy pagination/mapping and Topic cap/rename.
- `npm run test:review` runs actual authenticated Next.js pages in desktop/mobile Chromium with an ephemeral loopback JWT/JWKS fixture and explicitly intercepted browser API responses. This verifies UI behavior and layout, not the real database or API handlers.
- `tests/e2e/persistent-review-topics-ui.spec.ts` uses the normal disposable Supabase integration suite for saved-run review, immutable Capture and create/rename/merge flows. Local execution requires disposable Supabase; hosted CI runs it with the other E2E tests. No production mock switch was added.
