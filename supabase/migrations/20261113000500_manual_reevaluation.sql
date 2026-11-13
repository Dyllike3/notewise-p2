-- A re-evaluation is a selected Run with one frozen Record. Keep its operation
-- key separate from general start/advance keys, including while a lease is live.
alter table notewise_private.org_runs add column reevaluation_key uuid;
create index reevaluation_request on notewise_private.org_runs(owner_id,project_id,reevaluation_key)
 where reevaluation_key is not null;
create index reevaluation_target_lookup on notewise_private.run_targets(target_id,run_id) where kind='record';
alter table notewise_private.run_updates add column reevaluation_evidence jsonb;

create function notewise_private.reevaluation_inputs(a public.records) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('target',notewise_private.record_image(a),
   'context',coalesce((select jsonb_agg(notewise_private.record_image(c) order by created_at desc,id desc)
   from (select r.* from public.records r where r.owner_id=auth.uid() and r.project_id=a.project_id and r.id<>a.id
     order by r.created_at desc,r.id desc limit 8) c),'[]'),
   'topics',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by id) from public.project_topics
     where owner_id=auth.uid() and project_id=a.project_id),'[]'))
$$;

create function public.read_v1_reevaluation(p_record uuid,p_expected integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a public.records;
begin
 select * into a from public.records where id=p_record and owner_id=auth.uid();
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if a.version is distinct from p_expected then raise exception using errcode='PT409',message='staleVersion'; end if;
 if a.type<>'unsorted' and a.topic is not null then raise exception using errcode='PT409',message='ineligibleRecord'; end if;
 return notewise_private.reevaluation_inputs(a);
end $$;

-- Keep generic advance from resuming a failed manual run with a broader prompt.
alter function public.claim_run_checkpoint(uuid,uuid,uuid,integer) set schema notewise_private;
revoke all on function notewise_private.claim_run_checkpoint from public,anon,authenticated;
create function public.claim_run_checkpoint(p_project uuid,p_run uuid,p_key uuid,p_expected integer) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from notewise_private.org_runs where project_id=p_project and id=p_run and owner_id=auth.uid()
   and reevaluation_key is not null and generation<>'finished') then
   raise exception using errcode='PT409',message='operationInProgress'; end if;
 return notewise_private.claim_run_checkpoint(p_project,p_run,p_key,p_expected);
end $$;

create function public.claim_reevaluation(p_project uuid,p_record uuid,p_key uuid,p_expected integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.records; r notewise_private.org_runs; receipt jsonb; work jsonb; inputs jsonb;
begin
 -- Use the same lock order as catalog mutations and review.
 perform 1 from public.projects where owner_id=auth.uid() and id=p_project for share;
 select * into a from public.records where id=p_record and project_id=p_project and owner_id=auth.uid();
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if not notewise_private.is_organization_writer() then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_record::text,9));
 if p_expected is null or p_expected<1 then raise exception using errcode='PT400',message='Invalid version.'; end if;
 receipt:=notewise_private.run_replay(p_project,'reevaluate',p_record,p_key,to_jsonb(p_expected));
 if receipt is not null then return jsonb_build_object('result',receipt); end if;
 select rr.* into r from notewise_private.org_runs rr join notewise_private.run_targets t on t.run_id=rr.id
   where rr.owner_id=auth.uid() and rr.project_id=p_project and rr.reevaluation_key=p_key and t.target_id=p_record;
 if found and not exists(select from notewise_private.run_targets where run_id=r.id and base_version=p_expected) then
   raise exception using errcode='PT409',message='idempotencyConflict'; end if;
 -- A retry must lock the Run before the Record, like an existing review.
 if r.id is not null then
   select rr.* into strict r from notewise_private.org_runs rr where rr.id=r.id for update;
   -- Publication may have committed while the duplicate waited on the Run.
   receipt:=notewise_private.run_replay(p_project,'reevaluate',p_record,p_key,to_jsonb(p_expected));
   if receipt is not null then return jsonb_build_object('result',receipt); end if;
 end if;
 select * into a from public.records where id=p_record and project_id=p_project and owner_id=auth.uid() for share;
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if a.version<>p_expected then raise exception using errcode='PT409',message='staleVersion'; end if;
 if a.type<>'unsorted' and a.topic_id is not null then raise exception using errcode='PT409',message='ineligibleRecord'; end if;
 if exists(select from notewise_private.run_targets t join notewise_private.org_runs rr on rr.id=t.run_id
   where t.target_id=p_record and t.kind='record' and rr.project_id=p_project and rr.owner_id=auth.uid()
     and rr.reevaluation_key is not null and rr.lease_until>clock_timestamp()) then
   raise exception using errcode='PT409',message='operationInProgress'; end if;
 if r.id is null then
   insert into notewise_private.org_runs(owner_id,project_id,mode,include_context,reevaluation_key)
     values(auth.uid(),p_project,'selected',true,p_key) returning * into r;
   insert into notewise_private.run_targets(run_id,ordinal,kind,target_id,base_version) values(r.id,1,'record',a.id,a.version);
 end if;
 work:=notewise_private.claim_run_checkpoint(p_project,r.id,p_key,case when r.lease_key=p_key then r.lease_version else r.version end);
 inputs:=notewise_private.reevaluation_inputs(a);
 -- Freeze the exact source versions sent to the worker in this transaction.
 update notewise_private.org_runs set lease_context=(select coalesce(jsonb_agg(jsonb_build_object('id',x->'id','version',x->'version')),'[]')
   from jsonb_array_elements(inputs->'context') x) where id=r.id;
 return inputs||jsonb_build_object('lease',work->'lease','runId',r.id);
end $$;

create function public.finish_reevaluation(p_project uuid,p_run uuid,p_lease uuid,p_patch jsonb,p_error text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r notewise_private.org_runs; a public.records; t notewise_private.run_targets; src public.records;
 citation jsonb; seen uuid[]:='{}'; target_excerpt text; topic_name text; items jsonb:='[]'; proposal uuid; result jsonb;
begin
 select * into r from notewise_private.org_runs where owner_id=auth.uid() and project_id=p_project and id=p_run
   and reevaluation_key is not null for update;
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if not notewise_private.is_organization_writer() then raise insufficient_privilege; end if;
 if p_error is not null then return public.finish_run_checkpoint(p_project,p_run,p_lease,null,p_error); end if;
 if r.lease is distinct from p_lease or p_lease is null or r.lease_until<=clock_timestamp() then
   raise exception using errcode='PT409',message='staleVersion'; end if;
 perform 1 from public.projects where id=p_project and owner_id=auth.uid() for share;
 select * into strict t from notewise_private.run_targets where run_id=r.id and ordinal=1;
 -- Reviewers can target a Record that is context in this run, and vice
 -- versa. Take these bounded locks in the same UUID order as review.
 perform s.id from public.records s where s.owner_id=auth.uid() and s.project_id=p_project
   and (s.id=t.target_id or s.id in (select (x->>'id')::uuid from jsonb_array_elements(r.lease_context) x))
   order by s.id for share of s;
 if exists(select from jsonb_array_elements(r.lease_context) x left join public.records s
   on s.id=(x->>'id')::uuid and s.project_id=p_project and s.owner_id=auth.uid()
   where s.version is distinct from (x->>'version')::int) then
   raise exception using errcode='PT409',message='staleVersion'; end if;
 select * into a from public.records where id=t.target_id and project_id=p_project and owner_id=auth.uid() for share;
 if a.version is distinct from t.base_version then raise exception using errcode='PT409',message='staleVersion'; end if;
 if p_patch is not null then
   if not (p_patch ?& array['type','topic','evidence','reason']) or p_patch-array['type','topic','evidence','reason']<>'{}'
     or jsonb_typeof(p_patch->'reason')<>'string' or length(btrim(p_patch->>'reason')) not between 1 and 500
     or jsonb_typeof(p_patch->'evidence')<>'array' or (p_patch->>'type' is null and p_patch->>'topic' is null)
     or (p_patch->>'type' is not null and (a.type_locked or a.type<>'unsorted' or
       p_patch->>'type' not in ('idea','task','decision','question','reference'))) then
     raise exception using errcode='PT502',message='invalidAiOutput'; end if;
   if jsonb_array_length(p_patch->'evidence') not between 1 and 9 then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
   if p_patch->>'topic' is not null then
     select name into topic_name from public.project_topics where owner_id=auth.uid() and project_id=p_project and id::text=p_patch->>'topic';
     if not found or a.topic_id is not null then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
   elsif a.topic_id is not null then topic_name:=a.topic; end if;
   for citation in select value from jsonb_array_elements(p_patch->'evidence') loop
     select * into src from public.records where owner_id=auth.uid() and project_id=p_project and id::text=citation#>>'{source,id}';
     if not found or citation#>>'{source,kind}' is distinct from 'record' or src.id=any(seen)
       or (src.id<>a.id and not exists(select from jsonb_array_elements(r.lease_context) c where c->>'id'=src.id::text))
       or jsonb_typeof(citation->'excerpt') is distinct from 'string' or length(btrim(citation->>'excerpt')) not between 1 and 5000
       then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
     if to_jsonb(src.version) is distinct from citation->'recordVersion' then raise exception using errcode='PT409',message='staleVersion'; end if;
     if strpos(src.body,citation->>'excerpt')=0 then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
     seen:=array_append(seen,src.id);
     if src.id=a.id then target_excerpt:=citation->>'excerpt'; end if;
   end loop;
   if target_excerpt is null then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
   items:=jsonb_build_array(jsonb_build_object('title',a.title,'body',a.body,'type',coalesce(p_patch->>'type',a.type::text),
      'topic',topic_name,'sourceExcerpt',target_excerpt,'reason',p_patch->>'reason'));
 end if;
 perform public.finish_run_checkpoint(p_project,p_run,p_lease,items,null);
 update notewise_private.run_updates set reevaluation_evidence=p_patch->'evidence' where run_id=p_run and target_id=a.id returning id into proposal;
 result:=jsonb_build_object('recordId',a.id,'baseVersion',a.version,'runId',p_run,'proposalId',proposal);
 insert into notewise_private.run_receipts values(auth.uid(),p_project,'reevaluate',a.id,r.reevaluation_key,to_jsonb(a.version),result);
 return result;
end $$;

create function notewise_private.reevaluation_sources_stale(evidence jsonb) returns boolean
language sql stable set search_path='' as $$
 select exists(select from jsonb_array_elements(evidence) e left join public.records s on s.id=(e#>>'{source,id}')::uuid
   and s.owner_id=auth.uid() where s.version is distinct from (e->>'recordVersion')::int)
$$;

create or replace view notewise_private.run_proposals as
 select t.run_id,s.id,s.created_at,case when s.accepted_at is not null then 'accepted' when s.rejected_at is not null then 'rejected' else 'pending' end as status,
 jsonb_build_object('id',s.id,'projectId',c.project_id,'createdAt',notewise_private.wire_time(s.created_at),'kind','create','captureId',c.id,
   'version',case when s.accepted_at is null and s.rejected_at is null then 1 else 2 end,
   'catalogVersion',p.catalog_version,'reason',s.reason,'typeLocked',c.hint_mode='locked',
   'after',jsonb_build_object('type',s.type,'title',s.title,'body',s.body,'topic',notewise_private.topic_choice(p.id,s.topic)),
   'evidence',jsonb_build_array(jsonb_build_object('source',jsonb_build_object('kind','capture','id',c.id),'recordVersion',null,'excerpt',s.source_excerpt))) as wire
 from notewise_private.run_targets t join public.captures c on c.id=t.target_id join public.projects p on p.id=c.project_id
 join public.capture_suggestions s on s.capture_id=c.id
 where t.kind='capture' and t.outcome in ('proposed','reused')
 union all
 select u.run_id,u.id,u.created_at,case when stale then 'stale' else u.status end,
 jsonb_build_object('id',u.id,'projectId',u.before_image->'projectId','createdAt',notewise_private.wire_time(u.created_at),'kind','update',
   'recordId',u.target_id,'baseVersion',u.before_image->'version','before',u.before_image,'after',u.after_image,
   'version',u.version+case when stale then 1 else 0 end,'catalogVersion',u.catalog,'reason',u.reason,'typeLocked',u.before_image->'typeLocked',
   'evidence',coalesce(u.reevaluation_evidence,jsonb_build_array(jsonb_build_object('source',jsonb_build_object('kind','record','id',u.target_id),
   'recordVersion',u.before_image->'version','excerpt',u.excerpt))))
 from notewise_private.run_updates u left join public.records r on r.id=u.target_id
 cross join lateral (select u.status='pending' and (r.version is distinct from (u.before_image->>'version')::int or notewise_private.reevaluation_sources_stale(u.reevaluation_evidence)) as stale) state;

create or replace function public.review_organization_run(p_project uuid,p_run uuid,p_key uuid,p_input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r notewise_private.org_runs; a public.records; u notewise_private.run_updates; item jsonb; fields jsonb;
 result jsonb; part jsonb; prop uuid; cap uuid; topic_name text; topic_key uuid; ver integer; stale boolean; reviewed_type public.record_type;
begin
 select * into r from notewise_private.org_runs where id=p_run and owner_id=auth.uid() and project_id=p_project for update;
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if jsonb_typeof(p_input) is distinct from 'object' or p_input-array['expectedCatalogVersion','items']<>'{}' or
   jsonb_typeof(p_input->'expectedCatalogVersion') is distinct from 'number' or jsonb_typeof(p_input->'items') is distinct from 'array' then
   raise exception using errcode='PT400',message='Invalid review.'; end if;
 if r.historical then return public.review_capture(p_project,r.id,p_key,'review',p_input->'items',(p_input->>'expectedCatalogVersion')::int); end if;
 result:=notewise_private.run_replay(p_project,'review',p_run,p_key,p_input);
 if result is not null then return result; end if;
 if jsonb_array_length(p_input->'items') not between 1 and 100 or exists(select from jsonb_array_elements(p_input->'items') x
    group by (x->>'proposalId')::uuid having count(*)>1) then raise exception using errcode='PT400',message='Invalid review items.'; end if;
 if (select catalog_version from public.projects where id=p_project for share) is distinct from (p_input->>'expectedCatalogVersion')::int then
   raise exception using errcode='PT409',message='staleVersion'; end if;
 result:='[]';
 for item in select value from jsonb_array_elements(p_input->'items') loop
   prop:=(item->>'proposalId')::uuid;
   if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'expectedVersion') is distinct from 'number'
     or prop is null or item->>'action' is null or item->>'action' not in ('accept','reject')
     then raise exception using errcode='PT400',message='Invalid review choice.'; end if;
   select s.capture_id into cap from public.capture_suggestions s join notewise_private.run_targets t on t.target_id=s.capture_id
     where t.run_id=p_run and t.kind='capture' and t.outcome in ('reused','proposed') and s.id=prop and s.owner_id=auth.uid() and s.project_id=p_project;
   if found then
     part:=public.review_capture(p_project,cap,gen_random_uuid(),'review',jsonb_build_array(item),(p_input->>'expectedCatalogVersion')::int);
     result:=result||part; continue;
   end if;
   select * into u from notewise_private.run_updates where run_id=p_run and id=prop for update;
   if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
   if u.reevaluation_evidence is not null then
     -- Two proposals can cite each other's targets. Acquire the small evidence
     -- set in UUID order before either transaction takes its target write lock.
     perform source.id from public.records source join jsonb_array_elements(u.reevaluation_evidence) e
       on source.id=(e#>>'{source,id}')::uuid where source.project_id=p_project and source.owner_id=auth.uid()
       order by source.id for no key update of source;
   end if;
   select * into a from public.records where id=u.target_id and owner_id=auth.uid() and project_id=p_project for update;
   stale:=a.version is distinct from (u.before_image->>'version')::int;
   stale:=stale or notewise_private.reevaluation_sources_stale(u.reevaluation_evidence);
   ver:=u.version+case when stale then 1 else 0 end;
   if u.status='accepted' then raise exception using errcode='PT409',message='alreadyAccepted'; end if;
   if u.status<>'pending' or item->'expectedVersion'<>to_jsonb(ver) or (stale and item->>'action'='accept') then
     raise exception using errcode='PT409',message='staleVersion'; end if;
   if item->>'action'='reject' then
     if item-array['action','proposalId','expectedVersion']<>'{}' then raise exception using errcode='PT400',message='Invalid rejection.'; end if;
   else
     fields:=item->'fields';
     if item-array['action','proposalId','expectedVersion','fields','confirmDecision','unlockType']<>'{}' or
       jsonb_typeof(fields) is distinct from 'object' or not (fields ?& array['type','title','body','topicId']) or
       fields-array['type','title','body','topicId']<>'{}' or jsonb_typeof(fields->'title')<>'string' or
       jsonb_typeof(fields->'type')<>'string' or jsonb_typeof(fields->'body')<>'string' or jsonb_typeof(fields->'topicId') not in ('string','null') then
       raise exception using errcode='PT400',message='Invalid reviewed fields.'; end if;
     reviewed_type:=(fields->>'type')::public.record_type;
     if (item ? 'unlockType' and (not a.type_locked or item->'unlockType'<>'true')) or
        (a.type_locked and not item ? 'unlockType' and a.type<>reviewed_type) or
        (reviewed_type='decision' and a.type<>'decision' and item->'confirmDecision' is distinct from 'true'::jsonb) or
        (item ? 'confirmDecision' and (item->'confirmDecision'<>'true' or reviewed_type<>'decision')) then
       raise exception using errcode='PT400',message='Confirm Decision or explicit unlock.'; end if;
     topic_key:=(fields->>'topicId')::uuid;
     if topic_key is not null then
       select name into topic_name from public.project_topics where id=topic_key and project_id=p_project and owner_id=auth.uid();
       if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
     else topic_name:=case when a.topic_id is null then a.topic end; end if;
     update public.records set title=notewise_private.trim_text(fields->>'title'),body=fields->>'body',type=reviewed_type,
       topic=topic_name,topic_id=topic_key,type_locked=a.type_locked and not item ? 'unlockType',task_done=a.task_done and reviewed_type='task'
       where id=a.id;
   end if;
   update notewise_private.run_updates set status=case item->>'action' when 'accept' then 'accepted' else 'rejected' end,version=ver+1 where id=prop;
   result:=result||jsonb_build_array(jsonb_build_object('proposalId',prop,'status',case item->>'action' when 'accept' then 'accepted' else 'rejected' end,
      'recordId',case when item->>'action'='accept' then a.id end));
 end loop;
 insert into notewise_private.run_receipts values(auth.uid(),p_project,'review',p_run,p_key,p_input,result);
 return result;
end $$;

revoke all on function notewise_private.reevaluation_inputs,notewise_private.reevaluation_sources_stale from public,anon,authenticated;
revoke all on function public.read_v1_reevaluation,public.claim_run_checkpoint,public.claim_reevaluation,public.finish_reevaluation from public,anon;
grant execute on function public.read_v1_reevaluation,public.claim_run_checkpoint,public.claim_reevaluation,public.finish_reevaluation to authenticated;
