# NoteWise

NoteWise is a living project workspace. Sign in at `/login` to open the Projects Dashboard. Supabase handles identity. Projects and captures currently use account-scoped mock storage in the browser tab. Refreshing preserves the workspace. Returning to the signed-out login screen clears signed-in workspace data in that tab.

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

## Verification

```sh
npm run lint
npm run typecheck
npm run test:unit
npm audit --audit-level=high
npm run build
```

Vitest runs component, adapter and Auth integration tests. The Auth tests exercise real SDK signature verification with ephemeral test keys and replace the remote provider with deterministic responses.

### Browser tests with real sessions

Start Docker, then run these commands from the repository root. The Supabase CLI starts a disposable local stack using `tests/fixtures/supabase/config.toml`. Local fixture accounts auto-confirm so tests can sign in without a mailbox.

```sh
npx --yes supabase@3.1.0 start --workdir tests/fixtures
npx playwright install chromium
```

In the shell that launches Playwright, export `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` with the **local** publishable key shown by the CLI. In PowerShell use `$env:NAME = "value"`. Playwright overrides the app's dotenv settings and accepts only a loopback Auth URL. Browser tests create unique local users and sign in through the app. Guest checks can also run without a provider. Authenticated tests report a fixture error if the local key is missing.

```sh
npm run build
npm run test:e2e
npx --yes supabase@3.1.0 stop --workdir tests/fixtures --no-backup
```

The final command discards the disposable test data. Playwright runs the production app on port 3100 in desktop and mobile Chromium viewports. On Linux, use `npx playwright install --with-deps chromium`. PR CI starts its own local Auth service, scans source for secrets and runs the checks above.
