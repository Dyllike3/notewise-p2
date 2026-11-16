# Integrated release verification

**Disposition, November 15, 2026 (Pacific).** The release candidate is locally ready for a reviewed integration PR and a fixture-labeled recording. Production release needs a verified hosted configuration, passing CI for the combined SHA, preview and production checks. The local branch is `integration/final-release`. Application verification ran on `f84a0a8`; `b40d831` added the refreshed documentation. Subsequent report-only changes do not affect application or migration content.

## Provenance and integration

The new worktree started at `2db6d17` on `feature/issue-9-reevaluation`. Each PR was fetched by its GitHub PR head, matched to its named branch, and merged with both parents intact. Git ancestry checks passed for every head. The [contribution log](CONTRIBUTIONS.md) includes individual reviews and successful head-specific Actions runs.

| Order | Original head | Local merge | Included work |
|---|---|---|---|
| [#26](https://github.com/Dyllike3/notewise-p2/pull/26) | `592a2dd` | `e592c35` | B1 Overview grouping and source navigation |
| [#27](https://github.com/Dyllike3/notewise-p2/pull/27) | `9d421f4` | `a43e00e` | B2 explicit New/Selected/All scope, checkpoint, retry and run URL restoration |
| [#28](https://github.com/Dyllike3/notewise-p2/pull/28) | `12e32fe` | `f70964b` | B3 saved review, Topics, re-evaluation and 120-code-point fix |
| [#29](https://github.com/Dyllike3/notewise-p2/pull/29) | `b2324c4` | `43c4672` | B4 saved Summary, explicit refresh and authorized citations |
| [#30](https://github.com/Dyllike3/notewise-p2/pull/30) | `6674d25` | `d81e53e` | B5 keyboard/mobile interaction and the corrected account-isolation assertion |

B1 and B2 merged cleanly. B3, B4 and B5 added adjacent CSS, README sections, package scripts and CI commands. Each resolution retained the five test entry points, their CI gates, the existing source/dependency scans and SQL/real-browser checks. B4 also touched the Workspace navigation beside B3's Review and Topics links. The integrated page exposes Overview, Organize, Review, Topics and Summary. The shared HTTP client preserves error envelopes, HTTP status and Retry-After duration. Review, Topic and Summary mutations reuse the receipt helper.

The seven submission files came from the diff of `36983f2`. README links and evidence were reconciled with the integrated screens. The fallback UI commits are outside this branch's ancestry. The narrow concurrency regression and backend recovery change were separately reproduced from `09c94fd` and `a6f5fa1`. The Windows launcher was adapted independently of fallback frontend components. No changes to the API types or seven migrations were needed.

## Defects reproduced and resolved

| Observation | Fix and verification |
|---|---|
| Concurrent first publication could return 500 when another request had already saved a canonical result. | Regression `70a54eb` returned 500 instead of 200. `acc1b27` re-reads the winner after the specific uniqueness error, retaining owner scope and canonical IDs. The targeted nine tests and real concurrent browser scenario passed. |
| A saved run displayed proposals but did not link directly to its review. Newer historical runs can exist in the same Project. | Regression `ae9c087` failed to find a review link. `b556198` links the displayed run ID to the existing review page. Its twelve unit tests and the integrated reload journey passed. |
| A rehearsal needed a visible fixture disclosure and independent ports. | Label regression `a002ae1` failed on the enabled fixture. `06f5080` added the launcher and notice. After the first real-service attempt encountered an occupied fallback port, `7954247` assigned separate loopback ports. All three label cases passed. |
| The first full-journey test reloaded while a Next.js link was still transitioning, then captured a pathname before the Project page settled. | Browser snapshots and the read-back 404 identified the timing assumptions in the new test. `f84a0a8` waits for the specific destination URL and heading. Both viewport executions passed first in isolation and then in the full suite. |

## Verification at the integrated application revision

| Command or boundary | Actual result |
|---|---|
| `npm ci` | Installed 467 packages using the checked-in lockfile. |
| `npm run lint`, `npm run typecheck`, `npm run build` | All exited 0. Next.js produced the production build used for the browser suites. |
| `npm run test:unit` | 143 passed across 27 Vitest files, including component, API, Auth and database integration coverage. |
| `npm run test:overview`, `test:runs`, `test:review`, `test:summary`, `test:accessibility` | Respectively 6, 6, 6, 2 and 4 passed. These five sequential desktop/mobile suites use isolated test boundaries. |
| Database and `npm run test:e2e` via `node scripts/local-demo.mjs --test` | Seven SQL suites passed on disposable PostgreSQL: ownership, captures, review, topics, runs, summary and reevaluation. 86 Playwright executions passed, 43 per Chromium viewport. Real local Supabase Auth and PostgREST served the running production build. Model responses used the loopback fixture. |
| Complete user journey | Passed on both viewports with separate accounts and no REST interception. Sign up/in, two raw Captures, two explicit advances, selective edited acceptance/rejection, grouped Overview, original source, rename and confirmed merge, cited Summary, manual context, human-reviewed re-evaluation and reload all worked. A second owner was denied access. Read-back compared all context-only Records and their versions before and after acceptance. |
| Ownership and security | The SQL and real-service suites exercised RLS, cross-user and cross-Project access, forged or missing sessions, origin validation, receipts and optimistic concurrency. No hosted credentials or paid calls were used. |
| Dependency audit | `npm audit --audit-level=high` exited 0 with seven moderate findings. Review the development lint dependency chain before a later upgrade. |
| Secret scanning | Gitleaks found zero leaks in the submission source snapshot. A separate scan including ignored build output flagged generated keys exclusively in Next.js cache/manifests under `.next`. Keep generated artifacts out of submission and version control. |
| Documentation | Redocly validated [OpenAPI 3.1](openapi.yaml); route inventory matched 29 methods on 23 paths. The diagrams cover all 18 application tables across the seven migrations. All 77 relative document links and anchors resolved. Chromium rendered all three Mermaid diagrams to SVG. Git whitespace checks against the backend base passed. |

## Release and course evidence

- **Locally verified:** follow the [integrated recording runbook](INTEGRATED-DEMO-RUNBOOK.md) for the exact inputs and screen sequence. The integrated interactive launcher was also started separately: browser sign-up reached the authenticated Dashboard with the fixture notice visible, then the launcher shut down. The E2E test establishes the complete workflow on desktop/mobile Chromium. Live model quality, physical devices, assistive-technology coverage and real SMTP remain unverified.
- **Verified by GitHub:** the five independent frontend head checks passed and Dyllike3 submitted formal approval on each. The combined branch has no verified GitHub Actions run. The checked-in workflow is one job with sequential stages. Verify preview creation, deployment automation and the final combined run before submitting.
- **Hosted release:** the owner should compare the target Supabase migration ledger with all seven versioned migrations, review a dry run and backup, provision the matching writer digest and server-side credentials, configure email confirmation/SMTP and the correct origin, then deploy a reviewed SHA through Vercel. Use distinct preview and production settings. Record preview URL, production URL, release SHA and a two-account smoke result. [Setup and deployment](SETUP-DEPLOYMENT.md)
- **Pair and sprint:** five teammate-authored PRs and five formal return reviews now have links. All twelve tracked issues still lack milestones. The named Sprint 1, Sprint 2 and Issue/Milestone Setup documents were absent from the repository worktrees. The available template is blank; the separate HW3 Scrum record names another repository. Joint plans, standups and retrospectives still need genuine evidence. [Sprint checklist](SPRINT-EVIDENCE.md)
- **Submission:** record and share the ten-minute video, verify instructor access, attach actual primary-harness evidence, submit one Canvas group package and both separately authored 300-word reflections. The production URL and completed deployment remain open. [Final submission checklist](SUBMISSION-CHECKLIST.md)
