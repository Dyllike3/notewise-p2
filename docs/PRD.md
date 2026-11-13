# NoteWise P2 — Living Knowledge Workspace

**Submission deadline — Sunday, November 15, 2026.** This is the product target. The [API contract](API-CONTRACT.md) distinguishes available interfaces from planned ones.

A student can collect messy lecture notes, references and team decisions over several days, then organize the whole Project as their understanding changes. The original wording stays available. The owner decides how accepted knowledge changes.

## Workspace

- Each signed-in user can create, list, rename and delete their own Projects. Confirm Project deletion and explain that its contents will be removed. Verify ownership even on direct links.
- Quick Capture saves free-form text first. Auto Detect lets the classifier choose a Type. Preferred Type is advisory. Locked Type preserves the selected Type and yields one grounded initial proposal covering the full Capture. On save failure retain the draft. On AI failure offer retry or manual Record creation linked to the saved Capture. Standalone manual Records can have no Capture.
- Accepted Records have exactly one Type from `idea`, `question`, `decision`, `task`, `reference` and `unsorted`. Topic describes the subject independently. A Reference can be Unassigned.
- Each Project starts with an empty Topic catalog. Default maximum is four active, user-approved primary Topics. Unassigned represents no Topic and occupies no slot. AI must try the existing catalog first. It may suggest a flat label for review when no Topic fits. Only the user can approve a new Topic, rename one or confirm merging one into another. Merging changes Topic assignments and preserves every Record.

## What organization may change

| Owner action | Modification scope available for review | Context scope |
|---|---|---|
| Organize New | Saved Captures without a successful first organization, including previous failures. A successful empty result counts as processed. | Owner can include relevant accepted Records from this Project. |
| Organize Selected | Explicitly selected Captures and/or accepted Records. Only selected Records are eligible for proposed edits. | Eligible evidence can include other same-Project Records. |
| Reorganize All | Snapshot of all saved Captures and accepted Records, including older Records. Show counts and ask for confirmation before starting. | Same-Project evidence and catalog, read in bounded batches. |

Reading a Record as evidence grants no permission to edit it. Later arrivals belong to a later run. A previously organized Capture contributes its saved result and evidence. To reconsider an accepted Record, include that Record in the modification scope. Reorganize All can suggest new classifications or text changes for older Records. Each edit requires review against its original version.

## Review and recovery

The server owns the run, target list, progress and proposals. A person starts work and can resume interrupted batches. History and Review reopen from saved data after tab switching, refresh, sign-out/sign-in by the same owner or browser reopening. Opening these views never triggers paid work.

Show each proposed creation or update with its source excerpt, reason and destination. For an update show the existing and proposed values. Users can edit, accept or reject individual proposals, accept a selection or keep only the raw Capture. Skipping leaves an item pending. Rejection is a saved decision in v2. Unsaved form edits are distinct from saved proposals. Applying a stale change requires a fresh review. AI cannot directly mutate accepted Records.

A Capture can yield zero through six grounded suggestions. Reject unsupported claims. “Maybe use PostgreSQL” is an Idea in Auto mode. “We decided to use PostgreSQL” may yield a Decision requiring human confirmation. For a tentative statement locked as Decision, show the original and require the user to affirm they are making the decision now. Ideas alone cannot produce synthetic Tasks or Questions. Mixed unlocked text can split. Mixed text locked as Idea stays one Idea.

## Overview, Summary and re-evaluation

The Overview includes all accepted Records across the Project. Group by Type or by Topic, including Unassigned. Search, filter, edit and mark Tasks done without changing the original Capture. Preserve links from Records to their sources.

Project Summary synthesizes evidence across multiple saved Captures or accepted Records. Show verifiable citations, coverage and freshness. Explain when there is insufficient evidence. Refresh is a separate explicit action that can replace only the saved Summary. A failed refresh preserves the last successful Summary.

Manual Re-evaluate addresses one accepted Record with unresolved Type or Topic. Use up to eight recent accepted Records from the same Project and owner as context. Return a grounded suggestion or no change. Preserve locked Types. Applying a suggestion requires explicit confirmation, a current Record version and an approved Topic for any new assignment.

## Acceptance demo

1. Save two related Captures. Organize New, close the browser, then reopen saved proposals. Confirm the provider call count is unchanged. Accept a Reference with Unassigned Topic and leave another proposal pending.
2. Approve a primary Topic. Group accepted Records both ways. Verify one Record appears once in either view. Merge two approved Topics after preview and verify both Records and source links survive.
3. Organize Selected with one Capture and one Record. Use an unselected Record as evidence. Verify it cannot receive a patch. Reorganize All, then edit an older Record manually before accepting its proposed update. Verify the conflict preserves the manual edit.
4. Read a cited Summary, refresh it, and compare Record versions and classification before and after. Retry a failed batch and a lost acceptance acknowledgement without duplicating Records.
5. Re-evaluate an unresolved Record after new evidence arrives. Switch users and verify direct links, lists, proposals, context and citations do not disclose the previous user's data.

## Outside the MVP

PDF/OCR ingestion, embeddings, RAG, nested Topics, autonomous background organization, automatic Record merging, chat, cross-Project retrieval and shared multiuser Projects are outside scope.
