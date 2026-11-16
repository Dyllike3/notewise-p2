# NoteWise P2 — Engineering rules
> This shared file is a draft pending review and substantive edits by both partners. Do not count its AI-generated content as an individual's coding contribution.

## Authoritative scope
Read `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/UI-FLOWS.md`, `PROJECT-PLAN.md`, the assigned GitHub Issue, and the availability and version sections of `docs/API-CONTRACT.md` before implementation. The product is a project-wide **Living Knowledge Workspace** — NOT the earlier general Notes Summarizer. Do not implement the old Note Summary / Practice Questions, RAG or PDF backlog.

## Architecture
- Next.js App Router, React, TypeScript strict, Tailwind.
- Next.js Route Handlers with documented authenticated REST endpoints.
- Supabase PostgreSQL + Auth JWT, with reproducible migrations and tested RLS owner isolation.
- One server-only LLM adapter, schema validation and mocked CI tests.
- Vitest unit/integration, Playwright browser E2E, GitHub Actions PR CI, Vercel preview/prod.
- Keep UI, domain logic, authorization, data access, and AI adapter separate. Avoid unnecessary frameworks.

## Core data semantics
- Project holds immutable original Captures and accepted editable Records.
- A Capture is persisted BEFORE sending it to AI. If AI fails, the Capture remains and can retry or become a manual Record.
- Type enum: idea, question, decision, task, reference, unsorted.
- Topic is independent of Type. Use approved Project Topic IDs in v2, default maximum four plus Unassigned (null). Reuse an approved Topic before proposing a new label. Only owners approve, rename or merge Topics. Preserve v1 free-text projections and unmapped legacy labels through additive migrations.
- Hint mode: auto, prefer, locked. A preferred Type is advisory; if locked, keep that Type as one initial Capture proposal and never AI-override it.
- Each first Capture organization returns 0–6 proposals under the hint rules. A successful empty set is valid in Auto or Preferred mode. Never invent categories to make output nonempty.
- Capture proposals need exact excerpts from the immutable original. Record updates and Summary claims need verified excerpts from authorized sources and versions. Reject unsupported claims.
- Accepted Records require explicit user review. Users can edit Type/Topic/title/body or reject suggestions. AI cannot mutate accepted Records directly.
- Decision requires explicit decision language plus human confirmation; tentative `maybe` is Idea.
- Manual Re-evaluate only for unresolved Type or Topic. Use up to 8 recent accepted same-owner same-Project records; return suggestion or no_change. Never auto-apply; preserve locked Type and original Capture.

## Project-wide organization

- Save the Capture before generation. A run freezes New, Selected or All targets. Record versions, progress, checkpoints, stable proposals and evidence belong to the server. Reading context never expands the modification scope.
- Bound target count, context and tokens per provider call. Use explicit foreground advance/resume and provider-free retrieval on reopen. Preserve successful empty outcomes and existing proposal IDs across v1/v2.
- Accept or reject only reviewed proposals. Validate scope, catalog, source and target versions at write time. Use atomic receipts, unique consumption and RLS. Keep all Records when explicitly merging Topics.
- Overview covers all accepted Records by Type or Topic. Summary is a separately refreshed, evidence-grounded synthesis across multiple sources. Summary and re-evaluation generation have no permission to mutate accepted Records.
- Exclude PDF ingestion, RAG, embeddings, nested Topics, autonomous organization and destructive automatic Record merging.

## TDD and engineering evidence
1. Work only on assigned Issue and agreed contract.
2. Create branch from current main `feature/issue-<n>-slug`.
3. Write the relevant behavior tests first; run them and confirm expected RED failure. Commit RED *before* implementation.
4. Implement smallest working solution. Run tests; commit GREEN. Refactor separately if meaningful.
5. Run and report actual lint, typecheck, unit, integration, relevant E2E, build and security output; disclose anything unrun.
6. Open scoped PR linking `Closes #n`. Other partner submits genuine formal review. Respond to requested changes; merge only after CI green.
7. Do not push directly to main, auto-merge, approve own PR, fabricate reviews or standups, or commit on behalf of partner.
8. Do not push or alter remote settings without explicit owner approval for that action.

## Security
- Every backend operation checks identity/ownership; test two-user isolation, including AI context and retrieval.
- Never expose AI keys/service role keys, use NEXT_PUBLIC_ for secrets, log user private content, or commit .env.
- Enforce input length, output schema, rate/cost limits. Untrusted text and AI output are never executed or rendered as raw HTML.
- RLS is defense in depth, not substitute for checking identity server-side. Avoid mass-assignment.
- CI test/preview database separate from production; deterministic provider mocks rather than paid AI calls.
- Handle duplicate submissions, network errors, out-of-order results and recoverable drafts.

## UX
- User can see Capture submission, organizing, review-ready, applying, saved, error/retry states.
- Type Hint and locked mode are explicit and accessible; each suggestion has its own Accept/Edit/Reject controls.
- Do not silently discard original input or claim proposals were already saved.
- Make mobile responsive, keyboard accessible, error text and loading state clear.

## Agile and deadline
- A owns core architecture, API, AI organization, Topics, Record acceptance, Project synthesis and re-evaluation. B's five independent UI, documentation, accessibility and testing PRs are proposed pending teammate confirmation. Follow `docs/FRONTEND-HANDOFF.md` and record only genuine contributions and formal reviews.
- Two milestones with >=5 Issues each, estimates, acceptance criteria, 3 real standup updates from EACH partner per Sprint, partner-reviewed PRs (>=5 per person), sprint retrospectives, real contributions log.
- Primary harness: Antigravity as required by rubric; Codex only if instructor permits.
- Submission Sunday, November 15, 2026: working deployed Full Stack app, security and CI, OpenAPI, architecture and schema diagrams, README/setup guide, 10-minute demo and separate 300-word personal reflections.
- Prioritize working main flow before stretch features. On blockers, report rather than claim success.

## Required test scenarios
- `Maybe use PostgreSQL` => Idea, not Decision.
- `We decided to use PostgreSQL` => Decision suggestion requiring approval.
- Only Ideas => no synthetic Tasks/Questions.
- Mixed un-locked input => split into grounded suggestions.
- Locked Idea containing mixed content => one locked Idea; no fabricated Task.
- Lecture Note with unknown topic => Reference + Unknown Topic, not necessarily Unsorted.
- New same-project context can yield a manual Re-evaluate Topic proposal, but never auto-write.
- Unauthorized user cannot access other owner's Projects/Captures/Records/AI context.
- AI failure preserves the already saved Capture. A failed approval must retain the pending review.
- Reopening a saved run makes zero paid calls. Reorganize All can propose changes to older Records. Context-only targets cannot be edited. Stale approvals and duplicate retries cannot overwrite or duplicate a Record.
- Test Topic-cap races, legacy free text, confirmed merge, Overview grouping and a cited Summary refresh that leaves Record content/version intact.
