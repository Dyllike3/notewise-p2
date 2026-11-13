-- Earlier captures have no replay key. New API writes require one.
alter table public.captures add column submission_key uuid;
alter table public.captures add unique (owner_id, project_id, submission_key);
grant insert (project_id, owner_id, submission_key, raw_text, hint_mode, type_hint) on public.captures to authenticated;
create policy insert_own_capture on public.captures for insert to authenticated
  with check (owner_id = (select auth.uid()) and submission_key is not null and exists
    (select from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create function public.save_capture(p_project uuid, p_key uuid, p_raw text, p_mode text, p_type public.record_type)
returns public.captures language plpgsql security invoker set search_path = '' as $$
declare
  saved public.captures;
  actor uuid := auth.uid();
begin
  if not exists(select from public.projects where id = p_project and owner_id = actor) then
    raise exception using errcode = 'PT404', message = 'Resource not found.';
  end if;
  insert into public.captures(owner_id, project_id, submission_key, raw_text, hint_mode, type_hint)
    values (actor, p_project, p_key, p_raw, p_mode, p_type)
    on conflict (owner_id, project_id, submission_key) do nothing returning * into saved;
  if not found then
    select * into strict saved from public.captures
      where owner_id = actor and project_id = p_project and submission_key = p_key;
    if (saved.raw_text, saved.hint_mode, saved.type_hint) is distinct from (p_raw, p_mode, p_type) then
      raise exception using errcode = 'PT409', message = 'Different submission.';
    end if;
  end if;
  return saved;
end $$;

-- Only the SHA-256 digest of the deployment-specific application write secret
-- is provisioned here. No authenticated caller has access to this table.
create table notewise_private.organization_writer (singleton boolean primary key check (singleton), digest bytea not null check (octet_length(digest) = 32));
revoke all on notewise_private.organization_writer from public, anon, authenticated;
create function notewise_private.is_organization_writer() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from notewise_private.organization_writer
    where digest = sha256(convert_to(nullif(current_setting('request.headers', true),'')::jsonb ->> 'x-notewise-writer','UTF8')))
$$;

create table public.organizations (
  capture_id uuid primary key,
  owner_id uuid not null,
  project_id uuid not null,
  unique(owner_id, project_id, capture_id),
  foreign key(owner_id, project_id, capture_id) references public.captures(owner_id, project_id, id) on delete cascade
);
create table public.capture_suggestions (
  id uuid primary key default gen_random_uuid(),
  capture_id uuid not null,
  project_id uuid not null,
  owner_id uuid not null,
  ordinal smallint not null check (ordinal between 1 and 6),
  type public.record_type not null,
  topic text check (char_length(topic) between 1 and 120),
  title text not null check (char_length(title) between 1 and 160),
  body text not null check (char_length(body) between 1 and 5000),
  source_excerpt text not null check (char_length(source_excerpt) between 1 and 5000),
  reason text not null check (char_length(reason) between 1 and 500),
  accepted_at timestamptz,
  unique(capture_id, ordinal),
  foreign key(owner_id, project_id, capture_id) references public.organizations(owner_id, project_id, capture_id) on delete cascade
);
alter table public.organizations enable row level security;
alter table public.capture_suggestions enable row level security;
revoke all on public.organizations, public.capture_suggestions from public, anon, authenticated;
grant select, insert on public.organizations, public.capture_suggestions to authenticated;
create policy read_organizations on public.organizations for select to authenticated using (owner_id = (select auth.uid()));
create policy write_organizations on public.organizations for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select notewise_private.is_organization_writer()));
create policy read_suggestions on public.capture_suggestions for select to authenticated using (owner_id = (select auth.uid()));
create policy write_suggestions on public.capture_suggestions for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select notewise_private.is_organization_writer()));

create function public.publish_organization(p_capture uuid, p_items jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  src public.captures;
  actor uuid := auth.uid();
  proposals jsonb;
begin
  if not notewise_private.is_organization_writer() then raise insufficient_privilege; end if;
  select * into src from public.captures where id = p_capture and owner_id = actor;
  if not found then raise exception using errcode = 'PT404', message = 'Resource not found.'; end if;
  insert into public.organizations values (src.id, actor, src.project_id)
    on conflict (capture_id) do nothing;
  if found then
    if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 6 or
      (src.hint_mode = 'locked' and jsonb_array_length(p_items) <> 1) then raise check_violation; end if;
    if exists(select from jsonb_array_elements(p_items) s where
      strpos(src.raw_text, s->>'sourceExcerpt') = 0 or
      (src.hint_mode = 'locked' and (s->>'type',s->>'body',s->>'sourceExcerpt') is distinct from
        (src.type_hint::text,src.raw_text,src.raw_text))) then raise check_violation; end if;
    insert into public.capture_suggestions(owner_id, project_id, capture_id, ordinal, type, topic, title, body, source_excerpt, reason)
      select actor, src.project_id, src.id, pos, (s->>'type')::public.record_type, s->>'topic', s->>'title',
        s->>'body', s->>'sourceExcerpt', s->>'reason' from jsonb_array_elements(p_items) with ordinality as item(s,pos);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'captureId', capture_id, 'type', type, 'topic', topic,
    'title', title, 'body', body, 'sourceExcerpt', source_excerpt, 'reason', reason) order by ordinal), '[]') into proposals
    from public.capture_suggestions where capture_id = src.id and owner_id = actor and accepted_at is null;
  return proposals;
end $$;

-- One counter per owner bounds provider calls across processes and concurrent retries.
create table notewise_private.ai_usage (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  minute timestamptz not null, calls integer not null
);
revoke all on notewise_private.ai_usage from public, anon, authenticated;
create function public.reserve_ai_call() returns boolean language plpgsql security definer set search_path = '' as $$
declare
  bucket timestamptz := date_trunc('minute', clock_timestamp());
begin
  if auth.uid() is null or not notewise_private.is_organization_writer() then raise insufficient_privilege; end if;
  insert into notewise_private.ai_usage as usage values (auth.uid(), bucket, 1)
    on conflict (owner_id) do update set minute = excluded.minute,
    calls = case when usage.minute < excluded.minute then 1 else usage.calls + 1 end
    where usage.minute < excluded.minute or usage.calls < 10;
  return found;
end $$;
revoke all on function public.save_capture(uuid,uuid,text,text,public.record_type),
  public.publish_organization(uuid,jsonb), public.reserve_ai_call() from public, anon, authenticated;
grant execute on function public.save_capture(uuid,uuid,text,text,public.record_type),
  public.publish_organization(uuid,jsonb), public.reserve_ai_call() to authenticated;
