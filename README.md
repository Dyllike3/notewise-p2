# NoteWise

NoteWise is a living project workspace. The initial dashboard at `/projects` shows the empty state. Opening `/` redirects there.

## Local development

Use Node.js 24 and npm. From the repository root, run:

```sh
npm ci
npm run dev
```

Open [the local dashboard](http://localhost:3000/projects). This version runs without environment variables or external services.

## Verification

Run the following from the repository root:

```sh
npm run lint
npm run typecheck
npm run test:unit
npm audit --audit-level=high
npm run build
npx playwright install chromium
npm run test:e2e
```

The type check generates Next.js route types before running TypeScript. Vitest tests the dashboard component. Playwright starts the production build on port 3100 and checks the redirect, heading, empty state, and viewport width at desktop and mobile sizes. Rebuild after application changes before running the smoke tests. On Linux, use `npx playwright install --with-deps chromium` to install the browser and its system dependencies.

To serve the production build manually, run `npm start` and open [the local app](http://localhost:3000).

## Pull requests and previews

The GitHub Actions workflow scans the checked-out source with Gitleaks, installs dependencies from the lockfile, audits dependencies, and runs lint, type checks, unit tests, the production build, and browser smoke tests.

For a Vercel preview, connect the repository using the Next.js preset, the repository root, Node.js 24.x, and the default build and output settings. Once connected, open the deployment for the pull request and check `/projects`. See [Vercel Git deployments](https://vercel.com/docs/deployments/git).
