# NoteWise P2 — Shared AI Engineering Rules (DRAFT)

> Requires both partners' review and approval. This is an initial planning proposal, not proof of joint approval.

## Product scope
Build an authenticated, deployable study notes app with courses, notes CRUD, dashboard, keyword search, reliable autosave, AI summary of a selected note, AI practice questions and visible AI error handling. Authentication is required by the course rubric. No PDF ingestion, RAG, vector search, admin roles, or social features unless the team and instructor explicitly revise scope.
Source of truth: course rubric, GitHub Issues and PROJECT-PLAN.md. Do not expand requirements silently.

## Stack
- Next.js App Router, React, TypeScript strict, Tailwind CSS.
- Next.js Route Handlers providing documented REST API with OpenAPI/Swagger.
- PostgreSQL (Supabase) with migrations, owner-scoped records, server-side authorization and RLS.
- JWT-based Supabase Auth, subject to team confirmation; protect private routes.
- A single external AI API called from server code, never from browser.
- Vitest unit/integration tests, Playwright E2E, GitHub Actions CI, Vercel previews/production.
- Prefer simple libraries and pinned dependencies. Do not add an ORM or paid service without discussion.

## Work on an Issue, not the whole application
- Every feature starts with a GitHub Issue, acceptance criteria, dependencies and Story Points.
- Branch from updated main: feature/issue-<number>-short-description.
- Aim for one substantive, scoped PR per Issue; link it with Closes #<number>.
- Both partners commit only work they actually contribute under their own identities.
- Each partner performs at least five genuine formal GitHub PR reviews of the other partner's work.
- Both partners must substantively maintain this file over the project.
- Never fabricate commits, reviews, standups, tests or other evidence.
- AI agents must not push, approve, merge or change repository settings without explicit authorization. Never push directly to main.

## TDD — Red / Green / Refactor
1. Read the acceptance criteria; write focused tests before feature implementation.
2. Run and confirm tests fail due to missing behavior. Commit failing tests on the feature branch as RED.
3. Implement the minimum behavior to pass tests. Run them; commit GREEN.
4. Refactor without breaking tests. Add a separate commit if substantive.
5. Verify unit, integration and relevant E2E tests. Report commands and actual outputs.
6. PR CI must pass before merge, even though an earlier RED commit was intentionally failing.
Do not invent a RED test after the code is already written.

## Security, correctness and UX
- All Notes and Courses API calls must check session and ownership server-side; test cross-user isolation.
- Migrations are reproducible; RLS should enforce owner isolation.
- Keep keys and secrets in server environment; never commit real .env files or expose privileged keys in NEXT_PUBLIC_*.
- Validate bounds of inputs and AI output; include server-side rate/cost protections for AI.
- Mock external AI calls in automated tests. Never call paid APIs in CI.
- Autosave must show accurate Dirty/Saving/Saved/Error states and avoid stale responses overwriting newer data.
- UI must be mobile-responsive and keyboard-accessible, with validation, loading, empty and error feedback.
- Do not inject untrusted note or AI content as raw HTML.
- Tests use isolated non-production data and never modify production resources.

## CI/CD and PR reviews
- On every PR run lint, typecheck, unit/integration tests, E2E smoke tests, build and available security scans.
- Deploy PR previews and production after reviewed merge; separate Preview vs Production environment settings.
- PR body: Issue link, summary, RED/GREEN commit references, actual test results, preview link, UI evidence if relevant, security considerations.
- Reviewer must inspect changes and submit a real GitHub review; author cannot self-approve. Resolve comments before merging.

## Harness and Agile
- Antigravity is the primary IDE AI harness as stated in rubric; supplemental Codex use only if course permits.
- Agents may assist with code and tests but cannot simulate partner interaction.
- Two Sprint milestones with at least five issues each, estimates, acceptance criteria, real planning and three standup updates from EACH partner per Sprint.
- At Sprint end, complete review, retrospective with partner feedback, and truthful contribution log.
- Keep production URL, OpenAPI docs, schema/architecture diagrams, setup guide, demo and individual reflections on the final deliverables list.

## Clarifications required before implementation
- Confirm both partners' GitHub handles and final ownership of tasks.
- Confirm Supabase, Vercel and AI provider choice and any course restrictions.
- Confirm Sprint dates and instructor access to the private repo.
