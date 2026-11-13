begin;
insert into auth.users(id) values ('aaaaaaaa-0000-4000-8000-000000000001'), ('bbbbbbbb-0000-4000-8000-000000000001');
insert into public.projects(id,owner_id,name) values
 ('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','One'),
 ('aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Two');
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);

do $$
declare
  project uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  other_project uuid := 'aaaaaaaa-0000-4000-8000-000000000003';
  key uuid := gen_random_uuid();
  cmd jsonb := '{"name":"  Books  ","expectedCatalogVersion":1}';
  form jsonb := '{"type":"reference","title":"Reading","body":"Original text","topic":"Archive"}';
  first_result jsonb;
  result jsonb;
  preview jsonb;
  merge_body jsonb;
  src uuid;
  dest uuid;
  cap public.captures;
  original uuid;
begin
  cap := public.save_capture(project,gen_random_uuid(),'Original text','auto',null);
  original := (public.manual_record(project,form || jsonb_build_object('captureId',cap.id))->>'id')::uuid;
  first_result := public.mutate_topic(project,'create',null,key,cmd);
  src := (first_result#>>'{topics,0,id}')::uuid;
  if src is null or first_result#>>'{topics,0,name}' <> 'Books' or first_result->>'version' <> '2' then raise exception 'Invalid catalog'; end if;
  if public.mutate_topic(project,'create',null,key,jsonb_set(cmd,'{name}','"Books"')) <> first_result then raise exception 'Normalized replay failed'; end if;
  begin
    perform public.mutate_topic(project,'create',null,key,jsonb_set(cmd,'{name}','"Other"'));
    raise exception 'Receipt reused';
  exception when sqlstate 'PT409' then if sqlerrm <> 'idempotencyConflict' then raise; end if; end;
  begin
    perform public.mutate_topic(project,'create',null,gen_random_uuid(),'{"name":"bOoKs","expectedCatalogVersion":2}');
    raise exception 'Duplicate name';
  exception when sqlstate 'PT409' then if sqlerrm <> 'topicNameConflict' then raise; end if; end;
  result := public.mutate_topic(project,'create',null,gen_random_uuid(),'{"name":"Design","expectedCatalogVersion":2}');
  dest := (result#>>'{topics,1,id}')::uuid;
  perform public.mutate_topic(project,'create',null,gen_random_uuid(),'{"name":"Third","expectedCatalogVersion":3}');
  perform public.mutate_topic(project,'create',null,gen_random_uuid(),'{"name":"Fourth","expectedCatalogVersion":4}');
  begin
    perform public.mutate_topic(project,'create',null,gen_random_uuid(),'{"name":"Fifth","expectedCatalogVersion":5}');
    raise exception 'Cap bypassed';
  exception when sqlstate 'PT409' then if sqlerrm <> 'topicLimit' then raise; end if; end;
  if not exists(select from public.records where id=original and topic='Archive' and topic_id is null) then raise exception 'Legacy label lost'; end if;
  if (select jsonb_agg(to_jsonb(l)) from public.legacy_topic_labels(project,null,25) l)
    is distinct from '[{"label":"Archive","recordCount":1}]'::jsonb then raise exception 'Legacy listing'; end if;
  if exists(select from public.legacy_topic_labels(project,'Archive',1)) then raise exception 'Legacy continuation'; end if;
  begin
    insert into public.project_topics(owner_id,project_id,name) values(auth.uid(),project,'Unapproved');
    raise exception 'Direct Topic write bypassed catalog';
  exception when insufficient_privilege then null; end;
  begin
    perform public.mutate_topic(project,'create',null,gen_random_uuid(),'{"name":" uNassigned ","expectedCatalogVersion":5}');
    raise exception 'Reserved Topic label';
  exception when sqlstate 'PT400' then null; end;
  begin
    perform public.mutate_topic(project,'rename',src,gen_random_uuid(),'{"name":"Books","expectedVersion":2,"expectedCatalogVersion":5}');
    raise exception 'Stale Topic version';
  exception when sqlstate 'PT409' then if sqlerrm <> 'staleVersion' then raise; end if; end;
  result := public.mutate_topic(project,'map',null,gen_random_uuid(),jsonb_build_object('legacyLabel','Archive','topicId',src,'expectedCatalogVersion',5));
  if result <> '{"mappedRecords":1}' then raise exception 'Mapping count'; end if;
  result := public.mutate_topic(project,'rename',src,gen_random_uuid(),'{"name":"Library","expectedCatalogVersion":5,"expectedVersion":1}');
  if result->>'version' <> '6' or not exists(select from public.records where id=original and topic='Library' and topic_id=src and version=3) then raise exception 'Rename projection'; end if;
  preview := public.topic_merge_preview(project,src,dest);
  if preview->>'affectedRecords' <> '1' then raise exception 'Preview count'; end if;
  merge_body := (preview - array['sourceId','affectedRecords']) || '{"confirm":true}';
  perform public.manual_record(project,jsonb_set(form,'{topic}','"liBRary"'));
  begin
    perform public.mutate_topic(project,'merge',src,gen_random_uuid(),merge_body);
    raise exception 'Stale membership accepted';
  exception when sqlstate 'PT409' then if sqlerrm <> 'staleVersion' then raise; end if; end;
  merge_body := (public.topic_merge_preview(project,src,dest) - array['sourceId','affectedRecords']) || '{"confirm":true}';
  begin
    perform public.mutate_topic(project,'merge',src,gen_random_uuid(),merge_body || '{"confirm":false}');
    raise exception 'Unconfirmed merge';
  exception when sqlstate 'PT400' then null; end;
  key := gen_random_uuid();
  result := public.mutate_topic(project,'merge',src,key,merge_body);
  if public.mutate_topic(project,'merge',src,key,merge_body) <> result or jsonb_array_length(result->'topics') <> 3 then raise exception 'Merge replay/count'; end if;
  if not exists(select from public.records where id=original and topic='Design' and topic_id=dest and version=4 and capture_id=cap.id and source_excerpt=cap.raw_text and type='reference') then raise exception 'Merge lost source'; end if;
  if exists(select from public.records where topic_id=src) then raise exception 'Merge left references'; end if;
  begin
    perform public.mutate_topic(other_project,'map',null,gen_random_uuid(),jsonb_build_object('legacyLabel','Archive','topicId',dest,'expectedCatalogVersion',1));
    raise exception 'Cross-project mapping';
  exception when sqlstate 'PT404' then null; end;
  result := public.manual_record(project,jsonb_set(form,'{topic}','"Library"'));
  if result->>'topic' <> 'Library' or not exists(select from public.records where id=(result->>'id')::uuid and topic_id is null)
    then raise exception 'Retired label treated as active'; end if;
  perform set_config('request.jwt.claim.sub','bbbbbbbb-0000-4000-8000-000000000001',true);
  if exists(select from public.project_topics) then raise exception 'Catalog leaked via RLS'; end if;
  begin
    perform public.mutate_topic(project,'merge',src,key,merge_body);
    raise exception 'Foreign receipt replay';
  exception when sqlstate 'PT404' then null; end;
end $$;
rollback;
