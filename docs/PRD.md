# NoteWise — PRD (Product Requirements Document, P2 MVP, 2026-11-10)

Status: proposed by Student A; must be reviewed by Student B. Deadline: Friday, November 13, 2026. Do not claim features implemented until verified.

## Product thesis
NoteWise is a **Living Project Workspace**, not a chat wrapper or traditional Notes app. Its value is incremental capture, typed/topic-tagged records, explicit human acceptance, source provenance, and later manual re-evaluation when new context appears.

## Personas and real use cases
- Student captures messy lecture notes over several days inside `AI Coding Class`.
- Student collects brainstorms, unresolved architecture questions and team decisions inside a software Project.
- Student adds meeting notes and eventually re-evaluates an older unknown topic using newer context.

## MVP Scope (MUST)
1. Secure sign-up, sign-in and sign-out; each user sees only own Projects.
2. Project CRUD: create, list, rename, delete with confirmation; each Project holds Captures and Records.
3. Quick Capture: input free-form plain text; optional Type Hint (Auto Detect, Preferred Type, Locked Type); save raw capture before AI work to avoid loss.
4. AI Organize: propose 0–6 atomic Records with Type, Topic, title, content and source excerpt. Suggestions remain unaccepted until review.
5. Review Before Save: edit, accept or reject each suggestion; only accepted records enter Workspace. Keep raw capture history regardless of whether suggestions are rejected.
6. Workspace: list and filter records by Type, Topic and keyword; manually edit record Type/Topic/content; allow manual record creation for non-AI fallback.
7. Manual Re-evaluate: for an Unsorted Record or any record with Unknown Topic, use recent same-Project context to suggest a new Type/Topic; require review before updating.
8. Professional responsive UI; loading/empty/error/retry states; protected documented API; PostgreSQL persistence; unit/integration/E2E testing, CI, preview and production deployment.

## Information model
**Type** describes information role, exactly one of:
- Idea: tentative proposal or possibility.
- Open Question: explicitly unresolved uncertainty.
- Decision: explicit choice made, never inferred from `maybe`.
- Task: actionable step; completion is separately tracked.
- Reference: facts, lecture notes, requirements, URLs or context.
- Unsorted: the role is unclear; user may keep it without invented classification.

**Topic** describes subject matter, independent of Type. It is an optional short plain-text field; null means Unknown Topic. No taxonomy maintenance or vector embedding in MVP.

A Record can be `Reference + Unknown Topic`, `Idea + Agent Design`, or `Unsorted + Authentication` when appropriate. 'Unsorted' is a Type, not merely a missing Topic.

## Quick Capture & Type Hint
Input has `raw_text`, `type_hint` (optional) and `hint_mode`:
- `auto`: AI chooses Type for every proposed item.
- `prefer`: user suggests a Type; AI may propose others with rationale.
- `locked`: user's Type is authoritative. For MVP, preserve capture as one suggestion of that Type; do not split mixed text into incorrectly typed items. User can manually split/change later.
If Type is not selected, use `auto`. Topic may be AI-suggested but user always approves it.

## Review Before Save semantics
1. `Capture` saves raw text immediately on submit (recoverable if API fails).
2. AI receives raw capture with hint and small same-Project context set.
3. AI response is validated as structured data. It may return an empty list; it cannot generate invented work merely to fill categories.
4. UI displays suggested cards with Type dropdown, Topic text input, title, content, source excerpt. User can Accept, Edit and Accept, or Reject each.
5. Only accepted reviewed Records are written to the persistent Workspace. Rejected suggestions never become Records. Raw capture remains in History.
6. AI errors never delete raw text; user can Retry or create a record manually.
7. Decision label requires explicit evidence in input and user confirmation in Review.

## Manual Re-evaluate
- An explicit button on Unsorted / Unknown Topic items.
- Read the selected item and a **bounded** set of up to 8 recent *accepted* records from that same Project and owner; no other user/project context.
- AI returns a proposed Type and/or Topic plus explanation and source references. Changes are not applied automatically.
- `locked` original Type is never changed by AI; if Type is locked, suggest Topic only, while the user may explicitly unlock/retype later.
- If insufficient evidence, return `no_change`. Always preserve original raw capture and link.

## Critical rules and test cases
- Input `Maybe use PostgreSQL` → Idea, NOT Decision.
- Input `We decided to use PostgreSQL` → eligible Decision, pending approval.
- Input contains only Ideas → no invented Tasks/Questions.
- Mixed input without locked Type → multiple independent proposals allowed.
- Locked Type = Idea with mixed text → one Idea suggestion (no forced incorrectly-typed Tasks).
- Lecture notes with unknown subject → Reference + Unknown Topic (not automatically Unsorted).
- New lecture note may trigger manual Re-evaluate of previous item; never silently mutate it.
- If AI returns empty/invalid/off-topic output → no accepted records, recoverable error and original capture preserved.
- User A cannot access User B's Projects, Captures, Records, AI results, or context.
- Updating an accepted record must not rewrite historical capture.

## Explicit non-goals for 3-day build
No PDF import, OCR, RAG, embeddings, live cross-project relationships, automatic background reclassification, knowledge graph, chat agent, custom category creation, rich Markdown editor, notifications or multiuser shared projects. Avoid redesigning MVP after November 10 without strong reason.

## Outcome-based acceptance demo
1. Sign in as User A; create Project 'AI Coding Class'.
2. Capture an uncertain lecture note with Preferred Type Reference; organize; review; accept Reference with Unknown Topic.
3. Capture another related note; organize; approve proposed Idea or Reference.
4. Run Re-evaluate on older Unknown Topic; accept suggested Topic.
5. Capture 'Maybe add an agent plugin' with Locked Type Idea; verify it cannot become Decision automatically.
6. Search/filter accepted records; refresh and verify persistence.
7. Sign in as User B; verify A's records are inaccessible.
