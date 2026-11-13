# Workspace interaction flows

After sign-in, the Dashboard lists the owner's Projects. Create or rename with inline validation. Confirm before deleting a Project and its contents. Inside a Project keep Quick Capture, Capture History, Organize, Review and Overview reachable on desktop and mobile. Deep links must verify the signed-in owner. Group controls and changing tabs must preserve the active Project.

## Capture and start

1. Enter raw text and choose Auto Detect, Preferred Type or Locked Type. Explain how a preference differs from a lock. Save once. During submission keep the draft, disable duplicate submit and announce the result. Retry a lost acknowledgement with the same key.
2. Show the saved Capture in History even if AI is unavailable. Offer manual Record creation with a source link. Expose **Open saved review** separately from **Start organization**.
3. Choose Organize New, Organize Selected or Reorganize All. New includes unprocessed Captures. Selected lists the checked Captures and Records. All includes older accepted Records. Show target counts and a separate “Use relevant Records as context” control. Explain that a contextual Record is read-only. Require confirmation for All before dispatching paid work. Display frozen counts when the server returns the run.
4. Show completed/total targets, Run history and Review saved proposals. On failure distinguish save, generation and approval errors. Offer Resume on the existing run. Closing the page stops dispatching new batches. Opening History, a run, or a review link fetches saved data only.

## Persistent Review

| State | What the owner sees and can do |
|---|---|
| Queued or running | Announce meaningful progress without moving focus. Already published proposals are available. |
| Empty result | “No proposals for these targets.” Keep original Captures visible. Reopening an empty result costs no provider call. |
| Pending create | Show source, exact excerpt, reason, proposed Type, Topic, title and body. Links open the original. |
| Pending update | Identify the target Record. Compare current and proposed values side by side or stacked on mobile. Show supporting context separately. |
| Choosing a Topic | Offer approved Topics and Unassigned. Show a candidate label as a suggestion with a separate approval action. At the cap, choose an existing Topic, leave Unassigned, or open Topic management. |
| Applying | Let the owner edit, accept or reject each proposal or explicitly accept selected items. Keep the source immutable. Confirm Decisions and explicit unlocks. Show success after the server acknowledges. |
| Stale or failed | Retain local edits while the view is open. Explain the conflict and offer reload/compare. Replay an unknown acceptance outcome with its original key. |
| Returned later | Load saved pending, stale and decided proposals for the same owner from the run. Draft edits that were never submitted may need to be entered again. |

For “Maybe use PostgreSQL” locked as Decision, show the original phrase and an unchecked “I am making this decision now” control. Reading, skipping or rejecting a proposal creates no Record. Closing Review leaves pending proposals available.

## Overview and Topic management

Show all accepted Records. Switch “Group by Type” / “Group by Topic” without writing data. Load more into existing groups and label the partial list until all pages load. A Reference can appear under Unassigned. Keep existing search/filter, Task completion, manual edit and source navigation available as their APIs ship. Show unmatched legacy text as a migration hint alongside Unassigned.

List active Topics and slots used. Creating a Topic requires a deliberate approval. Rename keeps its ID. Merge previews source, destination and affected Record count, then requires a separate confirmation. On a stale preview request a new one. Restore focus to the initiating control after cancel. Owners can explicitly map historical labels to an approved Topic.

## Summary and single-Record re-evaluation

Opening Summary reads the last saved result. Show coverage, freshness and clickable citations next to each claim. Distinguish no saved Summary, insufficient evidence, stale result and failed refresh. **Refresh Summary** requests synthesis only. Keep the previous result on failure.

For an unresolved Record offer **Re-evaluate**. Show the proposal or “No supported change,” the reason and same-Project evidence. A user must apply a proposal against the current version. Locked Types stay fixed unless the user deliberately unlocks through editing.

## Accessible recovery

Use labeled inputs, keyboard-operable selectors, visible focus, live status announcements and scoped errors. On mobile stack before/after comparisons, keep source text reachable and avoid pointer-only selection. Confirmation dialogs trap focus and restore it on dismissal. Keep pending controls tied to their request and Project. Discard late view updates after account/Project changes and clear private state on sign-out.
