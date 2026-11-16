# Summary and source navigation

The Project workspace links to `/projects/:projectId/summary`. Opening or reloading reads only the saved Summary. **Refresh Summary** explicitly requests synthesis and may call AI; it never approves proposals or edits accepted Records. A successful POST is an acknowledgement: GET again to show the current, evidence-revalidated snapshot, including when replaying an older receipt.

The page distinguishes no saved result, saved insufficient evidence, partial coverage, stale evidence, read failure and refresh failure. Display considered and eligible counts; the bounded recent window can exclude older or longer sources. Preserve the last loaded Summary during refresh failure. Stale GET responses suppress unsupported claims on the server, so a stale empty result is valid.

Each citation displays the exact excerpt and links to its authorized source. Record citations identify the cited version; the source page labels its **current** saved version and does not imply that it is historical content. Capture source pages show immutable original wording. Source pages filter by authenticated owner, Project ID and source ID; malformed, missing and cross-account sources return not found. Unknown citation kinds do not produce invented links. Text is rendered as text, never HTML.

A lost acknowledgement freezes the action's UUID and offers same-key retry. Respect Retry-After and reload only after the wait; never automatically request generation. Known conflicts reload saved data and require another explicit action. Recovery state exists only in the mounted page. Source navigation leaves that state, so reconcile unknown submissions before navigating away.

The user-facing `/help/workspace` guide explains Capture, organization scope, review, controlled Topics, Summary coverage and safe recovery.

## Actual validation boundaries

Vitest tests read-only open, coverage/citations, null versus empty results, failure recovery, same-key retry, current GET after old acknowledgement, unknown sources and duplicate submission guards. `npm run test:summary` exercises real authenticated Next pages in desktop/mobile browsers with ephemeral loopback JWT verification and explicit API interception. These are UI tests, not database integration.

`tests/e2e/saved-summary-ui.spec.ts` is part of the disposable Supabase CI suite. It generates a cited Summary via UI, opens an actual authorized Record source, reopens without generation and verifies accepted Records remain unchanged. It requires local Supabase and is not run locally in this environment.
