# NoteWise P2 — Project Plan (DRAFT)

## Goal
Deliver a full-stack Next.js + PostgreSQL application with authenticated accounts, notes CRUD, course folders, keyword search, autosave, AI summaries, and AI practice questions. Two students develop on separate computers in a shared GitHub repository.

## Proposed architecture
Frontend: Next.js / React / TypeScript / Tailwind. Backend: Next.js Route Handlers with REST API and OpenAPI. Database: Supabase PostgreSQL, migrations and owner-scoped records. Authentication: Supabase Auth JWT. AI: server-side provider API for selected Note only. Testing: Vitest and Playwright. Delivery: GitHub Actions + Vercel previews and production, with isolated environments.

## User Stories
1. Create, edit and delete Notes.
2. Organize Notes into Course folders.
3. View Notes on Dashboard.
4. Search Notes by keyword.
5. Auto-save so work survives refresh.
6. Generate a summary of a selected Note.
7. Generate practice questions from a selected Note.
8. Clearly show error when AI fails.
9. Sign up, sign in and sign out securely (added to satisfy rubric).

## Sprint 1 — Core Full-Stack App
- #1 (A, 3 SP) Project scaffold, AGENTS.md and base CI
- #2 (B, 5 SP) PostgreSQL schema, migrations, ownership
- #3 (A, 5 SP) JWT authentication, protected routes
- #4 (B, 5 SP) Notes CRUD REST API
- #5 (A, 5 SP) Dashboard and editor UI
- #6 (B, 3 SP) Course folders
Sprint 1 exit: logged-in user can create a course and notes, edit/delete, refresh and recover persisted state. Tests green.

## Sprint 2 — AI & Release
- #7 (A, 3 SP) Keyword search
- #8 (B, 5 SP) Auto-save state management
- #9 (A, 5 SP) AI summary from selected Note
- #10 (B, 5 SP) Practice questions + AI error handling
- #11 (A, 5 SP) OpenAPI and security scanning
- #12 (B, 5 SP) E2E regression, documentation and deployment
Sprint 2 exit: all user stories and rubric functional/technical requirements demonstrably complete at tested production URL.

## Pair PR target
12 substantive issue branches and PRs; each student is proposed owner for six and reviewer for the other's six. Each PR includes authentic RED test commit before implementation, GREEN commit, actual CI results and formal partner review. No unreviewed direct main pushes.

## Agile evidence
Each Sprint: joint planning; six Issues with acceptance criteria and Story Points; at least three standup reports from EACH student; review; retrospective with partner feedback and contribution log. Final documentation: README, OpenAPI, architecture and database diagrams, setup/deployment guide, demo video, and two separately authored 300-word reflections.

## Open decisions
Student B's GitHub handle and exact role split, actual Sprint dates, AI provider, Auth/DB hosting, instructor access to private repo. All items are proposed, not falsely approved.
