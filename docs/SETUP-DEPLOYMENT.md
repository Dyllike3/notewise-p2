# Setup and deployment

Use the repository root, Node.js 24, npm and the checked-in lockfile. This guide describes the release procedure for the integrated release candidate. Record the actual release SHA and URLs in the [submission checklist](SUBMISSION-CHECKLIST.md).

| Environment | Application and identity | Database and provider |
|---|---|---|
| Development | Run Next.js locally. Use a local stack or a dedicated development Supabase project. | Apply the seven migrations to that environment. Configure an approved development provider only if testing generation. |
| Disposable rehearsal and CI | The [demo launcher](INTEGRATED-DEMO-RUNBOOK.md) starts local Auth, PostgREST and PostgreSQL on the prepared Windows machine. PR CI starts the Supabase CLI stack on Ubuntu. | Both use a labeled or test-only loopback provider. Rehearsal data lasts for the launcher's lifetime. CI creates its own users and writer. |
| PR preview | Set the Preview environment on Vercel. Choose an isolated Supabase project or branch for preview and an exact stable preview origin for email links. | Apply migrations and provision the writer for the preview database. Use approved preview credentials and budget. |
| Production | Set the Production environment on Vercel, the selected production branch and the final HTTPS origin. | Use a dedicated production project, separately generated secrets, backups and an explicitly approved provider. |

## Run locally

1. Install dependencies with `npm ci`. For a fresh local stack, start Docker and run `npx --yes supabase@3.1.0 start` from the repository root. For an already running disposable stack apply pending migrations with `npx --yes supabase@3.1.0 migration up --local`.
2. Copy [.env.example](../.env.example) to an untracked `.env.local` for development. Use the Supabase URL and publishable key for the **same** environment. Avoid displaying secrets in screenshots or terminal recordings.
3. Run `npm run dev`, open `http://localhost:3000/login`, and follow the configured email sign-up flow. To run a production build locally, use `npm run build` then `npm run start`. Restart or rebuild after changing environment variables.
4. To rehearse the recorded journey, follow the [demo runbook](INTEGRATED-DEMO-RUNBOOK.md) instead. It lists the native Windows prerequisites, ports, fixture inputs and teardown behavior.

| Variable | Consumer and purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public URL of this environment's Supabase Auth and Data API. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key belonging to that project. Identity and database authorization still apply. |
| `AI_BASE_URL`, `AI_MODEL` | Server runtime for generation. Configure an HTTPS Chat Completions endpoint with strict structured output. |
| `AI_API_KEY` | Server-only provider credential. |
| `AI_WRITE_SECRET` | Server-only high-entropy proof for protected database publication and quota RPCs. Install its matching SHA-256 digest in this environment's database. |
| `NOTEWISE_TEST_WRITER` | Disposable authenticated E2E fixture only. CI provisions it. |

## Configure a hosted environment

1. With the project owner, check the target Supabase project reference and backup/restore arrangements. Enable the Data API for the public schema. Review [all migrations](../supabase/migrations) in filename order, including the private schema, policies, RPC grants and evidence checks.
2. Use a dedicated checkout or verify the CLI link before each environment change. The following are operator commands. Inspect the migration list and dry-run output before the final command.

   ```sh
   npx --yes supabase@3.1.0 login
   npx --yes supabase@3.1.0 link --project-ref YOUR_TARGET_PROJECT_REF
   npx --yes supabase@3.1.0 migration list --linked
   npx --yes supabase@3.1.0 db push --dry-run
   npx --yes supabase@3.1.0 db push
   ```

3. Generate a fresh writer secret from at least 32 random bytes. Hash the exact secret string as UTF-8, without a trailing newline. Install only the digest using the [writer SQL in the README](../README.md#capture-organization-setup). Apply that environment's matching secret to the server. Keep the private schema outside exposed Data API schemas.
4. In Supabase Authentication enable Email, signups and confirmation. Configure SMTP for external recipients. Set **Site URL** to the exact deployment origin. In the confirmation email template use the link below. This implementation constructs the link from Site URL. An allowlist alone will not change its destination.

   ```html
   <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email">Confirm your email</a>
   ```

   The callback exchanges the hash server-side and returns a 303 redirect to Projects on success or login on failure. Keep hashes out of logs. Validate email delivery from a mailbox authorized for the target environment.
5. Import the repository into Vercel with the Next.js preset, root directory at the repository root, Node.js 24.x and the standard Next build. Set environment variables in their respective Preview or Production scope. A new build is required to pick up changed public variables. Connect the intended Git repository and confirm the selected production branch with the pair.
6. Verify the Git integration produces a preview for the reviewed PR and an automatic production deployment from the selected release branch. Record preview URL, Actions run, Vercel deployment, commit and production URL. The checked-in [PR workflow](../.github/workflows/ci.yml) is one verify job with sequential gates. It contains no deployment step. An actual Vercel deployment is separate evidence.

## Verify before submission

- Locally run `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm audit --audit-level=high` and `npm run build`. For the production-browser suite use the [isolated Auth and writer setup](../README.md#browser-tests-with-real-sessions) and `npm run test:e2e`. The PR workflow includes Gitleaks, all seven SQL suites and both Chromium viewports.
- On preview, verify sign-up, email confirmation, sign-out and sign-in. Confirm one test account cannot retrieve another's Project, a guest REST request returns 401, and a foreign-origin write from an authenticated test session receives 403. Keep private URLs, cookies and account data out of evidence.
- Exercise Capture → organization → saved proposal → explicit acceptance → Overview. Reopen a saved result after refresh. Confirm the intended email origin, environment separation and database persistence. Obtain authorization before any live provider call that may incur cost.
- Promote the reviewed SHA only after these checks. Verify the production origin and a read-only smoke journey. If a rollout fails, record the SHA and failure, restore a compatible known-good deployment and use a reviewed database recovery plan as needed. Reverting the application does not reverse database migrations.
