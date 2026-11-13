-- Expose historical organizations as single-Capture runs, using capture_id as
-- their stable run ID. No regeneration or data-copy backfill is needed.
alter table public.capture_suggestions
  add column rejected_at timestamptz,
  add column created_at timestamptz not null default now(),
  add check (accepted_at is null or rejected_at is null);

-- The catalog starts empty. Catalog management is a later migration. No
-- authenticated write grants: a free-text v1 edit cannot allocate a Topic.
create table public.project_topics (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null, project_id uuid not null, name text not null check (char_length(name) between 1 and 120 and name=notewise_private.trim_text(name)),
  version integer not null default 1 check (version>0),
  unique(owner_id,project_id,id),
  foreign key(owner_id,project_id) references public.projects(owner_id,id) on delete cascade
);
alter table public.project_topics enable row level security;
revoke all on public.project_topics from public, anon, authenticated;
grant select on public.project_topics to authenticated;
create policy read_own_topics on public.project_topics for select to authenticated using (owner_id = (select auth.uid()));
create unique index project_topic_name on public.project_topics(project_id,lower(name));
alter table public.records add column topic_id uuid,
  add foreign key(owner_id,project_id,topic_id) references public.project_topics(owner_id,project_id,id);
alter table public.projects add column catalog_version integer not null default 1;

create table notewise_private.review_receipts (
  owner_id uuid not null, project_id uuid not null, capture_id uuid not null,
  operation text not null, key uuid not null, payload jsonb not null, result jsonb not null,
  primary key(owner_id,capture_id,operation,key),
  foreign key(owner_id,project_id,capture_id) references public.captures(owner_id,project_id,id) on delete cascade
);
revoke all on notewise_private.review_receipts from public, anon, authenticated;
alter table notewise_private.review_receipts enable row level security;

-- Private helper. Its callers have already authorized and locked the parent.
create function notewise_private.insert_reviewed_record(
  p_project uuid, src public.captures, excerpt text, fields jsonb
) returns jsonb language plpgsql set search_path = '' as $$
declare
  saved public.records;
  assigned public.project_topics;
  locked boolean := coalesce(src.hint_mode = 'locked',false);
begin
  if jsonb_typeof(fields) is distinct from 'object' or
    fields - array['type','topic','title','body','confirmDecision','unlockType'] <> '{}'::jsonb or
    not (fields ?& array['type','topic','title','body']) or
    jsonb_typeof(fields->'title') <> 'string' or jsonb_typeof(fields->'body') <> 'string' or
    jsonb_typeof(fields->'type') <> 'string' or jsonb_typeof(fields->'topic') not in ('string','null') or
    (fields ? 'confirmDecision' and fields->'confirmDecision' <> 'true') or
    ((fields->>'type' = 'decision') <> (fields ? 'confirmDecision')) or
    (fields ? 'unlockType' and (not locked or fields->'unlockType' <> 'true')) or
    (locked and not fields ? 'unlockType' and fields->>'type' <> src.type_hint::text) then
    raise exception using errcode='PT400', message='Invalid reviewed fields, lock or Decision confirmation.';
  end if;
  select * into assigned from public.project_topics where project_id=p_project and owner_id=auth.uid()
    and lower(name)=lower(notewise_private.trim_text(fields->>'topic'));
  insert into public.records(owner_id,project_id,capture_id,source_excerpt,type,topic,topic_id,title,body,type_locked)
    values(auth.uid(),p_project,src.id,excerpt,(fields->>'type')::public.record_type,
      coalesce(assigned.name,notewise_private.trim_text(fields->>'topic')),assigned.id,
      notewise_private.trim_text(fields->>'title'),fields->>'body',locked and not fields ? 'unlockType')
    returning * into saved;
  return jsonb_build_object('id',saved.id,'projectId',saved.project_id,'captureId',saved.capture_id,'sourceExcerpt',saved.source_excerpt,
    'type',saved.type,'topic',saved.topic,'title',saved.title,'body',saved.body,'typeLocked',saved.type_locked,
    'taskDone',saved.task_done,'version',saved.version,'createdAt',to_char(saved.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'updatedAt',to_char(saved.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
end $$;
revoke all on function notewise_private.insert_reviewed_record from public,anon,authenticated;

create function public.manual_record(p_project uuid, p_fields jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare src public.captures;
begin
  if not exists(select from public.projects where id=p_project and owner_id=auth.uid()) then
    raise exception using errcode='PT404',message='Resource not found.';
  end if;
  if p_fields->>'captureId' is not null then
    select * into src from public.captures where owner_id=auth.uid() and project_id=p_project and id=(p_fields->>'captureId')::uuid;
    if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
  end if;
  return notewise_private.insert_reviewed_record(p_project,src,src.raw_text,p_fields-'captureId');
end $$;

create function public.review_capture(p_project uuid,p_capture uuid,p_key uuid,p_operation text,p_items jsonb,p_catalog integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  src public.captures;
  proposal public.capture_suggestions;
  receipt notewise_private.review_receipts;
  result jsonb := '[]';
  payload jsonb := jsonb_build_array(p_items,p_catalog);
  item jsonb;
  fields jsonb;
  record_data jsonb;
  proposal_id uuid;
  topic_name text;
  decision text;
begin
  -- Serialize approvals on this Capture, including requests with different
  -- keys/API versions. A waiter sees the committed receipt and terminal state.
  select * into src from public.captures where owner_id=auth.uid() and project_id=p_project and id=p_capture for update;
  if not found or not exists(select from public.organizations where owner_id=auth.uid() and project_id=p_project and capture_id=p_capture) then
    raise exception using errcode='PT404',message='Resource not found.';
  end if;
  if p_key is null or p_operation is null or p_operation not in ('accept','review') or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception using errcode='PT400',message='Invalid review.';
  end if;
  select * into receipt from notewise_private.review_receipts where owner_id=auth.uid() and capture_id=p_capture and operation=p_operation and key=p_key;
  if found then
    if receipt.payload <> payload then raise exception using errcode='PT409',message='idempotencyConflict'; end if;
    return receipt.result;
  end if;
  if jsonb_array_length(p_items) not between 1 and (case when p_operation='accept' then 6 else 100 end) then
    raise exception using errcode='PT400',message='Invalid item count.';
  end if;
  if p_operation='review' and p_catalog is distinct from
      (select catalog_version from public.projects where id=p_project and owner_id=auth.uid() for share) then
    raise exception using errcode='PT409',message='staleVersion';
  end if;
  -- Validate the entire ID list before terminal-state checks. A malformed
  -- batch remains a validation error even when its first ID was consumed.
  if exists (
    select 1 from jsonb_array_elements(p_items) as entry(item)
    group by (entry.item->>(case p_operation when 'accept' then 'suggestionId' else 'proposalId' end))::uuid
    having count(*) > 1
  ) then raise exception using errcode='PT400',message='Duplicate proposal ID.'; end if;
  for item in select value from jsonb_array_elements(p_items) loop
    if p_operation='accept' then
      proposal_id := (item->>'suggestionId')::uuid;
      decision := 'accept';
      fields := item-'suggestionId';
    else
      proposal_id := (item->>'proposalId')::uuid;
      decision := item->>'action';
      if decision is null or decision not in ('accept','reject') or
        item - array['proposalId','expectedVersion','action','fields','confirmDecision','unlockType'] <> '{}'::jsonb or
        jsonb_typeof(item->'expectedVersion') is distinct from 'number' or
        (decision='reject' and item ?| array['fields','confirmDecision','unlockType']) then
        raise exception using errcode='PT400',message='Invalid review action.';
      end if;
    end if;
    if proposal_id is null then raise exception using errcode='PT400',message='Invalid or duplicate proposal ID.'; end if;
    select * into proposal from public.capture_suggestions where id=proposal_id and owner_id=auth.uid() and project_id=p_project and capture_id=p_capture;
    if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
    if proposal.accepted_at is not null then raise exception using errcode='PT409',message='alreadyAccepted'; end if;
    if proposal.rejected_at is not null or (p_operation='review' and (item->'expectedVersion') <> '1'::jsonb) then
      raise exception using errcode='PT409',message='staleVersion';
    end if;
    if decision='reject' then
      update public.capture_suggestions set rejected_at=now() where id=proposal_id;
      record_data := null;
    else
      if p_operation='review' then
        fields := item->'fields';
        if jsonb_typeof(fields) is distinct from 'object' or not fields ? 'topicId' or
          fields-array['type','title','body','topicId'] <> '{}'::jsonb then
          raise exception using errcode='PT400',message='Invalid reviewed fields.';
        end if;
        topic_name := null;
        if fields->>'topicId' is not null then
          select name into topic_name from public.project_topics where owner_id=auth.uid() and project_id=p_project and id=(fields->>'topicId')::uuid;
          if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
        end if;
        fields := (fields-'topicId') || jsonb_build_object('topic',topic_name) || (item-array['action','expectedVersion','proposalId','fields']);
      end if;
      record_data := notewise_private.insert_reviewed_record(p_project,src,proposal.source_excerpt,fields);
      update public.capture_suggestions set accepted_at=now() where id=proposal_id;
    end if;
    if p_operation='review' then
      result := result || jsonb_build_array(jsonb_build_object('proposalId',proposal_id,'recordId',record_data->'id',
        'status',case decision when 'accept' then 'accepted' else 'rejected' end));
    else
      result := result || jsonb_build_array(record_data);
    end if;
  end loop;
  insert into notewise_private.review_receipts values(auth.uid(),p_project,p_capture,p_operation,p_key,payload,result);
  return result;
end $$;
revoke all on function public.manual_record, public.review_capture from public,anon,authenticated;
grant execute on function public.manual_record, public.review_capture to authenticated;

-- Literal substring filtering avoids treating user text as a PostgREST
-- expression or SQL LIKE pattern. The caller's records RLS policy applies.
create function public.find_reviewed_records(p_project uuid,p_type public.record_type,p_topic text,p_unknown boolean,p_search text)
returns setof public.records language sql stable security invoker set search_path = '' as $$
  select r.* from public.records r where r.owner_id=auth.uid() and r.project_id=p_project
    and (p_type is null or r.type=p_type)
    and (p_topic is null or lower(r.topic)=lower(p_topic))
    and (not p_unknown or r.topic is null)
    and (p_search is null or strpos(lower(r.title),lower(p_search))>0 or strpos(lower(r.body),lower(p_search))>0)
$$;
revoke all on function public.find_reviewed_records from public,anon;
grant execute on function public.find_reviewed_records to authenticated;
