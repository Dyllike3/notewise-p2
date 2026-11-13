begin;
insert into auth.users(id) values ('aaaaaaaa-0000-4000-8000-000000000001'),('bbbbbbbb-0000-4000-8000-000000000001');
insert into public.projects(id,owner_id,name) values
 ('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','Workspace'),
 ('aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Other');
insert into notewise_private.organization_writer values(true,sha256(convert_to('isolated-fixture','UTF8')));
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);
select set_config('request.headers','{"x-notewise-writer":"isolated-fixture"}',true);
do $$
declare
 p uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
 src public.captures;
 old public.captures;
 rec uuid;
 other uuid;
 ctx uuid;
 key uuid := gen_random_uuid();
 advance_key uuid;
 id uuid;
 run jsonb;
 claim jsonb;
 result jsonb;
 proposal jsonb;
 approved jsonb;
 input jsonb := '{"scope":{"mode":"new"},"includeRecordContext":true}';
 candidate jsonb := '{"type":"idea","topic":null,"title":"Maybe","body":"Maybe use PostgreSQL","sourceExcerpt":"Maybe use PostgreSQL","reason":"Tentative wording."}';
 fields jsonb := '{"type":"idea","title":"Maybe","body":"Maybe use PostgreSQL","topicId":null}';
begin
 old:=public.save_capture(p,gen_random_uuid(),'old','auto',null);
 perform public.publish_organization(old.id,'[]');
 src:=public.save_capture(p,gen_random_uuid(),'Maybe use PostgreSQL','auto',null);
 rec:=(public.manual_record(p,'{"type":"unsorted","topic":null,"title":"Note","body":"Maybe use PostgreSQL"}')->>'id')::uuid;
 ctx:=(public.manual_record(p,'{"type":"reference","topic":null,"title":"Other","body":"Context only"}')->>'id')::uuid;
 other:=(public.manual_record('aaaaaaaa-0000-4000-8000-000000000003','{"type":"idea","topic":null,"title":"Foreign","body":"Other project"}')->>'id')::uuid;
 run:=public.start_organization_run(p,key,input);
 id:=(run->>'id')::uuid;
 if run->>'totalTargets'<>'1' or run->>'generation'<>'queued' or public.start_organization_run(p,key,input)<>run then raise exception 'New snapshot/replay'; end if;
 perform public.save_capture(p,gen_random_uuid(),'After freeze','auto',null);
 advance_key:=gen_random_uuid();
 claim:=public.claim_run_checkpoint(p,id,advance_key,1);
 if claim#>>'{target,id}'<>src.id::text or jsonb_array_length(claim->'context')>8 or
    exists(select from jsonb_array_elements(claim->'context') x where x->>'id'=other::text) then raise exception 'Scope leak'; end if;
 begin
   perform public.claim_run_checkpoint(p,id,gen_random_uuid(),1);
   raise exception 'Parallel lease issued';
 exception when sqlstate 'PT409' then if sqlerrm<>'operationInProgress' then raise; end if; end;
 result:=public.finish_run_checkpoint(p,id,(claim->>'lease')::uuid,null,'aiUnavailable');
 if result->>'generation'<>'failed' or result->>'completedTargets'<>'0' then raise exception 'Failed checkpoint lost'; end if;
 begin
   perform public.finish_run_checkpoint(p,id,(claim->>'lease')::uuid,'[]',null);
   raise exception 'Unfenced late worker';
 exception when sqlstate 'PT409' then null; end;
 advance_key:=gen_random_uuid();
 claim:=public.claim_run_checkpoint(p,id,advance_key,(result->>'version')::int);
 result:=public.finish_run_checkpoint(p,id,(claim->>'lease')::uuid,jsonb_build_array(candidate),null);
 if result->>'generation'<>'finished' or result->>'completedTargets'<>'1' or
    public.claim_run_checkpoint(p,id,advance_key,(claim->>'expectedVersion')::int)->'result'<>result then raise exception 'Checkpoint replay'; end if;
 proposal:=public.publish_organization(src.id,'[]')->0;
 approved:=public.review_organization_run(p,id,gen_random_uuid(),jsonb_build_object('expectedCatalogVersion',1,'items',jsonb_build_array(
   jsonb_build_object('action','accept','proposalId',proposal->>'id','expectedVersion',1,'fields',fields))));
 if approved->0->>'recordId' is null then raise exception 'Missing Record'; end if;
 begin
   perform public.review_capture(p,src.id,gen_random_uuid(),'accept',jsonb_build_array((fields-'topicId')||
     jsonb_build_object('topic',null,'suggestionId',proposal->>'id')));
   raise exception 'Duplicate v1 acceptance';
 exception when sqlstate 'PT409' then if sqlerrm<>'alreadyAccepted' then raise; end if; end;
 input:=jsonb_build_object('scope',jsonb_build_object('mode','selected','targets',jsonb_build_array(jsonb_build_object('kind','record','id',rec))),'includeRecordContext',true);
 begin
   perform public.start_organization_run(p,gen_random_uuid(),jsonb_set(input,'{scope,targets,0,id}',to_jsonb(other)));
   raise exception 'Foreign selection';
 exception when sqlstate 'PT404' then null; end;
 run:=public.start_organization_run(p,gen_random_uuid(),input);
 id:=(run->>'id')::uuid;
 claim:=public.claim_run_checkpoint(p,id,gen_random_uuid(),1);
 perform public.finish_run_checkpoint(p,id,(claim->>'lease')::uuid,jsonb_build_array(candidate),null);
 if (select version from public.records a where a.id=rec)<>1 or (select version from public.records a where a.id=ctx)<>1 then raise exception 'Automatic modification'; end if;
 run:=public.start_organization_run(p,gen_random_uuid(),'{"scope":{"mode":"all"},"includeRecordContext":false}');
 if run->>'totalTargets'<>'6' then raise exception 'All snapshot'; end if;
 perform set_config('request.jwt.claim.sub','bbbbbbbb-0000-4000-8000-000000000001',true);
 begin
   perform public.claim_run_checkpoint(p,id,gen_random_uuid(),1);
   raise exception 'Foreign run accessible';
 exception when sqlstate 'PT404' then null; end;
end $$;
rollback;
