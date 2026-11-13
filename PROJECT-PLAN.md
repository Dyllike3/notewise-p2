# NoteWise P2 delivery plan

**Submission deadline — Sunday, November 15, 2026.** The delivery target is a deployed Living Knowledge Workspace with authenticated Capture, persistent review and accepted Project knowledge. This plan describes future work and responsibility. Completion, partner confirmation and approval require actual evidence.

## Ownership and issue alignment

Student A owns core architecture, API, database integrity and migrations, AI organization, controlled Topics, Record acceptance, Project synthesis and manual re-evaluation. Student B's proposed scope is five independently reviewable frontend, documentation, accessibility and testing PRs. Confirm availability and the split directly. [Frontend handoff](docs/FRONTEND-HANDOFF.md) defines a testable deliverable for each PR. Responsibility here does not attribute previous work.

| Milestone | Existing issues and estimates | Alignment with the project-wide contract |
|---|---|---|
| 1 · Core Workspace | #1 setup (3 SP), #2 PostgreSQL/Projects (5), #3 auth (5), #4 Capture/AI (5), #5 Workspace UI (5), #6 Review Before Save (5) | Retain existing routes and immutable sources. Extend #6 with durable review retrieval, accepted Records, provenance and controlled Topic selection. |
| 2 · Context and release | #7 search/filter/edit (3 SP), #8 state/recovery (5), #9 re-evaluation (5), #10 classification and safety (5), #11 OpenAPI/security/deployment (5), #12 E2E/docs/submission (5) | Integrate Overview with #7, runs/recovery with #8, and project synthesis with the release journey. Keep #9 single-Record and manual. Expand #10–#12 verification for scope, evidence, migration and recovery. |

Estimates are the existing issue estimates. The new work needs sizing and issue mapping with the teammate. Existing issue text may still describe a per-Capture workflow or earlier owner/date. No remote issue status or ownership changes are implied.

## Core implementation order

1. **A · data compatibility and reads (#6, #10).** Start with migration fixtures from Issue #4, including empty sets, old labels and stable IDs. Expand schema/RLS, backfill, mirror v1 publication, then expose provider-free saved review reads. Verify cross-Project denial and rollback before enabling writes.
2. **A · Topics and acceptance (#6, #7).** Implement bounded catalog, explicit mapping and previewed merge. Add transactional acceptance/rejection with version checks, shared consumed-ID uniqueness, manual Records and stable v1 projections. Verify lock/Decision rules, race conditions and lost acknowledgements.
3. **A · multi-target organization (#8, #10).** Freeze New/Selected/All scopes, bound batches and context, validate grounded output and checkpoint progress. Prove context cannot become a mutation target. Test interrupted batches, old Records and paid-call-free reopen.
4. **A · Overview and synthesis (#7, #11, #12).** Expose all accepted Records with grouping, search and edits. Add separately refreshed, cited Project Summary. Verify no Record changes on refresh and handle partial coverage or stale evidence.
5. **A · manual re-evaluation (#9, #10).** Reuse scoped evidence reads, lock rules and version checks. Limit context to eight recent same-Project accepted Records. Apply only on human confirmation.
6. **Both · integration and release (#11, #12).** B can build B1–B5 in parallel on fixtures while A delivers each contract. Integrate each real route as it becomes available. Run two-user E2E, multi-page grouping, restart/retry, stale writes and migration regression. Document real outcomes, published OpenAPI, security scans, CI and preview/production verification.

## Deadline and evidence

- **Friday, November 13.** Align the contract and delivery split. Prioritize persisted review, acceptance and safe data migration. Verify which services and environments are available.
- **Saturday, November 14.** Integrate organization scopes, recovery, Overview, Summary and re-evaluation. Run isolated database/provider tests, rehearse the walkthrough and record outstanding blockers.
- **Sunday, November 15.** Verify CI, preview and production against the full flow. Rehearse the ten-minute demo, collect evidence, and submit the group artifact and individual reflections. If work remains incomplete, identify it accurately.

## Rubric evidence
- Two documented GitHub Milestones with >=5 Issues each (manual setup if not yet created); GitHub Project board status.
- Joint planning, >=3 standup records from EACH partner in EACH Sprint, and each retrospective with real partner feedback.
- Both partners maintain AGENTS.md, contribute meaningful commits and submit >=5 real GitHub code reviews each.
- Frontend/backend/Postgres/JWT auth, 3+ distinct capabilities (Projects, Capture/Organize, Reviewed Records/Re-evaluate), complex review state machine.
- Public documented REST API (authenticated endpoints are still publicly documented), UI/UX, unit/integration/E2E, failing test commit prior to implementation, CI on PR, security scan, PR preview, production deployment, env isolation.
- README, OpenAPI, architecture and schema diagrams, setup/deployment guide, 10-minute demo, contribution log, independently authored reflections.

Each behavioral change needs a genuine failing test commit before implementation, a GREEN commit, and justified refactoring. Both students must make substantive contributions, open their own scoped PRs and submit formal GitHub reviews of the other's work. Track standups when they occur and record actual review links and outcomes. Prioritize a working, safe demonstrated flow. Escalate schedule or scope gaps to the team/instructor.
