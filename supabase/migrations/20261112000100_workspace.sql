-- Match the wire contract's JavaScript trim semantics independently of DB locale.
create schema notewise_private;
create function notewise_private.trim_text(text) returns text
language sql immutable strict parallel safe set search_path = '' as $$
  select btrim($1, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
$$;
grant usage on schema notewise_private to authenticated;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120 and name = notewise_private.trim_text(name)),
  description text check (char_length(description) between 1 and 1000 and description = notewise_private.trim_text(description)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id)
);

create type public.record_type as enum ('idea', 'question', 'decision', 'task', 'reference', 'unsorted');
create table public.captures (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  project_id uuid not null,
  raw_text text not null check (char_length(raw_text) between 1 and 5000 and notewise_private.trim_text(raw_text) <> ''),
  hint_mode text not null default 'auto' check (hint_mode in ('auto','prefer','locked')),
  type_hint public.record_type,
  created_at timestamptz not null default now(),
  check ((hint_mode = 'auto') = (type_hint is null)),
  foreign key (owner_id, project_id) references public.projects(owner_id, id) on delete cascade,
  unique (owner_id, project_id, id)
);

create table public.records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  project_id uuid not null,
  capture_id uuid,
  type public.record_type not null,
  topic text check (char_length(topic) between 1 and 120 and topic = notewise_private.trim_text(topic)),
  title text not null check (char_length(title) between 1 and 160 and title = notewise_private.trim_text(title)),
  body text not null check (char_length(body) between 1 and 5000 and notewise_private.trim_text(body) <> ''),
  source_excerpt text check (source_excerpt is null or (capture_id is not null and char_length(source_excerpt) between 1 and 5000)),
  type_locked boolean not null default false,
  task_done boolean not null default false check (not task_done or type = 'task'),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (owner_id, project_id) references public.projects(owner_id, id) on delete cascade,
  foreign key (owner_id, project_id, capture_id) references public.captures(owner_id, project_id, id) on delete cascade
);

create index projects_owner_page on public.projects(owner_id, created_at desc, id desc);
create index captures_project_page on public.captures(owner_id, project_id, created_at desc, id desc);
create index records_project_page on public.records(owner_id, project_id, created_at desc, id desc);
create index records_source on public.records(owner_id, project_id, capture_id) where capture_id is not null;

create function public.touch_workspace_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if tg_table_name = 'records' then new.version := old.version + 1; end if;
  return new;
end $$;
create trigger update_project_timestamp before update on public.projects
for each row execute function public.touch_workspace_row();
create trigger update_record_version before update on public.records
for each row execute function public.touch_workspace_row();

-- Preserve original input even if a future workflow gains capture update privileges.
create function public.reject_raw_text_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Original capture text is immutable' using errcode = '23514';
end $$;
create trigger immutable_capture_text before update of raw_text on public.captures
for each row when (old.raw_text is distinct from new.raw_text)
execute function public.reject_raw_text_change();

alter table public.projects enable row level security;
alter table public.captures enable row level security;
alter table public.records enable row level security;

-- Replace any Supabase default table grants. Later capture/review routes will
-- add the write capabilities they need. A client cannot rewrite a raw capture.
revoke all on public.projects, public.captures, public.records from public, anon, authenticated;
grant select, delete, insert (owner_id, name, description), update (name, description)
  on public.projects to authenticated;
grant select on public.captures, public.records to authenticated;
create policy owner_projects on public.projects for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_captures on public.captures for select to authenticated using (owner_id = (select auth.uid()));
create policy owner_records on public.records for select to authenticated using (owner_id = (select auth.uid()));
