begin;
insert into auth.users(id) values ('aaaaaaaa-0000-4000-8000-000000000001'),('bbbbbbbb-0000-4000-8000-000000000001');
insert into public.projects(id,owner_id,name) values
 ('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','Research'),
 ('aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Private');
insert into notewise_private.organization_writer values(true,sha256(convert_to('isolated-fixture','UTF8')));
-- The suite is one transaction, so default now() timestamps tie. Make the
-- older context explicitly older, as it would be across user submissions.
insert into public.records(owner_id,project_id,type,title,body,created_at)
 select 'aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000002','question','Other','What next?',
 now()-i*interval '1 minute' from generate_series(1,9) i;
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);
select set_config('request.headers','{"x-notewise-writer":"isolated-fixture"}',true);
do $$
declare
 p uuid:='aaaaaaaa-0000-4000-8000-000000000002'; other uuid:='aaaaaaaa-0000-4000-8000-000000000003';
 cap public.captures; target uuid; ctx uuid; foreign_id uuid; chosen_topic uuid; key uuid:=gen_random_uuid();
 work jsonb; patch jsonb; result jsonb; proposal jsonb; review jsonb; run uuid; lease uuid;
begin
 cap:=public.save_capture(p,gen_random_uuid(),'Vector clocks track events.','locked','reference');
 target:=(public.manual_record(p,jsonb_build_object('type','reference','topic','Legacy','title','Vector clocks','body',cap.raw_text,'captureId',cap.id))->>'id')::uuid;
 chosen_topic:=(public.mutate_topic(p,'create',null,gen_random_uuid(),'{"name":"Distributed systems","expectedCatalogVersion":1}')#>>'{topics,0,id}')::uuid;
 ctx:=(public.manual_record(p,'{"type":"reference","topic":"Distributed systems","title":"Clocks","body":"Vector clocks order events."}')->>'id')::uuid;
 foreign_id:=(public.manual_record(other,'{"type":"idea","topic":null,"title":"Private","body":"Private context."}')->>'id')::uuid;
 begin perform public.claim_reevaluation(other,target,key,1);raise exception 'wrong project';exception when sqlstate 'PT404' then null;end;
 begin perform public.claim_reevaluation(p,ctx,key,1);raise exception 'resolved target';exception when sqlstate 'PT409' then if sqlerrm<>'ineligibleRecord' then raise;end if;end;
 begin perform public.claim_reevaluation(p,target,key,2);raise exception 'stale target';exception when sqlstate 'PT409' then if sqlerrm<>'staleVersion' then raise;end if;end;
 begin perform public.read_v1_reevaluation(target,1);raise exception 'legacy label must be resolved in v1';exception when sqlstate 'PT409' then if sqlerrm<>'ineligibleRecord' then raise;end if;end;
 work:=public.claim_reevaluation(p,target,key,1);
 run:=(work->>'runId')::uuid;lease:=(work->>'lease')::uuid;
 if jsonb_array_length(work->'context')<>8 or exists(select from jsonb_array_elements(work->'context') x where (x->>'id')::uuid in (target,foreign_id)) then raise exception 'wrong context scope';end if;
 if work#>>'{context,0,id}' is distinct from ctx::text then raise exception 'wrong recent order';end if;
 begin perform public.claim_reevaluation(p,target,key,1);raise exception 'duplicate lease';exception when sqlstate 'PT409' then if sqlerrm<>'operationInProgress' then raise;end if;end;
 begin perform public.claim_reevaluation(p,target,gen_random_uuid(),1);raise exception 'overlapping manual reevaluations charged twice';
 exception when sqlstate 'PT409' then if sqlerrm<>'operationInProgress' then raise;end if;end;
 patch:=jsonb_build_object('type',null,'topic',chosen_topic,'reason','Related vector clocks evidence.','evidence',jsonb_build_array(
 jsonb_build_object('source',jsonb_build_object('kind','record','id',target),'recordVersion',1,'excerpt',cap.raw_text),
 jsonb_build_object('source',jsonb_build_object('kind','record','id',ctx),'recordVersion',1,'excerpt','Vector clocks order events.')));
 begin perform public.finish_reevaluation(p,run,lease,jsonb_set(patch,'{type}','"task"'),null);raise exception 'retyped locked record';exception when sqlstate 'PT502' then null;end;
 begin perform public.finish_reevaluation(p,run,lease,jsonb_set(patch,'{evidence,1,source,id}',to_jsonb(foreign_id)),null);raise exception 'invented citation';exception when sqlstate 'PT502' then null;end;
 result:=public.finish_reevaluation(p,run,lease,patch,null);
 if result->>'recordId' is distinct from target::text or result->>'baseVersion'<>'1' or result->>'proposalId' is null then raise exception 'missing persisted patch';end if;
 if public.claim_reevaluation(p,target,key,1)->'result' is distinct from result then raise exception 'lost ack';end if;
 proposal:=public.read_organization_runs(p,run,'proposals','pending',1,null,null,null)->0;
 if proposal->'evidence' is distinct from patch->'evidence' or proposal#>>'{after,topic,topicId}' is distinct from chosen_topic::text
 or proposal#>>'{after,type}'<>'reference' then raise exception 'invalid saved review';end if;
 if not exists(select from public.records where id=target and version=1 and topic_id is null and type_locked) then raise exception 'generation changed target';end if;
 review:=jsonb_build_object('expectedCatalogVersion',2,'items',jsonb_build_array(jsonb_build_object('proposalId',result->'proposalId','action','accept',
 'expectedVersion',1,'fields',jsonb_build_object('type','reference','topicId',chosen_topic,'title','Vector clocks','body',cap.raw_text))));
 perform public.review_organization_run(p,run,gen_random_uuid(),review);
 if not exists(select from public.records where id=target and version=2 and topic_id=chosen_topic and capture_id=cap.id and body=cap.raw_text and type_locked)
 or not exists(select from public.records where id=ctx and version=1) then raise exception 'review changed wrong fields';end if;
 if public.claim_reevaluation(p,target,key,1)->'result' is distinct from result then raise exception 'replay after acceptance';end if;
 perform set_config('request.jwt.claim.sub','bbbbbbbb-0000-4000-8000-000000000001',true);
 begin perform public.claim_reevaluation(p,target,key,1);raise exception 'foreign receipt';exception when sqlstate 'PT404' then null;end;
end $$;

-- A failed provider checkpoint is recoverable using the original key. The user
-- can read the failure, but the general advance route cannot broaden its scope.
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);
do $$
declare p uuid:='aaaaaaaa-0000-4000-8000-000000000002'; target uuid; key uuid:=gen_random_uuid(); work jsonb; retry jsonb; result jsonb;
begin
 target:=(public.manual_record(p,'{"type":"unsorted","topic":"Distributed systems","title":"Fragment","body":"Fragment."}')->>'id')::uuid;
 work:=public.claim_reevaluation(p,target,key,1);
 perform public.finish_reevaluation(p,(work->>'runId')::uuid,(work->>'lease')::uuid,null,'aiUnavailable');
 if (public.read_organization_runs(p,(work->>'runId')::uuid,'detail',null,1,null,null,null)->>'generation')<>'failed' then raise exception 'lost failure state';end if;
 begin perform public.claim_run_checkpoint(p,(work->>'runId')::uuid,gen_random_uuid(),3);
 raise exception 'generic advance broadened failed re-evaluation';exception when sqlstate 'PT409' then null;end;
 retry:=public.claim_reevaluation(p,target,key,1);
 if retry->'runId' is distinct from work->'runId' or retry->'lease'=work->'lease' then raise exception 'wrong retry attempt';end if;
 begin perform public.finish_reevaluation(p,(work->>'runId')::uuid,(work->>'lease')::uuid,null,null);
 raise exception 'late worker published';exception when sqlstate 'PT409' then null;end;
 result:=public.finish_reevaluation(p,(retry->>'runId')::uuid,(retry->>'lease')::uuid,null,null);
 if result->'proposalId' is distinct from 'null'::jsonb or not exists(select from public.records where id=target and version=1 and type='unsorted') then
 raise exception 'no-change mutated target';end if;
 begin perform public.claim_reevaluation(p,target,key,2);raise exception 'mismatched receipt';exception when sqlstate 'PT409' then
 if sqlerrm<>'idempotencyConflict' then raise;end if;end;
end $$;

-- Save a proposal citing another Record, then edit only that supporting Record.
do $$
declare p uuid:='aaaaaaaa-0000-4000-8000-000000000002'; a jsonb; b jsonb; work jsonb; patch jsonb; saved jsonb;
begin
 a:=public.manual_record(p,'{"type":"unsorted","topic":null,"title":"Clocks","body":"Maybe use clocks."}');
 work:=public.claim_reevaluation(p,(a->>'id')::uuid,gen_random_uuid(),1);
 b:=work#>'{context,0}';
 patch:=jsonb_build_object('type','idea','topic',null,'reason','Tentative wording.','evidence',jsonb_build_array(
   jsonb_build_object('source',jsonb_build_object('kind','record','id',a->'id'),'recordVersion',a->'version','excerpt',a->'body'),
   jsonb_build_object('source',jsonb_build_object('kind','record','id',b->'id'),'recordVersion',b->'version','excerpt',b->'body')));
 saved:=public.finish_reevaluation(p,(work->>'runId')::uuid,(work->>'lease')::uuid,patch,null);
 perform set_config('test.review',saved::text,true);perform set_config('test.source',b->>'id',true);
end $$;
reset role;
update public.records set body='Updated supporting evidence.' where id=current_setting('test.source')::uuid;
set local role authenticated;
do $$
declare p uuid:='aaaaaaaa-0000-4000-8000-000000000002'; saved jsonb:=current_setting('test.review')::jsonb;
 run uuid:=(saved->>'runId')::uuid; item jsonb:=jsonb_build_object('proposalId',saved->'proposalId','expectedVersion',2,'action','reject');
begin
 if public.read_organization_runs(p,run,'proposals','stale',1,null,null,null)#>'{0,id}' is distinct from saved->'proposalId' then
   raise exception 'Changed context citation still pending';end if;
 begin
   perform public.review_organization_run(p,run,gen_random_uuid(),jsonb_build_object('expectedCatalogVersion',2,'items',jsonb_build_array(
     item||'{"action":"accept","fields":{"type":"idea","title":"Clocks","body":"Maybe use clocks.","topicId":null}}'::jsonb)));
   raise exception 'Accepted obsolete context';
 exception when sqlstate 'PT409' then if sqlerrm<>'staleVersion' then raise;end if;end;
 perform public.review_organization_run(p,run,gen_random_uuid(),jsonb_build_object('expectedCatalogVersion',2,'items',jsonb_build_array(item)));
 if not exists(select from public.records where id=(saved->>'recordId')::uuid and version=1) then raise exception 'Rejected patch mutated Record';end if;
end $$;
rollback;
