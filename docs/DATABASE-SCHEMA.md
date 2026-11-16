# PostgreSQL schema at the submission baseline

The seven [ordered migrations](../supabase/migrations) define six application tables in `public` and twelve in `notewise_private`. Supabase manages `auth.users`. The two diagrams show selected columns and physical foreign keys. A repeated entity denotes the same table. Multi-column ownership keys include the owner and Project where declared in SQL.

## Workspace and canonical Capture review

```mermaid
erDiagram
  AUTH_USERS ||--o{ PROJECTS : owns
  PROJECTS ||--o{ CAPTURES : contains
  PROJECTS ||--o{ RECORDS : contains
  CAPTURES |o--o{ RECORDS : sources
  PROJECTS ||--o{ PROJECT_TOPICS : approves
  PROJECT_TOPICS |o--o{ RECORDS : classifies
  CAPTURES ||--o| ORGANIZATIONS : publishes
  ORGANIZATIONS ||--o{ CAPTURE_SUGGESTIONS : proposes
  CAPTURES ||--o{ REVIEW_RECEIPTS : scopes
  AUTH_USERS {
    uuid id PK
  }
  PROJECTS {
    uuid id PK
    uuid owner_id FK
    text name
    integer catalog_version
  }
  CAPTURES {
    uuid id PK
    uuid project_id FK
    uuid submission_key
    text raw_text
    text hint_mode
    record_type type_hint
  }
  RECORDS {
    uuid id PK
    uuid project_id FK
    uuid capture_id FK
    uuid topic_id FK
    text topic
    record_type type
    text source_excerpt
    integer version
  }
  PROJECT_TOPICS {
    uuid id PK
    uuid project_id FK
    text name
    integer version
  }
  ORGANIZATIONS {
    uuid capture_id PK,FK
  }
  CAPTURE_SUGGESTIONS {
    uuid id PK
    uuid capture_id FK
    smallint ordinal
    text source_excerpt
    timestamptz accepted_at
    timestamptz rejected_at
  }
  REVIEW_RECEIPTS {
    uuid owner_id PK
    uuid capture_id PK,FK
    text operation PK
    uuid key PK
  }
```

The source Capture and controlled Topic links on a Record are optional. A legacy Topic label can survive with a null Topic ID. One canonical organization row represents a successful generation, including one with zero suggestions. Suggestion consumption and retry receipts preserve human review across retries. Deleting a Project cascades through its owned data.

## Private execution, catalog and synthesis tables

```mermaid
erDiagram
  PROJECTS ||--o{ ORG_RUNS : freezes
  ORG_RUNS ||--o{ RUN_TARGETS : orders
  RUN_TARGETS ||--o| RUN_UPDATES : proposes
  PROJECTS ||--o{ RUN_RECEIPTS : scopes
  PROJECTS ||--o{ TOPIC_RECEIPTS : scopes
  PROJECTS ||--o{ RETIRED_TOPICS : retains
  PROJECTS ||--o| SUMMARY_STATE : serializes
  PROJECTS ||--o{ SUMMARY_SNAPSHOTS : stores
  AUTH_USERS ||--o| AI_USAGE : budgets
  ORG_RUNS {
    uuid id PK
    uuid project_id FK
    text mode
    integer version
    uuid reevaluation_key
  }
  RUN_TARGETS {
    uuid run_id PK,FK
    bigint ordinal PK
    text kind
    uuid target_id
    integer base_version
    text outcome
  }
  RUN_UPDATES {
    uuid id PK
    uuid run_id FK
    uuid target_id FK
    text kind FK
    jsonb before_image
    jsonb after_image
    jsonb reevaluation_evidence
  }
  RUN_RECEIPTS {
    uuid owner_id PK
    uuid project_id PK,FK
    text operation PK
    uuid parent_id PK
    uuid key PK
  }
  TOPIC_RECEIPTS {
    uuid owner_id PK
    uuid project_id PK,FK
    text operation PK
    uuid parent_id PK
    uuid key PK
  }
  RETIRED_TOPICS {
    uuid id PK
    uuid project_id FK
    uuid destination_id
  }
  SUMMARY_STATE {
    uuid project_id PK,FK
    bigint revision
    uuid lease
    uuid latest
  }
  SUMMARY_SNAPSHOTS {
    uuid id PK
    uuid project_id FK
    bigint revision
    jsonb coverage
    jsonb claims
  }
  AI_USAGE {
    uuid owner_id PK,FK
    timestamptz minute
    integer calls
  }
  ORGANIZATION_WRITER {
    boolean singleton PK
    bytea digest
  }
  TOPIC_PREVIEW_SECRET {
    boolean singleton PK
    uuid salt
  }
```

`run_targets.(kind,target_id)` denotes either a Capture or a Record. Its frozen identity can outlive a deleted target. A run update has a composite FK to the frozen target. Canonical Capture proposals are projected into run reads through the private `run_proposals` view. Summary evidence and re-evaluation excerpts are JSON with source IDs and versions checked by the publication and review routines. The Summary's latest pointer and retired Topic's destination are stored identifiers without declared FKs. The two singleton tables hold deployment-local writer verification and merge-preview material.

| Migration suffix (apply in filename order) | Change to inspect |
|---|---|
| 00100_workspace | Projects, Captures, Records, ownership policies and composite keys |
| 00200_capture_organization | Capture submission keys, canonical suggestions, writer verification and per-user budget |
| 00100_review_records | Accepted/rejected review, manual Records, Topic links and transactional receipts |
| 00200_controlled_topics | Catalog updates, merge previews, retired Topics and legacy mappings |
| 00300_organization_runs | Frozen targets, checkpoints, leases, historical run projection and review |
| 00400_project_summary | Evidence revision, publication lease and separately saved Summary snapshots |
| 00500_manual_reevaluation | Reuses run and update tables for idempotent, version-checked re-evaluation |

Policy and transaction examples are executable in the [seven database suites](../tests/database).
