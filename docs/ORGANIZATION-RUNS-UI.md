# Organization scope and recovery (B2)

Follow **Organize Project** from a Workspace, or open
`/projects/{projectId}/organize` while signed in.

## Choose a scope

- **New** saves a server snapshot of captures without a successful first
  organization. A successful empty result already counts as processed.
- **Selected** includes only the checked captures and/or accepted records
  (1–100 targets). Unselected records never enter the modification scope.
- **All** shows the current capture/record counts and requires affirmative
  confirmation before starting. The server's returned frozen count is final;
  sources added afterward belong to a later run.
- **Use relevant Records as context** is separate from selection. Context is
  read-only. The UI describes its bounded policy; it does not claim to know
  exactly which context records were used when the API does not expose them.

Starting saves scope without calling the provider. **Process next target**
advances one checkpoint per explicit click. **Resume** explicitly retries a
failed run after reading its current version. Generation never runs in a
background loop. Closing the view stops further dispatches, but a request
already received by the server may finish.

## Saved progress and retries

Run history, targets and saved proposals reopen through GETs. Reloading does
not advance generation. The active run is preserved in the `?run=...` URL;
newer historical single-Capture organizations do not replace it on reload.
Earlier checkpoints and proposals remain available
when a later target fails. A finished zero-target/zero-proposal outcome is a
successful saved result, not an invitation to generate automatically.

- An unacknowledged network/server outcome retains the original operation,
  body/version and UUID key. Use **Retry unacknowledged start/step** to replay
  it. While pending, starting unrelated writes is disabled. These unsubmitted
  receipt details are local to the current view; after reopening, consult
  the server-owned history before deliberately starting another run.
- `operationInProgress` keeps that receipt and honors `Retry-After` before
  reading current progress. It never automatically repeats a paid operation.
- A confirmed provider failure retains server progress and permits a fresh,
  explicit Resume using the current version/key. Rate-limited attempts wait
  for the server's retry window first. Stale-version errors trigger a read,
  then require another user action.
- HTTP errors now preserve status and numeric/date `Retry-After` metadata
  alongside the existing `{error:{code,message,field?}}` envelope.

Saved proposals are readable here but cannot be accepted implicitly.
Editing/approval and Topic management remain the independent B3 work package.
Manual single-Record re-evaluation remains a distinct operation, not a generic
run advance; its action/retry controls belong to that workflow.

## Verification

```sh
npm run lint
npm run typecheck
npm run test:unit
npm run build
npx playwright install chromium
npm run test:runs
```

`test:runs` exercises real Next.js pages/HTTP handlers with ephemeral signed
sessions and deterministic Auth/PostgREST/provider boundary fixtures on
loopback ports 3192/3193. It checks desktop/mobile scope selection, All
confirmation, a failed second target, provider-free reload, explicit Resume,
empty New outcomes, unknown-acknowledgement replay and Retry-After. The
fixture runs serially and is launched only by this separate test config.
This is not evidence of a real Supabase or live AI deployment.

The normal `test:e2e` suite also includes `organization-runs-ui.spec.ts`, using
the existing disposable Supabase stack and loopback AI fixture. Its transient
failure case has a unique marker per test so failures do not cross accounts.
Report this suite as unrun unless that actual stack has been available.

Apply the existing Organization Run migrations before integrating production.
This PR starts from the teammate-designated `feature/issue-9-reevaluation` base,
independently of B1. It references Issue #8 without closing its separate
review/applying state-machine scope.
