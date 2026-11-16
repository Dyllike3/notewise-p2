# NoteWise

Project Overview: [grouping, source navigation and verification](docs/OVERVIEW-UI.md).

NoteWise is a living project workspace. Sign in at `/login` to open the Projects Dashboard. Supabase handles identity. Projects, original Captures and accepted Records are saved to Supabase PostgreSQL. In Capture History, choose **Organize capture** to generate suggestions or **Open saved review** to read existing proposals without an AI request. Edit and accept individual proposals, reject them, or keep the raw Capture. The Records tab also supports manual entry. Apply all seven migrations in order before deploying the integrated workspace.

## Submission documents

| For | Read |
|---|---|
| Grader and release owner | [Final submission checklist](docs/SUBMISSION-CHECKLIST.md), [partner contributions](docs/CONTRIBUTIONS.md) and [sprint evidence](docs/SPRINT-EVIDENCE.md) |
| API consumers | [OpenAPI 3.1 specification](docs/openapi.yaml) for the implemented REST endpoints and [API contract](docs/API-CONTRACT.md) for semantics and planned work |
| System design | [Application architecture diagram](docs/ARCHITECTURE-DIAGRAM.md) and [PostgreSQL schema diagram](docs/DATABASE-SCHEMA.md) |
| Development and release | [Setup and deployment guide](docs/SETUP-DEPLOYMENT.md) for local, preview and production environments |

The v1 Record PATCH and DELETE operations described in the design contract have no standalone route handlers at this baseline. The OpenAPI file lists the implemented surface.

For the complete local workflow, follow the [integrated demo runbook](docs/INTEGRATED-DEMO-RUNBOOK.md) and [release verification report](docs/INTEGRATION-REPORT.md).

## Local development

Use Node.js 24 and npm. Copy `.env.example` to `.env.local` and fill in your development project's Supabase URL and **publishable key**. Keep private service keys out of the application. Start the app from the repository root.

```sh
npm ci
npm run dev
```

Open [the local login page](http://localhost:3000/login). Protected pages redirect guests to login, including when Auth configuration is missing.

## Supabase and Vercel setup

1. Use a dedicated Supabase project for development or preview. Enable the Email provider, email/password signups and **Confirm email**. Configure an SMTP sender for addresses outside your Supabase team.
2. Under Authentication → URL Configuration, set **Site URL** to the exact app origin for this environment, such as `http://localhost:3000` or the HTTPS preview domain. The email link uses this configured origin. A preview with a different origin needs a matching site URL in its isolated Auth environment.
3. Under Authentication → Email Templates → Confirm signup, set the confirmation link target to the following. Keep the token hash out of logs and analytics.

   ```html
   <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email">Confirm your email</a>
   ```

4. In Vercel, use the Next.js preset, repository root and Node.js 24.x. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for each deployment environment and redeploy. Check signup, confirmation, sign-in and sign-out on that origin.

Auth cookies are host-only and HTTP-only, with SameSite=Lax and Secure in production. The Next.js proxy refreshes sessions and forwards updated cookies. Both protected pages independently check verified Supabase claims. Future Route Handlers can use `authenticatedUser("write")` from `src/auth/server.ts` to obtain the verified ID and request-scoped Supabase client, return the contract's 401 for a missing identity, and check ownership before accessing data. Return personalized responses with private, no-store caching. [Supabase SSR setup](https://supabase.com/docs/guides/auth/server-side/creating-a-client) · [Confirmation email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

## Workspace database

The versioned SQL under `supabase/migrations/` creates the Projects, Captures and Records tables, owner policies, foreign keys and indexes. The project API verifies cookie-session claims and scopes each read or mutation to that owner. Authenticated database clients can edit project names and descriptions. Capture creation uses a project-scoped submission key. Record creation uses explicit review or manual-entry RPCs. Project deletion cascades to its contents.

For a fresh disposable stack, `supabase start` from the repository root applies the migrations. For an existing disposable local stack, run `npx --yes supabase@3.1.0 migration up --local`. Run the PostgreSQL checks from a shell with input redirection:

```sh
docker exec -i supabase_db_notewise-auth-e2e psql -U postgres -d postgres -v ON_ERROR_STOP=1 < tests/database/ownership.sql
```

For a hosted development project, first review the SQL and verify the intended project in the Supabase Dashboard. The project owner can link that project, review the pending migration list and dry run, then apply the reviewed migrations. Run these commands manually with the Supabase CLI from the repository root.

```sh
npx --yes supabase@3.1.0 login
npx --yes supabase@3.1.0 link --project-ref YOUR_DEVELOPMENT_PROJECT_REF
npx --yes supabase@3.1.0 migration list --linked
npx --yes supabase@3.1.0 db push --dry-run
npx --yes supabase@3.1.0 db push
```

The Supabase Data API must be enabled with the public schema exposed. The app uses the project URL and publishable key already configured for Auth. [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations)

## Capture organization setup

Saving and reading a capture only require the existing Supabase configuration and the additive capture migration. The Organize action is separate. The first successful result, including an empty list, is stored for that capture. Retrying returns outstanding proposals with stable IDs. A failed request leaves the original text in history.

To enable AI in a development deployment:

1. Review and apply the pending migration using the database steps above. Configure the server with **AI_BASE_URL** (the provider's HTTPS API base, typically ending in `/v1`), **AI_MODEL**, and **AI_API_KEY**. Choose a model offering Chat Completions with strict JSON Schema structured output and an 8192-token output budget. Loopback HTTP is supported for local provider development.
2. Generate a random high-entropy **AI_WRITE_SECRET** (at least 32 random bytes, encoded as hex). Store the string only in the app's server-side environment. Compute the SHA-256 digest of its exact UTF-8 representation, without a newline. With a database administrator, install **only the 64-character hexadecimal digest** in the target database:

   ```sql
   insert into notewise_private.organization_writer(singleton, digest)
   values (true, decode('<hex SHA-256 digest>', 'hex'))
   on conflict (singleton) do update set digest = excluded.digest;
   ```

   Use HTTPS for hosted Supabase. The app sends this secret only on its publication and quota RPCs alongside the user's ordinary authenticated session. Keep authorization and custom request headers out of logs. The writer check prevents direct authenticated REST callers from forging proposals. Ownership checks and RLS still apply.
3. Restart the app. For an explicitly authorized live test, save a short capture, verify history after refresh, then select **Organize capture**. The saved text, hints and up to eight recent same-project accepted record titles/types/topics go to the configured provider. This may incur provider charges. Review the result and confirm that Records is unchanged.
4. The app limits each account to ten provider calls per minute, times out a call after 25 seconds and caps response size. Validation checks types, exact excerpts, extractive content and explicit classification cues. These conservative checks can reject useful paraphrases and cannot guarantee semantic correctness. Decisions still require later human confirmation.

Playwright uses a loopback-only provider fixture and overrides AI settings for the test server. For local authenticated E2E, use the disposable stack, set **NOTEWISE_TEST_WRITER** to a generated test secret and provision its digest as above in that stack only. CI provisions a fresh test writer automatically.

## Verification

```sh
npm run lint
npm run typecheck
npm run test:unit
npm audit --audit-level=high
npm run build
```

Vitest runs component, adapter and Auth integration tests. It also applies the production SQL to an empty PGlite PostgreSQL instance and exercises owner isolation and cascading deletion. The Auth tests exercise real SDK signature verification with ephemeral test keys and replace the remote provider with deterministic responses.

### Browser tests with real sessions

Start Docker, then run these commands from the repository root. The Supabase CLI starts a disposable local stack using `supabase/config.toml`. Local fixture accounts auto-confirm so tests can sign in without a mailbox.

```sh
npx --yes supabase@3.1.0 start
npx playwright install chromium
```

In the shell that launches Playwright, export `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` with the **local** publishable key shown by the CLI. In PowerShell use `$env:NAME = "value"`. Playwright overrides the app's dotenv settings and accepts only a loopback Auth URL. Browser tests create unique local users and sign in through the app. Guest checks can also run without a provider. Authenticated tests report a fixture error if the local key is missing.

```sh
npm run build
npm run test:e2e
npx --yes supabase@3.1.0 stop --no-backup
```

The final command discards the disposable test data. Playwright runs the production app on port 3200 in desktop and mobile Chromium viewports. On Linux, use `npx playwright install --with-deps chromium`. PR CI starts its own local Auth, PostgreSQL and PostgREST services, scans source for secrets and runs the checks above.

## Organization scope and recovery

See [the organization UI guide](docs/ORGANIZATION-RUNS-UI.md) for New/Selected/All scope, explicit checkpoints and safe retries.

Persistent Review and approved Topic management: [workflow, recovery and test boundaries](docs/REVIEW-TOPICS-UI.md). The Project workspace links to both pages. Run the isolated desktop/mobile UI checks with `npm run test:review`; the normal `npm run test:e2e` suite also exercises the real disposable Supabase flows.

Project Summary: [saved results, citations, coverage and safe refresh](docs/SUMMARY-UI.md). Open it from the Project workspace. The in-app workspace guide at `/help/workspace` explains the user flow. Run isolated desktop/mobile checks with `npm run test:summary`.

Keyboard/mobile validation: [accessibility changes, browser test boundaries and integration checklist](docs/ACCESSIBILITY-VALIDATION.md). Run isolated desktop/mobile keyboard journeys with `npm run test:accessibility`.
