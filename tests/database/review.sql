begin;
insert into auth.users(id) values ('aaaaaaaa-0000-4000-8000-000000000001'), ('bbbbbbbb-0000-4000-8000-000000000001');
insert into public.projects(id,owner_id,name) values
 ('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','One'),
 ('aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Two');
insert into notewise_private.organization_writer values (true,sha256(convert_to('isolated-fixture','UTF8')));
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);
do $$
declare
  parent uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  other_project uuid := 'aaaaaaaa-0000-4000-8000-000000000003';
  cap public.captures;
  key uuid := gen_random_uuid();
  items jsonb;
  props jsonb;
  saved jsonb;
  fields jsonb := '{"type":"idea","topic":"legacy label","title":"Edited","body":"Edited body"}';
  candidate jsonb := '{"type":"idea","topic":null,"title":"Original","body":"original","sourceExcerpt":"original","reason":"Quoted."}';
begin
  cap := public.save_capture(parent,gen_random_uuid(),' original ','auto',null);
  perform set_config('request.headers','{"x-notewise-writer":"isolated-fixture"}',true);
  props := public.publish_organization(cap.id,jsonb_build_array(candidate,candidate,candidate));
  perform set_config('request.headers','{}',true);
  items := jsonb_build_array(fields || jsonb_build_object('suggestionId',props->0->>'id'));
  begin
    perform public.review_capture(parent,cap.id,key,'accept',items || jsonb_build_array(fields || jsonb_build_object('suggestionId',gen_random_uuid())));
    raise exception 'Accepted foreign ID';
  exception when sqlstate 'PT404' then null; end;
  if exists(select from public.records) then raise exception 'Partial acceptance'; end if;
  saved := public.review_capture(parent,cap.id,key,'accept',items);
  if jsonb_array_length(saved) <> 1 or saved->0->>'sourceExcerpt' <> 'original' or saved->0->>'title' <> 'Edited'
    or public.review_capture(parent,cap.id,key,'accept',items) <> saved then raise exception 'Incorrect edited record, provenance or replay'; end if;
  begin
    perform public.review_capture(parent,cap.id,key,'accept',jsonb_build_array(fields || jsonb_build_object('suggestionId',props->1->>'id')));
    raise exception 'Changed payload replay';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.review_capture(parent,cap.id,gen_random_uuid(),'accept',items);
    raise exception 'Duplicate approval';
  exception when sqlstate 'PT409' then null; end;
  perform public.review_capture(parent,cap.id,gen_random_uuid(),'review',jsonb_build_array(jsonb_build_object('action','reject','expectedVersion',1,'proposalId',props->1->>'id')),1);
  begin
    perform public.review_capture(parent,cap.id,gen_random_uuid(),'accept',jsonb_build_array(fields || jsonb_build_object('suggestionId',props->1->>'id')));
    raise exception 'Accepted rejected item';
  exception when sqlstate 'PT409' then null; end;
  if (select count(*) from public.records) <> 1 then raise exception 'Unapproved record'; end if;
  begin
    perform public.manual_record(other_project,fields || jsonb_build_object('captureId',cap.id));
    raise exception 'Cross-project provenance';
  exception when sqlstate 'PT404' then null; end;
  saved := public.manual_record(parent,fields || jsonb_build_object('captureId',cap.id));
  if saved->>'sourceExcerpt' is distinct from cap.raw_text or saved->>'captureId' is distinct from cap.id::text then raise exception 'Manual source lost'; end if;
  -- Approval through the second API consumes the very same stable ID.
  perform public.review_capture(parent,cap.id,gen_random_uuid(),'review',jsonb_build_array(jsonb_build_object(
    'action','accept','expectedVersion',1,'proposalId',props->2->>'id','fields',(fields-'topic')||'{"topicId":null}'::jsonb)),1);
  begin
    perform public.review_capture(parent,cap.id,gen_random_uuid(),'accept',jsonb_build_array(fields || jsonb_build_object('suggestionId',props->2->>'id')));
    raise exception 'v1 reused a v2 acceptance';
  exception when sqlstate 'PT409' then
    if sqlerrm <> 'alreadyAccepted' then raise; end if;
  end;
  begin
    perform public.manual_record(parent,fields || '{"sourceExcerpt":"fabricated"}'::jsonb);
    raise exception 'Spoofed provenance';
  exception when sqlstate 'PT400' then null; end;
  begin
    perform public.manual_record(parent,fields || '{"type":"decision"}'::jsonb);
    raise exception 'Unconfirmed Decision';
  exception when sqlstate 'PT400' then null; end;
  begin
    perform public.review_capture(parent,cap.id,gen_random_uuid(),'accept',items || items);
    raise exception 'Duplicate input';
  exception when sqlstate 'PT400' then null; end;
  if exists(select from public.project_topics) then raise exception 'v1 silently created a Topic'; end if;
  if (select raw_text from public.captures where id=cap.id) <> ' original ' then raise exception 'Capture changed'; end if;
  declare locked_capture public.captures;
  begin
    locked_capture := public.save_capture(parent,gen_random_uuid(),'Maybe use PostgreSQL','locked','decision');
    begin
      perform public.manual_record(parent,fields || jsonb_build_object('captureId',locked_capture.id));
      raise exception 'Changed locked Type';
    exception when sqlstate 'PT400' then null; end;
    saved := public.manual_record(parent,fields || jsonb_build_object('captureId',locked_capture.id,'unlockType',true));
    if saved->>'typeLocked' <> 'false' then raise exception 'Explicit unlock lost'; end if;
    saved := public.manual_record(parent,fields || jsonb_build_object('captureId',locked_capture.id,'type','decision','confirmDecision',true));
    if saved->>'typeLocked' <> 'true' then raise exception 'Decision lock lost'; end if;
  end;
  perform set_config('request.jwt.claim.sub','bbbbbbbb-0000-4000-8000-000000000001',true);
  if exists(select from public.records) then raise exception 'Foreign records visible'; end if;
  begin
    perform public.review_capture(parent,cap.id,key,'accept',items);
    raise exception 'Replayed foreign receipt';
  exception when sqlstate 'PT404' then null; end;
end $$;
rollback;
