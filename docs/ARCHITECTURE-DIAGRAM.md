# NoteWise request and trust boundaries

Follow a Capture from the browser to the database, then follow the separate generation and review requests. These paths describe the application on the integrated release branch. The deployment guide covers how to configure the same boundaries on Vercel.

```mermaid
flowchart TD
  Browser["Browser · React and Tailwind workspace"]
  Pages["Next.js App Router · protected server pages"]
  Actions["Login actions and email confirmation"]
  Proxy["Next.js proxy · refresh session cookies"]
  API["Next.js REST handlers · v1 and v2"]
  Identity["Request-scoped Supabase SSR client · verify claims"]
  Auth["Supabase Auth · issue and verify identity"]
  Data["Supabase Data API · PostgREST and transactional RPCs"]
  DB[("PostgreSQL · owner filters, RLS, constraints and receipts")]
  AI["Server-only AI adapters · bound context and validate evidence"]
  Provider["Configured model provider · labeled loopback fixture for rehearsal"]
  Browser -->|navigate| Pages
  Browser -->|sign up or sign in| Actions
  Actions <--> Auth
  Browser -->|session cookies| Proxy
  Proxy <--> Auth
  Pages --> Identity
  Browser -->|same-origin JSON and cookies| API
  API --> Identity
  Identity -->|verify signed claims| Auth
  API -->|user-scoped reads and writes| Data
  Data <--> DB
  API -->|explicit generation only| AI
  AI <--> Provider
  API -->|publish validated output with writer proof| Data
```

| User action | Server behavior |
|---|---|
| Sign in or open a workspace | Server Actions establish host-only cookies. The proxy refreshes sessions. Protected pages and each API handler independently verify identity. Writes validate Origin. Personalized REST responses use private, no-store caching. |
| Save a Capture | Persist immutable text, hint and submission key under the verified owner and Project. Failure during a later model call leaves the Capture available. |
| Start and advance a run | Freeze authorized targets and versions at start. On explicit advance, claim a bounded checkpoint, select same-Project context, call the provider if needed, check excerpts and persist proposals. Context-only Records stay outside the modification scope. |
| Reopen or review | A GET returns saved progress and proposals. Accept or reject in a database transaction with version and idempotency checks. Only explicit acceptance creates or updates a Record through review. A person can also deliberately create a manual Record. |
| Read Overview, refresh Summary or re-evaluate | Overview pages through accepted Records. Summary refresh publishes a separately versioned evidence snapshot. Manual re-evaluation returns a stored proposal or a no-change outcome using at most eight recent context Records. |

The browser receives a publishable Supabase key. The server keeps the provider key and writer proof private. Generation RPCs use the user's session plus the writer proof. Ownership checks, RLS policies, restricted table grants and RPC validation enforce distinct parts of this boundary. Development and CI can use deterministic provider responses with real disposable Auth and PostgreSQL.

Sources: [architecture decisions](ARCHITECTURE.md), [route handlers](../app/api), [identity and cookies](../src/auth), [AI adapters](../src/ai), [database diagram](DATABASE-SCHEMA.md).
