# Architecture, Data Contracts and API (P2 MVP)

Status: engineering design draft. Implementations and migrations must be created and tested by assigned contributors.

## Components
```text
Browser (Next.js UI / Tailwind)
    |
    | Authenticated requests
    v
Next.js Route Handlers  ----> Supabase Auth (JWT / cookie session)
    |                              |
    | authorization / validation   |
    v                              v
Supabase PostgreSQL <--------- RLS owner policies
    ^
    |
Server-only AI adapter ----> AI API (mocked in CI)
```

Use `@supabase/ssr` for cookie-based Next.js sessions as appropriate for the installed framework version. Check the user's identity server-side and enforce ownership at both route and row-policy level. Environment variables: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, AI_API_KEY (server only). Never expose service-role keys in browser.

## Database (minimum)
```text
auth.users (Supabase managed)
  1 ── * projects
            ├── * captures
            └── * records  ── 1 captures
```

```sql
-- Illustrative schema, not executable migration.
projects(id uuid pk, owner_id uuid not null, name text not null, description text null, created_at timestamptz, updated_at timestamptz)
captures(id uuid pk, project_id uuid fk, owner_id uuid not null, raw_text text not null, type_hint text null, hint_mode text not null, created_at timestamptz)
records(id uuid pk, project_id uuid fk, capture_id uuid fk null, owner_id uuid not null, type text not null, topic text null, title text not null, body text not null, source_excerpt text null, task_done boolean default false, created_at timestamptz, updated_at timestamptz)
```

All rows are owner-scoped with RLS. Enforce foreign key project consistency, input lengths and allowed type/hint values in application validation and DB constraints. Raw capture text is immutable in MVP; approved record edits are independent.

## API contracts (document in OpenAPI)
| Method | Endpoint | Purpose |
|---|---|---|
| GET/POST | /api/v1/projects | List/create own projects |
| PATCH/DELETE | /api/v1/projects/{projectId} | Update/delete own project |
| GET/POST | /api/v1/projects/{projectId}/captures | List/submit own raw captures |
| POST | /api/v1/captures/{captureId}/organize | Return AI proposed records without persisting them as accepted |
| GET/POST | /api/v1/projects/{projectId}/records | Filter/list / manually create approved records |
| POST | /api/v1/captures/{captureId}/accept | Save only explicitly selected/edited proposals |
| PATCH/DELETE | /api/v1/records/{recordId} | Manually correct/update/remove approved record |
| POST | /api/v1/records/{recordId}/re-evaluate | Return a proposed Type/Topic patch only |

Responses use documented JSON objects and HTTP 400 validation, 401 unauthenticated, 403/404 unauthorized or missing, 429 for AI rate limits, 502/503 for upstream AI failure. Never send other people's records or keys to LLM.

## AI response schema (validate server-side; client must not trust model)
```json
{
  "suggestions": [
    {
      "title": "Possible custom tool",
      "body": "Maybe add a custom tool to the agent.",
      "type": "idea",
      "topic": "Agent Design",
      "source_excerpt": "Maybe add a custom tool to the agent.",
      "reason": "The statement is explicitly tentative."
    }
  ]
}
```
The empty array is valid. Type is enum idea/question/decision/task/reference/unsorted; Topic may be null. Limit suggestions (e.g. 6), input length (e.g. 5000 chars), and output size. Require `source_excerpt` to be grounded in raw capture (exact quote or robust verified span). If not grounded, mark needs manual review or reject proposal. No model-controlled database writes.

For Re-evaluate, return `{ "suggestion": { "type": ..., "topic": ..., "reason": ... } }` or `{ "suggestion": null }` and require user confirmation before PATCH.

## Review screen state
`idle → submitting_capture → organizing → review_ready → applying → saved`
Failure: `submitting_capture/organizing/applying → error` with retries. Keep draft and original capture on failure. Disable duplicate submissions. For locked Type, UI must prevent AI override and show explicit override control if the user wants to unlock.

## Tests
- Unit: type prompt/enum parsing, validator, locked policy, raw preservation, no_change, acceptance filtering.
- Integration: project CRUD, capture persistence, AI adapter mocked, accepted records, ownership and RLS.
- E2E: two users cannot cross-access; capture → organize → edit/accept/reject → filter → re-evaluate → refresh, responsive viewport.
- CI on each PR: lint + typecheck + unit/integration + Playwright smoke + build + dependency/secret scan; PR preview. Isolate CI from production databases.
- OpenAPI docs must reflect implemented routes, not aspirational ones.

## Suggested UI routes
`/login` for auth.
`/projects` for project dashboard.
`/projects/[projectId]` for workspace, Inbox/Records tabs and Capture panel.
`/projects/[projectId]/captures/[captureId]/review` for organization preview and selective acceptance.
`/api-docs` for OpenAPI/Swagger.

Use readable mobile layout, explicit loading and retry states, keyboard navigation and labels. Avoid rich-text editing, drag/drop and complex charts.
