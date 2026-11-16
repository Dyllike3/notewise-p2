# Project 2 submission checklist

**Due Sunday, November 15, 2026** per the [project plan](../PROJECT-PLAN.md). The professor's Project 2 assignment supplied by the team specifies Week 9, 18% of the course grade, one Canvas group submission and two separately submitted personal reflections. See the [integration report](INTEGRATION-REPORT.md) for the verified local release and its remaining hosted checks.

## Assemble the submission

| Artifact | Evidence or remaining action |
|---|---|
| GitHub repository | [Dyllike3/notewise-p2](https://github.com/Dyllike3/notewise-p2). TODO verify both partners' push access, instructor access and the reviewed release SHA on the submission branch. |
| Production application | **TODO · production HTTPS URL**, deployment SHA, verification date and working Auth/Capture/review smoke result. |
| API and diagrams | [OpenAPI 3.1](openapi.yaml), [architecture diagram](ARCHITECTURE-DIAGRAM.md), [database diagram](DATABASE-SCHEMA.md). Check these against the final release. |
| Setup and engineering documentation | [README](../README.md), [environment and deployment guide](SETUP-DEPLOYMENT.md), [engineering contract](API-CONTRACT.md). |
| Ten-minute demo video | **TODO · recording URL**, duration, access check and exact SHA. Use the [timed runbook](INTEGRATED-DEMO-RUNBOOK.md). Identify the deterministic provider when the fixture is shown. |
| Pair evidence and sprint retrospectives | [Partner contribution log](CONTRIBUTIONS.md) and [sprint checklist](SPRINT-EVIDENCE.md). TODO attach genuine retrospective records, standups, milestone links and final review evidence. |
| Student A reflection | **TODO · A writes and submits their own 300-word reflection separately.** Record receipt privately. |
| Student B reflection | **TODO · B writes and submits their own 300-word reflection separately.** Record receipt privately. |
| Canvas group submission | TODO verify the Week 6 pair/group registration with both partners, submit the group package once, check instructor access to all URLs and save receipt. |

## Verify against the 200-point rubric

| Category | Evidence available | Final evidence to attach |
|---|---|---|
| Functionality · 45 | Next.js UI and APIs, Supabase JWT Auth, PostgreSQL, Projects/Captures, reviewable organization, Topics, cited Summary and re-evaluation. Frozen targets, checkpoints, retries and explicit approval demonstrate complex state management. [Integrated verification](INTEGRATION-REPORT.md) | TODO demonstrate the integrated UI, public documented authenticated API and working production deployment. |
| Technical Excellence · 60 | [Architecture](ARCHITECTURE-DIAGRAM.md), [schema](DATABASE-SCHEMA.md), [TDD examples](CONTRIBUTIONS.md), [unit, integration and E2E tests](../tests). The integration report records unit, PostgreSQL, fixture-browser and real-service results separately. | TODO link passing final-SHA CI and show representative failing-test commits preceding implementation. |
| AI Mastery · 30 | [Shared engineering rules](../AGENTS.md), [grounding and review contract](API-CONTRACT.md) and ordered TDD commits. | TODO supply genuine Antigravity primary-harness evidence, with dated examples of context selection, failing tests and human validation. Document both partners' substantive maintenance of the rules and any instructor-approved additional tooling. |
| CI/CD and DevOps · 30 | [PR workflow](../.github/workflows/ci.yml) runs sequential security, quality, build, SQL and browser gates in one job. [Setup guide](SETUP-DEPLOYMENT.md) covers isolated environments. | [PR #25 checks](https://github.com/Dyllike3/notewise-p2/actions/runs/43461581807) succeeded on backend head `2db6d17`. The GitHub PR-run lookup returned no run for the local fallback head `94de5de`. TODO link a passing integrated PR run, its Vercel preview and the automatic production deployment for the release SHA. Verify course multi-stage expectations against the actual pipeline. |
| Agile Process and Pair Workflow · 20 | [Twelve estimated issues](SPRINT-EVIDENCE.md) and [formal review inventory](CONTRIBUTIONS.md). | TODO verify two milestones with 5+ assigned issues each, joint planning, three standups per partner per sprint, retrospectives with joint feedback, substantive commits throughout and final review disposition (five distinct reviews per partner are evidenced). Check actual partner review before each merge. |
| Documentation · 15 | README, OpenAPI, diagrams, setup/deployment instructions, demo script and evidence logs are available in this branch. | TODO confirm release links, video access, both separate reflections and final contributions. |

The rubric permits an individual adjustment of up to ±10% for contribution imbalance. Record the work each person actually did. Keep outstanding evidence open through final integration and submission.
