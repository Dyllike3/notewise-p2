# NoteWise P2 — Teammate Handoff & Implementation Playbook

**A complete onboarding guide for the second developer**  
**Project:** NoteWise — A Living Project Workspace  
**Repository:** https://github.com/Dyllike3/notewise-p2  
**Prepared:** Wednesday, November 11, 2026  
**Submission deadline:** Friday, November 13, 2026  
**Status:** Working plan for team review. Do not represent unimplemented features as complete.

---

## Start here: the first 30–60 minutes

You do **not** need to know the previous design discussions. Read this guide once, then use the actual PRD and GitHub Issues as the source of truth.

1. **Get repository access.** Sign in to your own GitHub account. Accept the collaborator invitation to `Dyllike3/notewise-p2` (ask Student A if it has not been sent). Both people must have push access.
2. **Review the redesign first:** [Planning PR #13](https://github.com/Dyllike3/notewise-p2/pull/13) is still a *Draft*, targeting `main`. Read `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/UI-FLOWS.md`, `PROJECT-PLAN.md`, and `AGENTS.md` in that branch. Discuss any disagreements with Student A. Both partners must make genuine contributions to shared rules; this document alone is not evidence of joint approval.
3. **Review the bootstrap code:** [Feature PR #14](https://github.com/Dyllike3/notewise-p2/pull/14) targets `setup/p2-project-planning`, not `main`. Read its changed files, CI results, dashboard and TDD commits. Submit your own *formal GitHub review* if you have actually reviewed it.
4. **Merge in the right order when ready:** mark #13 Ready for review and complete genuine partner review; merge #13 to `main` with a merge commit, then retarget #14 to `main`, recheck CI/diff/review, and merge #14. Do **not** merge either just because this guide says so.
5. **Clone the repository to your own computer.** After the relevant PRs are merged, fetch `main`, run `npm ci` and the tests listed below. If the PRs have not merged yet, do not assume `main` contains the application.
6. **Begin your first owned issue:** the *proposed* teammate assignment is [Issue #2 — PostgreSQL schema, ownership and project APIs](https://github.com/Dyllike3/notewise-p2/issues/2). Start with the **Codex inspection prompt** in Section 11, then do a genuine RED → GREEN → REFACTOR sequence.

**Most important operational rule:** One shared repository; two accounts; two local clones; feature branches per Issue; genuine commits by the person doing the work; formal peer review before merge. Never manufacture a commit, review, standup or test result.

---

## 1. Why the project changed

### The original proposal (what you may remember)

The first version of NoteWise was an **AI-Powered Study Notes Assistant**. It would let students create/edit/delete notes, organize notes by course, view a dashboard, search by keyword, auto-save, and ask an AI API to summarize notes or generate practice questions. We intentionally removed PDF upload and RAG to make the original proposal easier to build.

The professor's feedback was: **“it's a bit common; try to make it unique.”** We discussed several alternatives (TeachBack, assignment tracking, review queues), but the stronger real-world need was a place to collect **messy, incremental information**, even when it is not traditional class notes. For example, a user might add lecture fragments today, a project idea tomorrow, and a team decision next week.

### The new product (what we are actually building)

**NoteWise is a Living Project Workspace.** A user creates a Project, drops free-form text into it over time, and gets AI-proposed structured records. The user reviews individual proposals before they become part of the organized Workspace. As new context appears, unresolved items can be manually re-evaluated without overwriting the original evidence.

This differs from a generic chatbot by giving the user a **persistent, reviewable information structure** and a predictable workflow. It does *not* claim to be smarter than ChatGPT or Claude, or to implement autonomous AI agents.

**Product promise:** Capture anything relevant to a Project; organize with AI; accept only what you agree with; keep the original input; build an increasingly useful Workspace.

**No longer in P2 scope:** AI summarization as a separate feature, generated practice exams, PDF import, OCR, RAG, embeddings, semantic search, knowledge graph, automated cross-project discovery, background reclassification, multi-user shared workspaces, or complex rich-text editing.

---

## 2. Core product concepts (read carefully)

### 2.1 Project, Capture, Proposal, Record

| Term | Meaning | Example |
|---|---|---|
| **Project** | A long-lived workspace owned by one user. | `AI Coding Class` or `Desktop Quest App` |
| **Capture** | The exact free-form text originally submitted, saved before AI processing. | Raw lecture fragments pasted on Tuesday |
| **AI Proposal** | An AI-extracted item waiting for human review; not yet an accepted Workspace record. | `Maybe add a plugin` → suggested Idea |
| **Record** | An individual item approved by the user or created manually. Can later be edited. | `Use PostgreSQL` as a confirmed Decision |
| **Type** | The role of the information. | Idea, Task, Reference |
| **Topic** | The subject of the information; independent of Type. | Authentication, Agent Design, Unknown Topic |

**Crucial distinction:** **“Review Before Save” means review before saving AI proposals as accepted Records.** The user's raw **Capture is saved first**, so an AI timeout does not erase it. The app must not suggest that unreviewed AI output has already entered the Workspace.

### 2.2 Six information Types

| Type | Use for | Not for |
|---|---|---|
| **Idea** | Tentative proposals, possibilities, “maybe.” | A choice already made |
| **Open Question** | An uncertainty that remains unresolved. | A firm requirement or completed decision |
| **Decision** | A choice explicitly made by the user/team. | Inferences or speculative suggestions |
| **Task** | An actionable step; may track completed/not completed. | Background information without action |
| **Reference** | Facts, class material, instructions, citations, links, context. | Unclear content forced into an action |
| **Unsorted** | Information whose *role* cannot be established. | A Reference with only an unknown Topic |

**Type and Topic are separate.** A vague lecture note can be `Reference + Unknown Topic` — that is **not** automatically `Unsorted`. A tentative suggestion can be `Idea + Authentication`. One Capture may contain multiple Types, and a Capture containing only Ideas must produce **only supported Ideas**, not fake Tasks or Decisions.

### 2.3 Optional Type Hint: Auto / Prefer / Locked

| Mode | User experience | Required implementation behavior |
|---|---|---|
| `auto` | User provides text with no category preference. | AI detects one or more supported Types. |
| `prefer` | User suggests `Idea`. | AI considers the hint but may propose another Type with a reason. User has final say. |
| `locked` | User insists `Idea`. | AI cannot change that Type. For the MVP, propose one record of the locked Type rather than force a mixed input into incorrect separate categories. |

The user can edit every proposal before accepting it. **AI never has permission to write accepted Records on its own.** The user can manually change or unlock a classification later.

### 2.4 Manual Re-evaluate

If an approved Record has Type `Unsorted` or Topic `Unknown`, the user can click **Re-evaluate** after adding more information. The server supplies the item and at most **eight recent accepted Records from the same owner and Project**. The AI proposes a new Type and/or Topic with an explanation, or returns `no_change` if evidence is insufficient.

The proposed change is **not applied automatically**. Locked Types remain locked unless the user explicitly unlocks them. Raw Capture history is immutable; edits to accepted Records do not retroactively rewrite it.

### 2.5 Important classification examples

- `Maybe use PostgreSQL.` → **Idea**, not Decision.
- `We decided to use PostgreSQL.` → may be **Decision**, still subject to Review.
- `Research PostgreSQL RLS tomorrow.` → **Task**.
- `The professor requires five reviews per partner.` → **Reference** (requirement).
- `Context, tools and agent memory...` with insufficient subject clues → **Reference + Unknown Topic**.
- `Maybe add a plugin. Also email the professor.` in `auto`/`prefer` → may yield **Idea + Task**.
- Same text with locked `Idea` → **one locked Idea proposal**; do not silently create a Task.
- Empty or unusable AI output → preserve Capture and allow manual Records or Retry.

---

## 3. One end-to-end user scenario

Use the following story to understand what the final demonstration should show:

1. User A signs in and creates the Project **AI Coding Class**.
2. On Wednesday, they paste `Context, tool calling, session memory, harness...`. They choose **Preferred Type: Reference**. A Capture is saved immediately. The AI proposes `Reference + Unknown Topic` with a source excerpt. The user accepts it.
3. Later, they paste `AI Agent Harness connects tools and manages context.` The AI proposes a Reference under the Topic `AI Agent Harness`. The user reviews and accepts it.
4. The user opens the earlier Reference and clicks **Re-evaluate**. With the newer accepted context, AI proposes Topic `AI Agent Harness`. The user accepts the suggestion. The original raw Capture is unchanged.
5. The user types `Maybe build our own tool integration.` with **Locked Type: Idea**. The result cannot silently become a Decision.
6. Search and Type/Topic filters find the accepted Records after a refresh.
7. User B signs in; User B cannot read or modify User A's Projects, Captures or Records.

This workflow demonstrates distinct features and complex state management, with tangible AI value beyond a one-off text rewrite.

---

## 4. Planned screens, technology and data contracts

### 4.1 Main screens

- `/login` — sign-up, sign-in, sign-out and protected sessions.
- `/projects` — personal Projects Dashboard: create, rename, delete and open a Project.
- `/projects/[projectId]` — Workspace with approved Records, Capture form, filters, search and Capture History.
- `/projects/[projectId]/captures/[captureId]/review` — editable AI suggestions with per-item Accept/Reject and final Save Accepted Items.
- `/api-docs` — published OpenAPI / Swagger documentation for the implemented REST API.

**UX states to test:** `idle → submitting_capture → organizing → review_ready → applying → saved`, plus error and retry states. Design mobile layouts and keyboard controls; do not silently lose draft content or show “Saved” on failure.

### 4.2 Required stack

| Layer | Planned choice |
|---|---|
| Frontend | Next.js App Router + React + TypeScript + Tailwind CSS |
| Backend | Next.js Route Handlers (REST) |
| Database | PostgreSQL using Supabase, with SQL migrations and ownership policies |
| Authentication | Supabase Auth (JWT / secure session) |
| AI | One server-side AI API adapter with validated structured JSON responses |
| Tests | Vitest unit/integration; Playwright E2E |
| CI/CD | GitHub Actions for PR checks/security; Vercel previews and production |
| API documentation | OpenAPI / Swagger |
| IDE assistant | Codex or another approved AI IDE; professor confirmed alternatives are allowed |

These are **intended choices**, not evidence that the integrations are already implemented. Plan exact service keys and account permissions with Student A; never commit real credentials.

### 4.3 Minimum database structure

```text
auth.users (managed by Supabase)
  └── projects (id, owner_id, name, description, timestamps)
        ├── captures (id, project_id, owner_id, raw_text, type_hint, hint_mode, created_at)
        └── records (id, project_id, capture_id?, owner_id,
                     type, topic?, title, body, source_excerpt?,
                     task_done, timestamps)
```

Enforce foreign keys, user ownership, allowed enums, input bounds, and PostgreSQL Row Level Security. Record edits and deletes must not modify immutable raw Captures. Plan integration tests with two distinct users; client-side filtering alone is not authorization.

### 4.4 Planned REST API

| Method | Route | Purpose |
|---|---|---|
| GET / POST | `/api/v1/projects` | List/create a user's Projects |
| PATCH / DELETE | `/api/v1/projects/{projectId}` | Rename/delete owned Project |
| GET / POST | `/api/v1/projects/{projectId}/captures` | Read/submit raw Captures |
| POST | `/api/v1/captures/{captureId}/organize` | Generate *unaccepted* AI suggestions |
| GET / POST | `/api/v1/projects/{projectId}/records` | List/filter/manual-create Records |
| POST | `/api/v1/captures/{captureId}/accept` | Persist only human-approved proposals |
| PATCH / DELETE | `/api/v1/records/{recordId}` | Edit/delete accepted Record |
| POST | `/api/v1/records/{recordId}/re-evaluate` | Generate an unapplied Type/Topic suggestion |

OpenAPI must describe what is **actually implemented**, including authentication, validation, errors and sample responses. The public *documentation* can describe endpoints that still require JWT authentication.

### 4.5 AI response boundary

A validated response may look like:

```json
{
  "suggestions": [
    {
      "title": "Possible custom tool",
      "body": "Maybe add a custom tool to our agent.",
      "type": "idea",
      "topic": "Agent Design",
      "source_excerpt": "Maybe add a custom tool to our agent.",
      "reason": "The statement is tentative."
    }
  ]
}
```

`{"suggestions": []}` is valid. Limit the number of suggestions (e.g., six) and input length; validate enums and source excerpts server-side. A source excerpt should be traceable to the original raw Capture. Treat LLM output as untrusted; it must not directly update the database.

---

## 5. Actual GitHub status (verified November 11, 2026)

**Repo:** https://github.com/Dyllike3/notewise-p2 — Private. **Owner:** `Dyllike3`. The older `Dyllike3/notewise` belongs to earlier work; **do not use or modify that repository** for this course project.

| Artifact | Current state | What it means |
|---|---|---|
| Issues #1–#12 | Created with rewritten Living Workspace scopes | Assign confirmed owners and Sprint milestones; issue text is a plan, not proof of delivery. |
| PR #13, `setup/p2-project-planning → main` | **Open Draft; not merged; no submitted reviews** | Contains `AGENTS.md`, `PROJECT-PLAN.md`, `docs/PRD.md`, architecture and UI docs. |
| PR #14, `feature/issue-1-bootstrap → setup/p2-project-planning` | **Open regular PR; not merged; no submitted reviews** | Implements Issue #1 bootstrap with three new commits relative to planning. |
| PR #14 GitHub Actions | **One `PR checks` run completed successfully** | Hosted CI has been observed; this is not the same as Vercel deployment. |
| PR #14 local report | RED `9074d6e`, GREEN `0fd376a`, then CI hardening; 2 unit + 2 E2E tests passed | These are Codex-reported local test results and visible Git history, not a guarantee of later integration. |
| Vercel Preview/Production | **Not verified** | Must connect and test deployment before marking Issue #1 / release done. |
| Partner B access / milestones / Project board assignments | **Need confirmation** | The board was created in a screenshot, but milestone/assignee setup has not been fully verified here. |
| Auth, PostgreSQL, AI capture, Review, Re-evaluate | **Not yet verified as implemented** | These are remaining issues, not code on `main`. |

**Branch dependency:** `main` ← PR #13 planning ← PR #14 bootstrap. PR #14 is currently stacked on the planning branch. To avoid a noisy diff, do not immediately retarget it to `main` before PR #13 has been merged. Prefer a **merge commit** for PR #13 rather than a squash merge if preserving straightforward branch ancestry; then retarget #14 to `main`, check diff/CI and merge it only after genuine review.

**Where to read the authoritative files while PR #13 is unmerged:** use the `setup/p2-project-planning` branch (or the corresponding files inside PR #13), not necessarily `main`.

---

## 6. Proposed split of work (must be agreed by both students)

The plan assigns six Issues to each student so each can make meaningful code commits and formally review the other person's PRs. **Student A** means the repository owner; **Student B** means this document's recipient. These assignments are proposed, not confirmation that someone has already done the work.

| Issue | Sprint | Proposed owner | Work item | Dependencies / priority |
|---|---|---|---|---|
| [#1](https://github.com/Dyllike3/notewise-p2/issues/1) | 1 | A | Bootstrap app, rules, PR CI | PR exists; needs review/merge/preview |
| [#2](https://github.com/Dyllike3/notewise-p2/issues/2) | 1 | **B** | PostgreSQL, ownership and Project APIs | Highest priority after bootstrap |
| [#3](https://github.com/Dyllike3/notewise-p2/issues/3) | 1 | A | Authentication and protected routes | Coordinate Auth contract with #2 |
| [#4](https://github.com/Dyllike3/notewise-p2/issues/4) | 1 | **B** | Capture persistence + AI organize endpoint | Depends on #2 / #3 |
| [#5](https://github.com/Dyllike3/notewise-p2/issues/5) | 1 | A | Projects Dashboard, Workspace and Capture UI | Integrates #2–#4 |
| [#6](https://github.com/Dyllike3/notewise-p2/issues/6) | 1 | **B** | Review Before Save, accepted Records | Integrates #4 / #5 |
| [#7](https://github.com/Dyllike3/notewise-p2/issues/7) | 2 | A | Record search, filters and manual editing | After Records exist |
| [#8](https://github.com/Dyllike3/notewise-p2/issues/8) | 2 | **B** | Review state machine, error recovery | Depends on #4–#6 |
| [#9](https://github.com/Dyllike3/notewise-p2/issues/9) | 2 | A | Manual context-aware Re-evaluate | Requires accepted Records |
| [#10](https://github.com/Dyllike3/notewise-p2/issues/10) | 2 | **B** | Classification quality, grounding, fallback | Harden #4 / #6 |
| [#11](https://github.com/Dyllike3/notewise-p2/issues/11) | 2 | A | OpenAPI, security, CI/CD | Extend existing pipeline |
| [#12](https://github.com/Dyllike3/notewise-p2/issues/12) | 2 | **B** | E2E regression, deployment and docs | Final integration |

**Review plan:** Student B reviews A's feature PRs; Student A reviews B's feature PRs. The rubric requires **at least five formal PR reviews per student**. Aim for at least six substantive reviews each, but do not approve code you have not inspected. A student cannot approve their own PR.

**Important dependency note:** Do not build #4 using a guessed schema or Auth contract. First agree on API fields, ownership rules, Supabase configuration, and the types shared between frontend and backend. Raise a blocker in the Issue instead of inventing an incompatible implementation.

---

## 7. Development workflow on two computers

### 7.1 Access and initial setup

After PRs #13 and #14 have been reviewed and merged into `main`:

```bash
git clone https://github.com/Dyllike3/notewise-p2.git
cd notewise-p2
git switch main
git pull --ff-only origin main
npm ci
npm run lint
npm run typecheck
npm run test:unit
npm run build
npx playwright install chromium
npm run test:e2e
```

Use a supported Node.js 24 installation. On Windows, GitHub Desktop can handle Clone / Fetch / Pull / New branch / Commit / Push. If PowerShell blocks `npm.ps1`, invoke `npm.cmd` in PowerShell or adjust your own developer environment appropriately. Do not copy someone else's `node_modules` folder.

**If the planning/bootstrap PRs are still unmerged:** inspect them and coordinate first; do not assume the `main` branch already has `package.json`. A development branch based on `setup/p2-project-planning` will not contain Issue #1's app code. Starting from `feature/issue-1-bootstrap` before merge creates an additional stacked dependency and should be agreed with Student A.

### 7.2 For every Issue

1. Read the Issue and the exact current `AGENTS.md`, `docs/PRD.md`, `PROJECT-PLAN.md`, `docs/ARCHITECTURE.md`, and `docs/UI-FLOWS.md`.
2. Pull updated `main`. Create `feature/issue-2-db` (or corresponding issue branch) from it. Do not code on `main`.
3. Ask Codex to inspect and propose a small plan. Review it yourself.
4. **RED:** write a behavior test that really executes and fails because behavior is absent; run it; personally commit the test and minimal required harness. Do not use a broken import/config error as RED evidence.
5. **GREEN:** implement the smallest compatible solution; run relevant tests; personally commit it. Refactor only for a real improvement.
6. Run lint, typecheck, unit/integration, build, browser tests and security checks as applicable; report failures honestly.
7. Push your branch to the shared repository under **your own GitHub account**. Open a PR into current `main` (unless an agreed stacked PR dependency is still active). Link `Closes #<issue>`.
8. Request the **other student's** review; have them inspect code/behavior and submit **Review changes → Approve** or **Request changes**, not just a comment.
9. Merge only after review and required CI checks pass. Pull the new `main` on both computers before the next Issue.

### 7.3 How the other partner reviews a PR

- Open the PR's Files changed tab; understand the issue and the code changes.
- Inspect the RED test commit, the GREEN implementation, error/permission handling and scope.
- Check the Actions results; run the test locally when reasonable. For UI changes, open the preview if one exists and check desktop/mobile.
- Submit a formal review (Approve or Request changes); ask questions or request fixes when needed.
- Do not count merely opening a PR, writing “LGTM” without inspection, or reviewing your own code as a meaningful contribution.
- Leave the reviewer’s real account attribution visible in GitHub; keep a truthful contribution log.

### 7.4 Pull Request description template

```markdown
Closes #2

## What changed
- ...

## TDD evidence
- RED commit: <SHA>, actual expected failure: ...
- GREEN commit: <SHA>, actual passing result: ...
- Refactor commit (if any): ...

## Verification
- Lint: ...
- Typecheck: ...
- Unit/integration: ...
- Playwright E2E: ...
- Build: ...
- Security checks: ...
- Vercel preview: <URL or clearly pending>

## Review notes
- API/data contract changes: ...
- Known limitations/blockers: ...
```

### 7.5 GitHub Project, Sprints and collaboration evidence

- Create/confirm **two GitHub Milestones**, `Sprint 1 — Core Workspace` (Issues #1–#6) and `Sprint 2 — Context & Release` (Issues #7–#12), each with **six Issues**.
- Board statuses: `Backlog → Sprint Todo → In Progress → In Review → Done`. Move items honestly; PR opened means In Review, not Done.
- Record *joint* Sprint Planning, Story Points and Acceptance Criteria. Include **at least three standup updates from EACH partner per Sprint**, with actual dates, progress and blockers.
- At the end of each Sprint, document a Review and a Retrospective containing genuine feedback from both people.
- Maintain `AGENTS.md` jointly, with real input and commits from each person. Track who worked on what; do not attribute a Codex-only action to a person who did not do/review it.

---

## 8. Fast delivery schedule: Wednesday to Friday

**The deadline is Friday, November 13, 2026.** This is a high-risk schedule for a complete full-stack app; treat the following as priorities, not guaranteed completion times.

| Window | Team priority | Evidence/gate |
|---|---|---|
| **Wednesday 11/11 — first block** | Student B reads/reviews PR #13 and #14; confirm accounts, services and Issue assignments; stabilize `main` | Planning PR review + merge, bootstrap PR review + CI + merge, truthful standup |
| **Wednesday — next block** | B: #2 schema/Project APIs. A: #3 Auth. Agree interface contracts early | RED and GREEN commits, authorization tests, reviews |
| **Wednesday evening / Thursday early** | B: #4 Capture + AI. A: #5 Workspace UI. Build vertical user journey | Raw capture persists; AI proposals are validated; no secret exposure |
| **Thursday 11/12** | B: #6 Review and #8 recovery. A: #7 search and #9 Re-evaluate; #10 hardening | End-to-end core flow and source-grounded results |
| **Thursday evening** | #11 OpenAPI/security/CI/preview; #12 E2E/docs/production | Real deployed smoke test, diagrams, setup guide |
| **Friday 11/13** | Feature freeze; two-user production regression, ten-minute demo, contribution log, independently written reflections, submission | Production URL and all rubric evidence checked |

**Prioritization if time slips:** protect the complete user journey: Authentication → Project → Capture → Organize → Human Review → persisted Record → Search. Next, Re-evaluate and robust recovery. Never silently remove a required rubric feature; document blockers and ask the instructor if a trade-off is unavoidable. Start deployment and integration immediately rather than postponing them to Friday.

---

## 9. Test plan, security and Definition of Done

### 9.1 Must-pass functional cases

| Area | Required test |
|---|---|
| Auth | Unauthenticated requests denied; expired/invalid sessions handled; logout works. |
| Ownership | User B cannot see or alter User A's Projects, Captures, Records or AI context. |
| Project | Create, rename, delete with confirmation; refresh persists changes. |
| Capture | Original text persists **before** an AI call; failure retains recoverable content. |
| Classification | Only Ideas produce no fabricated Tasks/Questions. |
| Decision | “Maybe” is not automatically a Decision; explicit Decision needs approval. |
| Hints | Prefer is advisory; locked Type cannot be silently overridden. |
| Multiple proposals | Mixed input may generate multiple independently reviewable Records. |
| Topic | Reference + Unknown Topic is valid; Type and Topic remain independent. |
| Review | Accept / edit / reject individual suggestions; rejected suggestions do not enter accepted Records. |
| AI failure | Invalid JSON, empty suggestions, timeouts and rate limits do not falsely show Saved. |
| Source evidence | `source_excerpt` is grounded in original Capture; unsupported proposals are rejected/flagged. |
| Re-evaluate | Uses bounded same-Project accepted context; returns proposal or `no_change`; requires human acceptance. |
| Search/filter | Type, Topic and keyword filters work only on owned accepted Records. |
| E2E | Critical desktop and mobile journey works in production or a representative test environment. |

### 9.2 CI/CD and operations

- Every PR runs reproducible dependency install, lint, TypeScript, unit/integration, Playwright smoke, production build, dependency audit and secret scanning. A green hosted CI run is necessary but not sufficient to show the app is deployed.
- Use Vercel preview URLs for code review and one tested Production URL for submission. Keep Preview/test DB and Production DB separate.
- All secrets remain in service-managed environment configuration or ignored local `.env.local`; only placeholder names go in `.env.example`.
- Never send user-owned data from another Project, or another user, to an LLM. Use server-side ownership checks plus PostgreSQL RLS.
- Never claim that AI judgments are infallible; expose editable suggestions with the source excerpt.
- The current bootstrap CI has a passing `PR checks` run; authentication, database, AI API and Vercel production integration are **not** verified here.

### 9.3 Course deliverables checklist

- [ ] Shared GitHub repository; both have push access and substantial meaningful commits.
- [ ] At least five **formal** PR reviews submitted by **each** partner.
- [ ] At least two milestones/Sprints with five or more Issues each.
- [ ] Red → Green → Refactor evidence; failing tests committed before implementation.
- [ ] Unit, integration and Playwright/Cypress E2E tests.
- [ ] Next.js/React + Tailwind frontend, Node/Next backend, PostgreSQL, JWT/OAuth.
- [ ] Three or more distinct functional capabilities and complex state management.
- [ ] Publicly documented API using OpenAPI/Swagger.
- [ ] GitHub Actions multi-stage PR pipeline, security scan, preview and automated production deployment.
- [ ] README, architecture diagram, database schema diagram and setup/deployment guide.
- [ ] At least three actual standup updates per student per Sprint; retrospectives and partner feedback.
- [ ] Ten-minute demo video and honest partner contribution log.
- [ ] One Canvas group submission and a separately authored 300-word reflection from each student.
- [ ] Instructor can access private source and production app under course submission rules.

---

## 10. Shared working agreements and communication

**Before starting a task:** post the Issue number and intended branch in the team chat. Agree any shared API/schema changes before implementation. Avoid modifying the same file concurrently without coordination. Send concise progress notes: `Done / Next / Blockers / PR link`.

**When blocked:** report the real blocker and a precise reproduction. For example: “Cannot run RLS integration tests because the isolated Supabase test project has not been configured.” Do not replace database requirements with localStorage and claim completion.

**CodeX is an assistant, not the developer of record:** Read the generated code, run tests, inspect the diff, and make your own review/commit decisions. The professor allows alternatives to Antigravity, but the `AGENTS.md` draft still mentions Antigravity; jointly update that rule in an agreed PR to reflect the actual tool before it becomes confusing.

**Do not share secrets:** API tokens, Supabase service credentials, real user records, or GitHub recovery codes must never go into prompts, PRs, screenshots, source control or documentation.

**Temporary branch caution:** PR #14 is stacked on #13. If either PR changes, coordinate with Student A before rebasing/retargeting. Avoid force pushes unless absolutely necessary and agreed, because they complicate review and TDD history.

---

## 11. Copy/paste Codex prompts for Student B

The following prompts are written so they can be pasted into **Codex Desktop**, an approved IDE assistant, while the repository is open on the correct branch. Always substitute actual Issue numbers and verify branch names first. **Do not paste real API keys into the chat.**

### Prompt 0 — Onboard without editing anything

```text
You are helping me join the NoteWise P2 project as Student B on my own computer.
Repository: Dyllike3/notewise-p2. Our submission deadline is Friday, Nov 13, 2026.

Before doing anything, inspect git status, current branch, remote and installed tooling.
Read AGENTS.md, PROJECT-PLAN.md, docs/PRD.md, docs/ARCHITECTURE.md,
docs/UI-FLOWS.md, and the live GitHub Issue I specify.

The app is now a Living Project Workspace, NOT a general AI notes summarizer.
Read the actual files rather than assuming an older proposal is still current.

Explain:
1. What already works and what is only planned.
2. What my assigned Issue requires, with acceptance criteria and dependencies.
3. Which interfaces I must coordinate with my teammate.
4. A minimal implementation plan and RED tests.
5. Any external account or environment setup that I need to do myself.

Do not edit files, install dependencies, commit, push, create PRs or merge anything.
Stop and wait for plan approval.
```

### Prompt 1 — Issue #2: PostgreSQL / Projects RED phase

```text
We are working ONLY on GitHub Issue #2: PostgreSQL schema, ownership and Project APIs.
Current branch should be feature/issue-2-db, based on up-to-date main.

Read AGENTS.md, PROJECT-PLAN.md, docs/PRD.md and docs/ARCHITECTURE.md.
Inspect existing Auth contracts and database files. Confirm whether the isolated
Supabase environment is ready. If credentials are missing, explain the blocker
without inventing or requesting that I paste secrets here.

Propose and then implement the RED phase only:
- Write tests for Project create/list/update/delete and owner isolation.
- Write tests for schema/migration constraints where feasible.
- Make sure failing tests actually execute and fail because the feature is missing;
  not from a broken import, unavailable network or test runner setup.
- Use an isolated test DB or an appropriately mocked boundary as clearly described.
- Report exact commands, actual expected RED results and changed files.

Do NOT implement the feature yet. Do NOT change unrelated files.
Do NOT commit, push or create a PR. Stop so I can create the RED commit manually.
```

### Prompt 2 — Issue #2: GREEN after my RED commit

```text
I personally created the RED commit for Issue #2.
Now implement the smallest GREEN solution for that Issue only.

Deliver:
- Reproducible PostgreSQL migrations for owner-scoped Projects, Captures and Records.
- Authenticated Project CRUD Route Handlers compatible with docs/ARCHITECTURE.md.
- Foreign keys, constraints and RLS ownership policies; do not rely on UI filtering.
- Tests that prove two users cannot read or modify each other's Projects.
- Clear setup notes listing placeholder environment variable names only.

Coordinate the user/session contract with Issue #3. If the integration contract is
still undecided, stop and ask me to agree it with my teammate; do not guess.
Run and report actual lint, typecheck, unit/integration tests and build results.
If a test cannot run, say exactly why and do not claim Issue #2 is complete.

Do not alter existing RED tests just to make them pass.
Do not commit, push, change remote settings or create a PR.
Stop with changed-file list and a suggested GREEN commit message.
```

### Prompt 3 — Issue #4: Raw Capture + AI organization

```text
Implement ONLY GitHub Issue #4 on a fresh feature branch after dependencies are ready.
First read the current PRD, architecture, AGENTS.md and live Issue.
Start with RED tests and stop for my manual RED commit.

Required behavior:
1. POST raw Capture: save original text in PostgreSQL BEFORE any AI request.
2. POST organize: load only the owner's Capture and bounded same-Project context.
3. Call a server-only AI adapter with an optional Type Hint (auto/prefer/locked).
4. Validate structured proposals (0–6), Type enum, optional Topic, and grounded
   source excerpt. Zero suggestions is a valid result.
5. Return proposals without persisting any as accepted Records.
6. In locked mode, do not silently override the user's selected Type.
7. On timeout/invalid output/429, preserve original Capture and expose a retry path.
8. Use a deterministic mocked AI provider for tests; never call a paid API in CI.

Coordinate proposal JSON shape with the Student A Workspace UI before editing APIs.
Do not implement Review Before Save here; that is Issue #6.
Do not commit, push, create PRs or merge automatically.
```

### Prompt 4 — Issue #6: Review Before Save

```text
Implement ONLY Issue #6: review and accept AI proposals as persisted Records.
Read the current PRD, Architecture, UI Flows and Issue #6.
Check the actual #4 proposal endpoint and #5 UI contracts before changing anything.

RED tests must cover:
- Accept one of multiple proposals; reject another without storing it.
- Edit a proposal's Type, Topic, title or body before acceptance.
- Keep the original Capture unchanged and accessible after acceptance.
- Enforce owner authorization; no cross-user acceptance.
- Prevent duplicate acceptance on retry or repeated submit.
- Allow manual Record creation when AI returns no usable suggestions.
- Require explicit user approval before creating a Decision Record.

Stop after showing actual RED results so I can commit them. After I confirm, build
GREEN implementation and rerun tests. Never let the AI write accepted Records itself.
Do not commit/push/merge or alter unrelated Issues automatically.
```

### Prompt 5 — Issues #8 and #10: do them separately

```text
Inspect the current implementation and the live GitHub Issue I specify: either
#8 (review state/error recovery) OR #10 (classification quality/source grounding).
Treat them as TWO separate feature branches and PRs, not one giant change.

For #8: test visible submitting/organizing/reviewing/applying/saved/error states;
network failure, safe retry, duplicate submit and stale-response handling.

For #10: test tentative Idea vs confirmed Decision, Ideas-only no synthetic Tasks,
mixed input splits, locked Type cannot change, unknown Topic distinct from Unsorted,
source excerpt verification, empty/invalid AI output and safe fallback.

First propose the test plan. Perform only an authentic RED phase, run it, and stop
before implementation and commits. After I manually commit RED, wait for my explicit
GREEN authorization. No automatic GitHub actions or scope expansion.
```

### Prompt 6 — Issue #12: regression and release

```text
We are working ONLY on Issue #12: final E2E regression, documentation and release.
Read PRD, Architecture, Project Plan, the actual merged code, and Issue #12.
Do not claim functionality exists based only on planning docs.

Audit the end-to-end user journey:
Login -> Project CRUD -> Raw Capture -> AI Organize -> Review Before Save ->
Persisted Record -> Search -> Manual Re-evaluate -> Refresh -> Sign out.
Test owner isolation with two real test users and verify mobile/keyboard usability.

Check GitHub Actions status, OpenAPI accuracy, env separation, Vercel Preview and
Production URL. Do not invent deployment success or documentation screenshots.
Identify remaining bugs, missing evidence and course deliverables.

Write failing regression tests before fixing uncovered behavior and stop for a
manual RED commit when needed. Work only within this Issue, with a clean PR.
Prepare a truthful runbook/checklist for the 10-minute demo; do not fabricate
standups, peer reviews, contribution logs, or anyone's individual reflection.
Never commit, push, merge or configure external credentials automatically.
```

### Prompt 7 — AI-assisted code review (reviewer still decides)

```text
Help me independently review my partner's GitHub PR <PR_NUMBER>.
Read the linked Issue, AGENTS.md and the code diff, not just the PR summary.
Check scope, correctness, authorization, tests, TDD commit sequence,
error handling, secrets, RLS policy, compatibility and maintainability.

Give me a short list of findings, ordered by severity, with concrete file and line
references. Distinguish confirmed problems from possible risks. Recommend specific
manual checks or tests. Do NOT submit any GitHub review, approve, merge, modify code
or claim you ran checks unless you did. I will personally inspect the PR and submit
my own formal review with my own account.
```

### Prompt 8 — Git sync / scope sanity check

```text
Before I begin the next Issue, inspect my current branch, working tree,
remote tracking branch and GitHub PR dependencies.
Tell me whether the planning PR #13 and bootstrap PR #14 have actually merged,
and whether I should base my new branch on main or a mutually agreed temporary
integration branch. Show the exact safe GitHub Desktop steps or Git commands.

Do not cherry-pick, rebase, force-push, rewrite commit history, commit or merge
without my explicit approval. Preserve genuine RED/GREEN commit history.
```

---

## 12. Common questions and failure recovery

**Q: Can I use Codex instead of Antigravity?**  
Yes, the professor has explicitly allowed other AI IDEs according to our group discussion. Still keep `AGENTS.md` and the course's development evidence requirements. The current draft mentions Antigravity; request a documented correction rather than ignoring it.

**Q: Should I clone another copy for every milestone?**  
No. Each commit is a snapshot; use one clone per computer and a new feature branch per Issue. Clone the shared repository once, then fetch/pull.

**Q: Are 12 Issues the same as 12 PRs?**  
Not automatically. Each Issue should ideally be implemented in its own scoped branch/PR, reviewed before merging. One PR can have multiple RED/GREEN commits. The review count is a separate rubric requirement.

**Q: Can I mark a task Done when tests pass locally?**  
Not yet: required CI, review, deployment (if applicable), docs and acceptance criteria must be met.

**Q: What if AI generates a Task even though I only wrote Ideas?**  
That violates our product rules unless text evidence really supports a Task. Server-side validation, test cases and human review should prevent unsupported accepted Records.

**Q: What if a raw lecture note has an unknown subject?**  
Use `Reference + Unknown Topic`. Later the user may manually Re-evaluate against newer accepted same-Project context and choose whether to accept a new Topic.

**Q: What if Supabase / AI provider / Vercel is not configured?**  
Document the exact missing setup, work against deterministic mocks *for tests*, and coordinate the real integration promptly. Mock-only behavior is not a completed deployed AI feature.

**Q: Should I paste the entire project instructions into Codex each time?**  
No. Point Codex at the actual files in this repository and one GitHub Issue. Reusing the shared rules prevents inconsistent assumptions and token waste.

---

## 13. Source of truth and useful links

- **Shared private repo:** https://github.com/Dyllike3/notewise-p2
- **All work items:** https://github.com/Dyllike3/notewise-p2/issues
- **Planning PR #13:** https://github.com/Dyllike3/notewise-p2/pull/13
- **Bootstrap PR #14:** https://github.com/Dyllike3/notewise-p2/pull/14
- **Milestones:** https://github.com/Dyllike3/notewise-p2/milestones
- **Planning branch:** `setup/p2-project-planning`
- **Product Requirements:** `docs/PRD.md`
- **Architecture / API:** `docs/ARCHITECTURE.md`
- **UI Flows:** `docs/UI-FLOWS.md`
- **Sprint and owner plan:** `PROJECT-PLAN.md`
- **Coding and TDD rules:** `AGENTS.md`
- **Review template:** `.github/PULL_REQUEST_TEMPLATE.md`
- **Sprint logs:** `docs/SPRINT-LOG-TEMPLATE.md`

**Your first concrete action after reading this document:** Open PR #13 and PR #14 with your own GitHub account, inspect their actual changes and tests, discuss any issues with Student A, and help land them cleanly. Then clone the updated `main` and start Issue #2 with Prompt 0 followed by Prompt 1. This will give the team the fastest reliable path from a project plan to an implementable full-stack application.