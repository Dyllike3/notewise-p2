-- project_topics continues to contain only active, approved Topics. Moving a
-- merged Topic into private history preserves its identity while keeping all
-- existing v1 name lookups and v2 Topic FK lookups restricted to active rows.
create table notewise_private.retired_topics (
  id uuid primary key, owner_id uuid not null, project_id uuid not null,
  name text not null, version integer not null, destination_id uuid not null,
  retired_at timestamptz not null default now(),
  foreign key(owner_id,project_id) references public.projects(owner_id,id) on delete cascade
);
create table notewise_private.topic_receipts (
  project_id uuid not null, owner_id uuid not null, operation text not null,
  parent_id uuid not null, key uuid not null, body jsonb not null, result jsonb not null,
  primary key(owner_id,project_id,operation,parent_id,key),
  foreign key(owner_id,project_id) references public.projects(owner_id,id) on delete cascade
);
-- Deployment-local entropy for merge previews. Preview GETs make no writes.
create table notewise_private.topic_preview_secret (singleton boolean primary key check(singleton), salt uuid not null);
insert into notewise_private.topic_preview_secret values(true,gen_random_uuid());
revoke all on notewise_private.topic_receipts,notewise_private.retired_topics,notewise_private.topic_preview_secret from public,anon,authenticated;
alter table notewise_private.topic_receipts enable row level security;
alter table notewise_private.retired_topics enable row level security;
alter table notewise_private.topic_preview_secret enable row level security;
create index record_topic_membership on public.records(project_id,topic_id,id);
create index record_legacy_labels on public.records(project_id,topic collate "C") where topic_id is null and topic is not null;

create function public.topic_catalog(p_project uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
  select jsonb_build_object('version',p.catalog_version,'maxActive',4,'topics',coalesce((
    select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'projectId',p.id,'version',t.version)
      order by lower(t.name) collate "C",t.id)
    from public.project_topics t where t.project_id=p.id and t.owner_id=auth.uid()),'[]'::jsonb))
    into result from public.projects p where p.id=p_project and p.owner_id=auth.uid();
  if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
  return result;
end $$;

create function public.topic_merge_preview(p_project uuid,p_source uuid,p_destination uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare revision integer; pair_versions integer[]; signature text; affected integer;
begin
  select catalog_version into revision from public.projects where owner_id=auth.uid() and id=p_project;
  if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
  if p_source=p_destination then raise exception using errcode='PT400',message='Choose distinct Topics.'; end if;
  select array[s.version,d.version] into pair_versions from public.project_topics s,public.project_topics d
    where s.id=p_source and d.id=p_destination and s.project_id=p_project and d.project_id=p_project
    and s.owner_id=auth.uid() and d.owner_id=auth.uid();
  if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
  select count(*),encode(sha256(convert_to(jsonb_build_array(auth.uid(),p_project,p_source,p_destination,
    revision,pair_versions,string_agg(r.id::text||':'||r.version,',' order by r.id),
    (select salt from notewise_private.topic_preview_secret))::text,'UTF8')),'hex')
    into affected,signature from public.records r where owner_id=auth.uid() and project_id=p_project and topic_id=p_source;
  return jsonb_build_object('sourceId',p_source,'destinationId',p_destination,'affectedRecords',affected,
    'expectedCatalogVersion',revision,'previewToken',signature);
end $$;

create function public.legacy_topic_labels(p_project uuid,p_after text,p_limit integer)
returns table(label text,"recordCount" bigint) language plpgsql stable security invoker set search_path='' as $$
begin
  if not exists(select from public.projects where id=p_project and owner_id=auth.uid()) then
    raise exception using errcode='PT404',message='Resource not found.'; end if;
  if p_limit is null or p_limit not between 1 and 101 then raise exception using errcode='PT400',message='Invalid limit.'; end if;
  return query select r.topic collate "C",count(*) from public.records r
    where r.owner_id=auth.uid() and r.project_id=p_project and r.topic_id is null and r.topic is not null
      and (p_after is null or r.topic collate "C" > p_after)
    group by r.topic collate "C" order by r.topic collate "C" limit p_limit;
end $$;

create function public.mutate_topic(p_project uuid,p_operation text,p_source uuid,p_key uuid,p_body jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  revision integer;
  source_topic public.project_topics;
  dest public.project_topics;
  receipt notewise_private.topic_receipts;
  name_value text;
  dest_id uuid;
  dest_field text;
  allowed text[];
  result jsonb;
  affected integer;
begin
  -- Serializes the version/cap predicate, receipt and all projection writes.
  select catalog_version into revision from public.projects where owner_id=actor and id=p_project for no key update;
  if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
  allowed := case p_operation
    when 'create' then array['name','expectedCatalogVersion']
    when 'rename' then array['name','expectedCatalogVersion','expectedVersion']
    when 'merge' then array['destinationId','expectedCatalogVersion','previewToken','confirm']
    when 'map' then array['legacyLabel','topicId','expectedCatalogVersion'] end;
  if allowed is null or p_key is null or jsonb_typeof(p_body) is distinct from 'object'
    or not (p_body ?& allowed) or p_body-allowed <> '{}'
    or ((p_operation in ('rename','merge')) <> (p_source is not null))
    or jsonb_typeof(p_body->'expectedCatalogVersion') <> 'number'
    or (p_body->>'expectedCatalogVersion') !~ '^[1-9][0-9]*$' then
    raise exception using errcode='PT400',message='Invalid Topic request.'; end if;

  if p_operation in ('create','rename') then
    name_value := notewise_private.trim_text(p_body->>'name');
    if jsonb_typeof(p_body->'name') <> 'string' or char_length(name_value) not between 1 and 120
      or lower(name_value)='unassigned' then raise exception using errcode='PT400',message='Invalid Topic name.'; end if;
    p_body := jsonb_set(p_body,'{name}',to_jsonb(name_value));
    if p_operation='rename' and (jsonb_typeof(p_body->'expectedVersion') <> 'number'
      or (p_body->>'expectedVersion') !~ '^[1-9][0-9]*$') then raise exception using errcode='PT400',message='Invalid Topic version.'; end if;
  else
    dest_field := case when p_operation='merge' then 'destinationId' else 'topicId' end;
    if jsonb_typeof(p_body->dest_field) <> 'string' then raise exception using errcode='PT400',message='Invalid Topic ID.'; end if;
    dest_id := (p_body->>dest_field)::uuid;
    p_body := jsonb_set(p_body,array[dest_field],to_jsonb(dest_id));
    if p_operation='merge' and (p_body->'confirm' <> 'true'::jsonb or jsonb_typeof(p_body->'previewToken') <> 'string'
      or dest_id=p_source) then raise exception using errcode='PT400',message='Confirm a merge of distinct Topics.'; end if;
    if p_operation='map' and (jsonb_typeof(p_body->'legacyLabel') <> 'string'
      or char_length(p_body->>'legacyLabel') not between 1 and 120) then raise exception using errcode='PT400',message='Invalid legacy label.'; end if;
  end if;

  if p_source is not null then
    select * into source_topic from public.project_topics where id=p_source and owner_id=actor and project_id=p_project;
    if not found and not exists(select from notewise_private.retired_topics where id=p_source and owner_id=actor and project_id=p_project) then
      raise exception using errcode='PT404',message='Resource not found.'; end if;
  end if;
  select * into receipt from notewise_private.topic_receipts where owner_id=actor and project_id=p_project and operation=p_operation
    and parent_id=coalesce(p_source,p_project) and key=p_key;
  if found then
    if receipt.body <> p_body then raise exception using errcode='PT409',message='idempotencyConflict'; end if;
    return receipt.result;
  end if;
  if p_source is not null and source_topic.id is null then raise exception using errcode='PT404',message='Resource not found.'; end if;
  if dest_id is not null then
    select * into dest from public.project_topics where id=dest_id and owner_id=actor and project_id=p_project;
    if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
  end if;
  if revision::numeric <> (p_body->>'expectedCatalogVersion')::numeric or
    (p_operation='rename' and source_topic.version::numeric <> (p_body->>'expectedVersion')::numeric) then
    raise exception using errcode='PT409',message='staleVersion'; end if;

  if p_operation in ('create','rename') and exists(select from public.project_topics where project_id=p_project
      and lower(name)=lower(name_value) and id is distinct from p_source) then
    raise exception using errcode='PT409',message='topicNameConflict'; end if;
  case p_operation
    when 'create' then
      if (select count(*) from public.project_topics where project_id=p_project) >= 4 then
        raise exception using errcode='PT409',message='topicLimit'; end if;
      insert into public.project_topics(owner_id,project_id,name) values(actor,p_project,name_value);
    when 'rename' then
      update public.project_topics set name=name_value,version=version+1 where id=p_source;
      update public.records set topic=name_value where owner_id=actor and project_id=p_project and topic_id=p_source;
    when 'merge' then
      -- A Record editor may already hold a row lock without touching the
      -- catalog. Wait for all source rows before reading the preview again.
      -- The Project lock also prevents newly accepted Records entering the set.
      perform r.id from public.records r where r.owner_id=actor and r.project_id=p_project and r.topic_id=p_source
        order by r.id for update;
      if public.topic_merge_preview(p_project,p_source,dest_id)->>'previewToken' <> p_body->>'previewToken' then
        raise exception using errcode='PT409',message='staleVersion'; end if;
      update public.records set topic_id=dest_id,topic=dest.name where owner_id=actor and project_id=p_project and topic_id=p_source;
      insert into notewise_private.retired_topics(id,owner_id,project_id,name,version,destination_id)
        values(p_source,actor,p_project,source_topic.name,source_topic.version+1,dest_id);
      delete from public.project_topics where id=p_source;
      update public.project_topics set version=version+1 where id=dest_id;
    when 'map' then
      update public.records set topic_id=dest_id,topic=dest.name where owner_id=actor and project_id=p_project and topic_id is null
        and topic collate "C"=p_body->>'legacyLabel';
      get diagnostics affected=row_count;
      result := jsonb_build_object('mappedRecords',affected);
  end case;
  if p_operation <> 'map' then
    update public.projects set catalog_version=catalog_version+1 where id=p_project;
    result := public.topic_catalog(p_project);
  end if;
  insert into notewise_private.topic_receipts(owner_id,project_id,operation,parent_id,key,body,result)
    values(actor,p_project,p_operation,coalesce(p_source,p_project),p_key,p_body,result);
  return result;
end $$;

revoke all on function public.topic_catalog,public.topic_merge_preview,public.legacy_topic_labels,public.mutate_topic from public,anon;
grant execute on function public.topic_catalog,public.topic_merge_preview,public.legacy_topic_labels,public.mutate_topic to authenticated;

-- Issue #6 resolves a reviewed label before inserting the Record. Acquire the
-- shared Project lock BEFORE that lookup on both v1 acceptance and manual
-- creation. Concurrent catalog changes take the conflicting NO KEY UPDATE lock.
alter function notewise_private.insert_reviewed_record(uuid,public.captures,text,jsonb) rename to insert_reviewed_record_locked;
create function notewise_private.insert_reviewed_record(p_project uuid,src public.captures,excerpt text,fields jsonb)
returns jsonb language plpgsql set search_path='' as $$
begin
  perform 1 from public.projects where owner_id=auth.uid() and id=p_project for share;
  if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
  return notewise_private.insert_reviewed_record_locked(p_project,src,excerpt,fields);
end $$;
revoke all on function notewise_private.insert_reviewed_record from public,anon,authenticated;
