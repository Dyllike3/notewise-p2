# Project Overview (B1)

Open a Project and follow **Project Overview**. The page at
`/projects/{projectId}/overview` reads accepted Records and the approved Topic
catalog. These reads do not start organization or refresh a Summary.

- **Group by Type** uses the six information Types. **Group by Topic** uses
  approved Topic IDs. Unassigned includes null Topic IDs; a preserved legacy
  label is shown inside its Record, without becoming an approved Topic.
- **Load more records** appends the next server page without duplicate IDs.
  The status shows a partial count until the final page. Changing grouping or
  choosing **Reload records** starts again at page one.
- Open a Record title with a click or Enter to read its content, lock/task
  status and source excerpt. **View original capture** opens the immutable
  source on an authenticated, owner/Project-scoped page. Standalone Records
  have no source link.
- If a later page fails, already loaded Records stay visible. **Retry loading
  records** retries the failed cursor. Navigation and grouping changes ignore
  late results from the previous view.

## Validation

Use Node.js 24, install with `npm ci`, then run:

```sh
npm run lint
npm run typecheck
npm run test:unit
npm run build
npx playwright install chromium
npm run test:overview
```

`test:overview` checks the actual Next.js pages and HTTP handlers in desktop
and mobile Chromium with ephemeral, signed sessions and a loopback-only
Auth/PostgREST fixture. It covers 27 Records across two pages, both grouping
modes, keyboard expansion, original source text, failed-page recovery and
direct-link access denial. It sends no paid provider calls and does not use
hosted credentials. This is deterministic browser coverage, **not** proof of
a real Supabase deployment. The separate `test:e2e` suite still requires the
disposable Supabase stack described in the README.

On environments that prevent Turbopack from binding a local worker port, use
`npm run build -- --webpack` for a verified production build; report this
fallback explicitly. Do not change the default build solely for that environment.

## Scope and integration

B1 implements grouping and Record/source navigation from `FRONTEND-HANDOFF.md`.
It references Issue #7 without completing that issue's broader search, editing
and Task-write scope. It depends on the existing Overview/Topics migrations
on `feature/issue-9-reevaluation`. Production uses the real typed clients;
fixtures are started only by the separate browser test configuration.
