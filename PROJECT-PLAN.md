# NoteWise P2 — 3-Day Delivery Plan
**Design freeze:** Tuesday 2026-11-10. **Submission:** Friday 2026-11-13. **Status:** planning proposal until both partners review.

## Product
**NoteWise — A Living Project Workspace.** Users create Projects, capture free-form notes/ideas/references over time, optionally suggest or lock a Type, receive AI suggestions for Type + Topic, review each proposal before adding it as an accepted Record, search/edit Records and manually re-evaluate unknown types/topics using newer same-Project context.

**Source of truth:** `docs/PRODUCT-SPEC.md`, `docs/ARCHITECTURE.md`, `docs/UI-FLOWS.md`, and the current GitHub Issues. No RAG, PDF upload, study-question generator, summarization workflow, autonomous updates or cross-project retrieval in MVP.

## Technology
Next.js + TypeScript + Tailwind CSS; Next.js Route Handlers; Supabase Auth (JWT) + PostgreSQL with RLS; server-only LLM provider; Vitest and Playwright; GitHub Actions multi-stage PR CI/security checks; Vercel previews and production; OpenAPI documentation. Test AI against a mock provider; real API requires configured secret.

## Sprints and Issue owners (proposed, both partners must confirm)
| Sprint 1 — Core Workspace | Owner | Estimate |
|---|---|---|
| #1 Bootstrap app, rules, PR CI | A | 3 SP |
| #2 Postgres, ownership, project APIs | B | 5 SP |
| #3 JWT auth and protected routes | A | 5 SP |
| #4 Capture and AI organize endpoint | B | 5 SP |
| #5 Projects/workspace/capture UI | A | 5 SP |
| #6 Review Before Save / accepted records | B | 5 SP |

**Sprint 1 exit:** two users have isolated accounts; owner can create a Project, submit a Capture, receive AI suggestions (or mock in automated tests), review/edit/accept Records, and refresh to persistent data.

| Sprint 2 — Context & Release | Owner | Estimate |
|---|---|---|
| #7 Search, filters and editing | A | 3 SP |
| #8 State machine and error recovery | B | 5 SP |
| #9 Manual context-aware re-evaluation | A | 5 SP |
| #10 Classification grounding and safety tests | B | 5 SP |
| #11 OpenAPI, CI security and deployment | A | 5 SP |
| #12 Full E2E, docs, production and submission | B | 5 SP |

**Sprint 2 exit:** deployed user journey: login → Project → Capture → AI Organize → Review Before Save → Search → Re-evaluate, with tests and documentation.

## Short-horizon schedule
**Tuesday 11/10:** Jointly agree spec, divide work, confirm services & credentials. Create branches/first RED tests; finish Auth/DB scaffolding or identify blockers. Do not use production keys in shared chat.
**Wednesday 11/11:** Integrate Project CRUD, Capture, AI structured output, Workspace UI and Review flow; PR + peer review as each issue closes.
**Thursday 11/12:** Re-evaluate, search, robustness, OpenAPI, PR preview, security scans, complete regression and deployment; write missing sprint records honestly.
**Friday 11/13:** Freeze features. Test production URL in two accounts, rehearse/record ten-minute demo, finish contribution log and each independently authored 300-word reflection, submit one group artifact + individual reflections as directed.

## Parallel work & PR discipline
Two computers, one repo. A and B make independent branches from fresh main, coordinate contracts before coding. For each Issue: RED test commit → GREEN implementation commit → refactor/verify → PR → real partner review → CI green → merge. Aim for 6 reviewed PRs per partner, exceeding minimum 5, but prioritize actual ownership and course rule compliance. Never retroactively manufacture TDD evidence.
Do not merge a PR with broken CI or claim unrun tests. If blocked, record blocker and re-scope with instructor rather than falsely marking complete.

## Rubric evidence
- Two documented GitHub Milestones with >=5 Issues each (manual setup if not yet created); GitHub Project board status.
- Joint planning, >=3 standup records from EACH partner in EACH Sprint, and each retrospective with real partner feedback.
- Both partners maintain AGENTS.md, contribute meaningful commits and submit >=5 real GitHub code reviews each.
- Frontend/backend/Postgres/JWT auth, 3+ distinct capabilities (Projects, Capture/Organize, Reviewed Records/Re-evaluate), complex review state machine.
- Public documented REST API (authenticated endpoints are still publicly documented), UI/UX, unit/integration/E2E, failing test commit prior to implementation, CI on PR, security scan, PR preview, production deployment, env isolation.
- README, OpenAPI, architecture and schema diagrams, setup/deployment guide, 10-minute demo, contribution log, independently authored reflections.

## Highest risks
1. Postgres Auth/RLS setup. Validate a two-user isolation smoke test early.
2. AI access/key/structured output. Use robust mocked contract in tests and server-side validation; real AI path must work in deployed demo.
3. CI preview/deployment. Enable at start rather than last day.
4. Dependency sequencing. Stabilize interface contracts before parallel API/UI work.

**Do not claim completion based on written plan.**