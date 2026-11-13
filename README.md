# NoteWise

NoteWise is a living project workspace. Sign in at `/login` to open the Projects Dashboard. Supabase handles identity. Projects are saved to Supabase PostgreSQL and follow the account across tabs and sign-ins. Captures and records in the current UI use temporary, account-scoped mock storage in this tab. Signing out clears that temporary content.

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

The versioned SQL under `supabase/migrations/` creates the Projects, Captures and Records tables, owner policies, foreign keys and indexes. The project API verifies cookie-session claims and scopes each read or mutation to that owner. Authenticated database clients can edit project names and descriptions. Capture and record writes are reserved for later issues. Project deletion cascades to its contents.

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

The final command discards the disposable test data. Playwright runs the production app on port 3100 in desktop and mobile Chromium viewports. On Linux, use `npx playwright install --with-deps chromium`. PR CI starts its own local Auth, PostgreSQL and PostgREST services, scans source for secrets and runs the checks above.
