# Record the integrated workspace

Use the `integration/final-release` worktree. This version has separate pages for Overview, Organize, Review, Topics and Summary. Sign-in, data access, review and version checks use local Supabase Auth, Next.js handlers, PostgREST and PostgreSQL. Only the model response is a deterministic fixture. Identify it when the local rehearsal notice appears.

## Start on the prepared Windows PC

Use PowerShell with Node 24 and npm. The launcher needs the staged native Auth executable and matching migrations, PostgREST executable and embedded PostgreSQL runtime. These dependencies live outside Git. The Docker-based alternative for automated tests is documented in the [setup guide](SETUP-DEPLOYMENT.md) and [PR workflow](../.github/workflows/ci.yml).

```powershell
Set-Location 'E:\Unity Projects\notewise-p2-release'
$env:NOTEWISE_NATIVE_DIR = Join-Path $env:TEMP 'notewise-fallback-rehearsal-7c3b'
$env:NOTEWISE_PG_RUNTIME = Join-Path $env:TEMP 'notewise-pg4-25c686e3-6c5c-4ed9-82f1-5181779fc070\node_modules\embedded-postgres\dist\index.js'
npm.cmd ci
npm.cmd run build
node scripts/local-demo.mjs
```

Open **http://127.0.0.1:3200/login**. The launcher creates fresh credentials, applies all seven migrations and provisions the disposable writer. The integrated app uses ports 3200, 3288 and 59649–59652. The fallback rehearsal can keep its own ports. Enter in the launcher terminal shuts down this instance and discards its temporary database. A browser reload preserves data while the launcher runs.

## Ten-minute recording sequence

| Time | Action and expected result |
|---|---|
| 0:00–0:45 | Select **Sign up**, enter a unique disposable email and password of at least eight characters and submit. Local Auth auto-confirms. Sign out and sign back in. Create **Storage research** on the Dashboard and open its card. |
| 0:45–1:30 | Leave Quick Capture on **Auto Detect**. Add `Maybe use PostgreSQL.` and `Maybe use PostgreSQL. A second note.` separately. Check both immutable originals in **Capture History**. |
| 1:30–2:10 | Open **Manage approved Topics**. Create **Drafts** and **Distributed systems** using **Approve new Topic**, then **Back to Workspace**. |
| 2:10–3:10 | Follow **Organize Project**. Choose **New**, then **Organize New**. Two targets are frozen. Click **Process next target**, wait for one completion, then click again. Generation finishes. Use **Review this run**. Reload to show saved proposals. |
| 3:10–4:10 | On the card with the **shorter** exact source excerpt, set Reviewed title to **Storage candidate**, select **Drafts** and choose **Accept reviewed proposal**. On the card containing **A second note.**, choose **Reject proposal**. Only one Record was accepted. |
| 4:10–5:05 | Back in Workspace, open **Project Overview**. Switch **Group by Type** and **Group by Topic**. Expand **Storage candidate**, follow **View original capture** and show the unchanged text. Return via **Back to Overview** and **Back to Workspace**. |
| 5:05–5:55 | In **Manage approved Topics**, rename Drafts to **Design**. Select Design as merge source and Distributed systems as destination. Preview the affected Record, check **I confirm this Topic merge**, then **Confirm merge**. One approved Topic remains and the Record moves to it. |
| 5:55–6:50 | Open **Read Project Summary**. Show the empty saved state, then choose **Refresh Summary**. Open a **Record source · version** citation. **Back to Summary** reopens the saved result. |
| 6:50–7:55 | In Workspace → **Records** → **New manual record**, save a Reference titled **Ordering**, body `Vector clocks order events.`, Topic **Distributed systems**. Close and reopen the editor. Save another Reference titled **Clocks**, body `Vector clocks track events.`, leaving Topic empty. |
| 7:55–9:05 | Open **Review saved proposals**. In **Unresolved records** click **Re-evaluate Clocks**, then **Review proposed change**. Inspect Before, the two excerpts and the approved Topic. Reload and explicitly **Accept reviewed proposal**. The accepted subject Record reaches version 2. The context Record keeps its content and version. |
| 9:05–10:00 | Reopen Overview and display the accepted Records. Save the private Workspace URL for this demonstration. Sign out, sign into another disposable account and try the link. That account sees **Project not found** and cannot retrieve the original Captures. |

## Recovery and rehearsal checks

- When the launcher reports a port conflict, inspect the owning process. Keep the fallback and unrelated services running. The integrated test runner and integrated interactive launcher use the same ports and must run sequentially.
- Use the exact fixture inputs and punctuation. The Summary fixture takes two PostgreSQL excerpts. Accept the shorter Capture's proposal so the newest accepted Record and the other Capture supply independent evidence. An unsupported input may return zero proposals.
- For interrupted organization, reopen the run and inspect saved progress. Choose **Resume** or **Process next target** only when needed. After an uncertain review acknowledgement, use the offered retry for the same submission. Reloading a saved result never requests new generation. Unsubmitted edits are local to the mounted view.
- For a stale catalog or Record, reload the evidence and review the changed values before confirming. Keep the original Capture available when generation fails.
- With the launcher stopped, run `node scripts/local-demo.mjs --test` for all SQL suites and the full real-service Playwright suite. For just the recording journey run `node scripts/local-demo.mjs --test integrated-release.spec.ts`. These tests create fresh accounts in disposable services. See the [integration report](INTEGRATION-REPORT.md) for results, hosted limitations and security evidence.
