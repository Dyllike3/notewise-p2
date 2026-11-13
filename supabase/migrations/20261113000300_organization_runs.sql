-- Private state is reachable only through authenticated, owner-scoped RPCs.
create table notewise_private.org_runs (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null, project_id uuid not null,
  mode text not null check(mode in ('new','selected','all')), include_context boolean not null,
  historical boolean not null default false, created_at timestamptz not null default clock_timestamp(),
  version integer not null default 1, generation text not null default 'queued', last_error text,
  lease uuid, lease_until timestamptz, lease_key uuid, lease_version integer, lease_ordinal bigint, lease_catalog integer,
  lease_context jsonb not null default '[]',
  unique(owner_id,project_id,id),
  foreign key(owner_id,project_id) references public.projects(owner_id,id) on delete cascade
);
create index org_run_history on notewise_private.org_runs(owner_id,project_id,created_at desc,id desc);
create table notewise_private.run_targets (
  run_id uuid not null references notewise_private.org_runs on delete cascade, ordinal bigint not null,
  active_lease uuid, active_until timestamptz,
  kind text not null check(kind in ('capture','record')), target_id uuid not null, base_version integer,
  outcome text not null default 'pending', primary key(run_id,ordinal), unique(run_id,kind,target_id)
);
create index run_target_pending on notewise_private.run_targets(run_id,ordinal) where outcome='pending';
create unique index capture_generation_lease on notewise_private.run_targets(target_id)
  where kind='capture' and active_lease is not null;
create table notewise_private.run_updates (
  id uuid primary key default gen_random_uuid(), run_id uuid not null, kind text not null default 'record' check(kind='record'),
  target_id uuid not null, created_at timestamptz not null default clock_timestamp(), before_image jsonb not null,
  after_image jsonb not null, excerpt text not null, reason text not null, catalog integer not null,
  status text not null default 'pending', version integer not null default 1, unique(run_id,target_id),
  foreign key(run_id,kind,target_id) references notewise_private.run_targets(run_id,kind,target_id) on delete cascade
);
create table notewise_private.run_receipts (
  owner_id uuid not null, project_id uuid not null, operation text not null, parent_id uuid not null,
  key uuid not null, input jsonb not null, result jsonb not null,
  primary key(owner_id,project_id,operation,parent_id,key),
  foreign key(owner_id,project_id) references public.projects(owner_id,id) on delete cascade
);
revoke all on notewise_private.org_runs,notewise_private.run_targets,notewise_private.run_updates,notewise_private.run_receipts from public,anon,authenticated;
alter table notewise_private.org_runs enable row level security;
alter table notewise_private.run_targets enable row level security;
alter table notewise_private.run_updates enable row level security;
alter table notewise_private.run_receipts enable row level security;

-- Canonical organizations (including empty sets) remain readable at captureId.
create function notewise_private.mirror_capture_run() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into notewise_private.org_runs(id,owner_id,project_id,mode,include_context,historical,generation)
    values(new.capture_id,new.owner_id,new.project_id,'selected',true,true,'finished');
  insert into notewise_private.run_targets(run_id,ordinal,kind,target_id,outcome) values(new.capture_id,1,'capture',new.capture_id,'reused');
  return new;
end $$;
create trigger add_historical_run after insert on public.organizations for each row execute function notewise_private.mirror_capture_run();
insert into notewise_private.org_runs(id,owner_id,project_id,mode,include_context,historical,generation,created_at)
 select o.capture_id,o.owner_id,o.project_id,'selected',true,true,'finished',c.created_at
 from public.organizations o join public.captures c on c.id=o.capture_id;
insert into notewise_private.run_targets(run_id,ordinal,kind,target_id,outcome)
 select id,1,'capture',id,'reused' from notewise_private.org_runs where historical;

create function notewise_private.wire_time(t timestamptz) returns text language sql immutable set search_path='' as $$
 select to_char(t at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
$$;
create function notewise_private.record_image(r public.records) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'projectId',r.project_id,'captureId',r.capture_id,'sourceExcerpt',r.source_excerpt,
   'title',r.title,'body',r.body,'type',r.type,'topic',r.topic,'topicId',r.topic_id,'typeLocked',r.type_locked,
   'taskDone',r.task_done,'version',r.version,'createdAt',notewise_private.wire_time(r.created_at),'updatedAt',notewise_private.wire_time(r.updated_at))
$$;
create function notewise_private.topic_choice(p uuid,label text) returns jsonb language sql stable set search_path='' as $$
 select case when label is null then '{"kind":"unassigned"}'::jsonb else coalesce(
   (select jsonb_build_object('kind','existing','topicId',id) from public.project_topics
    where owner_id=auth.uid() and project_id=p and lower(name)=lower(label)), jsonb_build_object('kind','candidate','name',label)) end
$$;

create view notewise_private.run_proposals as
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
   'evidence',jsonb_build_array(jsonb_build_object('source',jsonb_build_object('kind','record','id',u.target_id),
   'recordVersion',u.before_image->'version','excerpt',u.excerpt)))
 from notewise_private.run_updates u left join public.records r on r.id=u.target_id
 cross join lateral (select u.status='pending' and r.version is distinct from (u.before_image->>'version')::int as stale) state;
revoke all on notewise_private.run_proposals from public,anon,authenticated;

create function notewise_private.run_wire(r notewise_private.org_runs) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'projectId',r.project_id,'mode',r.mode,'includeRecordContext',r.include_context,
 'createdAt',notewise_private.wire_time(r.created_at),'version',r.version,'generation',r.generation,'lastError',r.last_error,
 'totalTargets',count(*),'completedTargets',count(*) filter(where t.outcome<>'pending'),
 'pendingProposals',(select count(*) from notewise_private.run_proposals where run_id=r.id and status='pending'))
 from notewise_private.run_targets t where t.run_id=r.id
$$;

create function notewise_private.run_replay(p uuid,op text,parent uuid,k uuid,input_body jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare receipt notewise_private.run_receipts;
begin
 if k is null then raise exception using errcode='PT400',message='Missing receipt key.'; end if;
 select * into receipt from notewise_private.run_receipts where owner_id=auth.uid() and project_id=p and operation=op and parent_id=parent and key=k;
 if found and receipt.input is distinct from input_body then raise exception using errcode='PT409',message='idempotencyConflict'; end if;
 return receipt.result;
end $$;

create function public.start_organization_run(p_project uuid,p_key uuid,p_input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r notewise_private.org_runs; scope jsonb:=p_input->'scope'; mode_name text:=scope->>'mode'; n bigint; result jsonb;
begin
 perform 1 from public.projects where id=p_project and owner_id=auth.uid() for no key update;
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if jsonb_typeof(p_input) is distinct from 'object' or p_input-array['scope','includeRecordContext']<>'{}'
 or jsonb_typeof(p_input->'includeRecordContext') is distinct from 'boolean' or jsonb_typeof(scope) is distinct from 'object'
 or mode_name is null or mode_name not in ('new','selected','all') then raise exception using errcode='PT400',message='Invalid scope.'; end if;
 if mode_name='selected' then
   if scope-array['mode','targets']<>'{}' or jsonb_typeof(scope->'targets') is distinct from 'array' then raise exception using errcode='PT400',message='Invalid selection.'; end if;
   if jsonb_array_length(scope->'targets') not between 1 and 100 or exists(select from jsonb_array_elements(scope->'targets') x
      where jsonb_typeof(x)<>'object' or x-array['id','kind']<>'{}' or not (x ?& array['id','kind']) or
      (x->>'kind') is null or x->>'kind' not in ('capture','record') or jsonb_typeof(x->'id')<>'string') or
      exists(select from jsonb_array_elements(scope->'targets') x group by x->>'kind',(x->>'id')::uuid having count(*)>1)
   then raise exception using errcode='PT400',message='Invalid selection.'; end if;
 elsif scope-'mode'<>'{}' then raise exception using errcode='PT400',message='Unexpected targets.'; end if;
 result:=notewise_private.run_replay(p_project,'start',p_project,p_key,p_input);
 if result is not null then return result; end if;
 insert into notewise_private.org_runs(owner_id,project_id,mode,include_context)
   values(auth.uid(),p_project,mode_name,(p_input->>'includeRecordContext')::boolean) returning * into r;
 -- A single INSERT...SELECT freezes both kinds and all Record versions at one MVCC snapshot.
 with selected as (select x->>'kind' kind,(x->>'id')::uuid id,ord from jsonb_array_elements(scope->'targets') with ordinality s(x,ord)),
 sources as (
   select 'capture' kind,c.id,null::int ver,c.created_at,s.ord from public.captures c left join selected s on s.kind='capture' and s.id=c.id
    where c.owner_id=auth.uid() and c.project_id=p_project and (mode_name='all' or s.id is not null or
      (mode_name='new' and not exists(select from public.organizations o where o.capture_id=c.id)))
   union all select 'record',a.id,a.version,a.created_at,s.ord from public.records a left join selected s on s.kind='record' and s.id=a.id
    where a.owner_id=auth.uid() and a.project_id=p_project and (mode_name='all' or s.id is not null))
 insert into notewise_private.run_targets(run_id,ordinal,kind,target_id,base_version)
 select r.id,row_number() over(order by ord,created_at,id,kind),kind,id,ver from sources;
 get diagnostics n=row_count;
 if mode_name='selected' and n<>jsonb_array_length(scope->'targets') then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if n=0 then update notewise_private.org_runs set generation='finished' where id=r.id returning * into r; end if;
 result:=notewise_private.run_wire(r);
 insert into notewise_private.run_receipts values(auth.uid(),p_project,'start',p_project,p_key,p_input,result);
 return result;
end $$;

create function public.claim_run_checkpoint(p_project uuid,p_run uuid,p_key uuid,p_expected integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r notewise_private.org_runs; t notewise_private.run_targets; result jsonb; target jsonb; ctx jsonb:='[]';
 topics jsonb; revision integer; catalog integer; reusable boolean:=false;
begin
 select * into r from notewise_private.org_runs where id=p_run and project_id=p_project and owner_id=auth.uid() for update;
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if p_expected is null or p_expected<1 then raise exception using errcode='PT400',message='Invalid version.'; end if;
 if not notewise_private.is_organization_writer() then raise insufficient_privilege; end if;
 result:=notewise_private.run_replay(p_project,'advance',p_run,p_key,to_jsonb(p_expected));
 if result is not null then return jsonb_build_object('result',result); end if;
 if r.lease_key=p_key and r.lease_version<>p_expected then raise exception using errcode='PT409',message='idempotencyConflict'; end if;
 if r.lease_until>clock_timestamp() then raise exception using errcode='PT409',message='operationInProgress'; end if;
 if r.version<>p_expected and not coalesce((r.lease_key=p_key and r.lease_version=p_expected),false) then
   raise exception using errcode='PT409',message='staleVersion'; end if;
 if r.generation='finished' then
   result:=notewise_private.run_wire(r);
   insert into notewise_private.run_receipts values(auth.uid(),p_project,'advance',p_run,p_key,to_jsonb(p_expected),result);
   return jsonb_build_object('result',result);
 end if;
 select * into strict t from notewise_private.run_targets where run_id=p_run and outcome='pending' order by ordinal limit 1;
 if t.kind='capture' then
   select jsonb_build_object('kind','capture','id',c.id,'projectId',c.project_id,'createdAt',notewise_private.wire_time(c.created_at),
     'rawText',c.raw_text,'hintMode',c.hint_mode,'typeHint',c.type_hint) into target from public.captures c
     where c.id=t.target_id and c.project_id=p_project and c.owner_id=auth.uid();
   reusable:=exists(select from public.organizations where capture_id=t.target_id);
 else
   select notewise_private.record_image(a)||'{"kind":"record"}',a.version into target,revision from public.records a
     where a.id=t.target_id and a.project_id=p_project and a.owner_id=auth.uid();
 end if;
 if r.include_context then
   select coalesce(jsonb_agg(to_jsonb(c)),'[]') into ctx from (select id,type,title,topic,version from public.records
     where owner_id=auth.uid() and project_id=p_project and (t.kind<>'record' or id<>t.target_id)
     order by created_at desc,id desc limit 8) c;
 end if;
 select catalog_version into catalog from public.projects where id=p_project;
 select coalesce(jsonb_agg(name order by lower(name),id),'[]') into topics from public.project_topics where project_id=p_project and owner_id=auth.uid();
 update notewise_private.org_runs set generation='running',version=version+1,last_error=null,lease=gen_random_uuid(),
   lease_until=clock_timestamp()+interval '75 seconds',lease_key=p_key,lease_version=p_expected,lease_ordinal=t.ordinal,lease_catalog=catalog,
   lease_context=(select coalesce(jsonb_agg(x-'title'-'type'-'topic'),'[]') from jsonb_array_elements(ctx) x)
   where id=p_run returning * into r;
 if t.kind='capture' and not reusable and target is not null then
   -- Overlapping project runs share the canonical first generation. Reserve
   -- before any provider call, without holding a transaction over the network.
   update notewise_private.run_targets set active_lease=null,active_until=null where kind='capture' and target_id=t.target_id
     and active_lease is not null and active_until<=clock_timestamp();
   begin
     if exists(select from notewise_private.run_targets where kind='capture' and target_id=t.target_id and active_lease is not null) then
       raise exception using errcode='PT409',message='operationInProgress'; end if;
     update notewise_private.run_targets set active_lease=r.lease,active_until=r.lease_until where run_id=p_run and ordinal=t.ordinal;
   exception when unique_violation then raise exception using errcode='PT409',message='operationInProgress'; end;
   reusable:=exists(select from public.organizations where capture_id=t.target_id);
 end if;
 return jsonb_build_object('lease',r.lease,'expectedVersion',p_expected,'target',target,'context',ctx,'topics',topics,
   'generate',target is not null and not reusable and (t.kind='capture' or revision=t.base_version));
end $$;

create function public.finish_run_checkpoint(p_project uuid,p_run uuid,p_lease uuid,p_items jsonb,p_error text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r notewise_private.org_runs; t notewise_private.run_targets; a public.records; c public.captures;
 item jsonb; outcome_name text; revision integer; result jsonb; old_key uuid; old_version integer; after_fields jsonb;
begin
 select * into r from notewise_private.org_runs where id=p_run and owner_id=auth.uid() and project_id=p_project for update;
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if p_lease is null or r.lease is distinct from p_lease or r.lease_until<=clock_timestamp() then
   raise exception using errcode='PT409',message='staleVersion'; end if;
 if not notewise_private.is_organization_writer() then raise insufficient_privilege; end if;
 old_key:=r.lease_key; old_version:=r.lease_version;
 update notewise_private.run_targets set active_lease=null,active_until=null where run_id=p_run and ordinal=r.lease_ordinal and active_lease=p_lease;
 if p_error is not null then
   if p_error not in ('aiUnavailable','invalidAiOutput','rateLimited') then raise exception using errcode='PT400',message='Invalid error.'; end if;
   update notewise_private.org_runs set generation='failed',version=version+1,last_error=p_error,lease=null,lease_until=null,lease_key=null
    where id=p_run returning * into r;
   return notewise_private.run_wire(r);
 end if;
 select * into strict t from notewise_private.run_targets where run_id=p_run and ordinal=r.lease_ordinal and outcome='pending';
 select catalog_version into revision from public.projects where id=p_project and owner_id=auth.uid() for share;
 if t.kind='capture' then
   select * into c from public.captures where id=t.target_id and project_id=p_project and owner_id=auth.uid() for share;
   if not found then outcome_name:='deleted';
   elsif exists(select from public.organizations where capture_id=c.id) then outcome_name:='reused';
   end if;
 else
   select * into a from public.records where id=t.target_id and project_id=p_project and owner_id=auth.uid() for share;
   if not found then outcome_name:='deleted'; elsif a.version<>t.base_version then outcome_name:='stale'; end if;
 end if;
 if outcome_name is null then
   -- Recheck the versions of all context read by this attempt. Only the
   -- original target can receive the resulting proposal.
   perform a1.id from public.records a1 join jsonb_array_elements(r.lease_context) x
     on a1.id=(x->>'id')::uuid where a1.owner_id=auth.uid() and a1.project_id=p_project order by a1.id for share of a1;
   if exists(select from jsonb_array_elements(r.lease_context) x left join public.records a1 on a1.id=(x->>'id')::uuid
     where a1.version is distinct from (x->>'version')::integer) then raise exception using errcode='PT409',message='staleVersion'; end if;
   if r.lease_catalog<>revision then raise exception using errcode='PT409',message='staleVersion'; end if;
   if jsonb_typeof(p_items) is distinct from 'array' then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
   if t.kind='capture' then
     perform public.publish_organization(c.id,p_items);
   elsif jsonb_array_length(p_items)>1 then raise exception using errcode='PT502',message='invalidAiOutput';
   elsif jsonb_array_length(p_items)=1 then
     item:=p_items->0;
     if not (item ?& array['title','body','type','topic','sourceExcerpt','reason']) or
       char_length(item->>'sourceExcerpt') not between 1 and 5000 or strpos(a.body,item->>'sourceExcerpt')=0 or
       (a.type_locked and item->>'type'<>a.type::text) then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
     after_fields:=jsonb_build_object('type',item->'type','topic',notewise_private.topic_choice(p_project,item->>'topic'),
       'title',item->'title','body',item->'body');
     insert into notewise_private.run_updates(run_id,target_id,before_image,after_image,excerpt,reason,catalog)
       values(p_run,a.id,notewise_private.record_image(a),after_fields,item->>'sourceExcerpt',item->>'reason',revision);
   end if;
   outcome_name:=case when jsonb_array_length(p_items)=0 then 'empty' else 'proposed' end;
 end if;
 update notewise_private.run_targets set outcome=outcome_name where run_id=p_run and ordinal=t.ordinal;
 update notewise_private.org_runs set version=version+1,generation=case when exists(select from notewise_private.run_targets where run_id=p_run
   and outcome='pending') then 'running' else 'finished' end,lease=null,lease_until=null,lease_key=null where id=p_run returning * into r;
 result:=notewise_private.run_wire(r);
 insert into notewise_private.run_receipts values(auth.uid(),p_project,'advance',p_run,old_key,to_jsonb(old_version),result);
 return result;
end $$;

create function public.review_organization_run(p_project uuid,p_run uuid,p_key uuid,p_input jsonb) returns jsonb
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
   select * into a from public.records where id=u.target_id and owner_id=auth.uid() and project_id=p_project for update;
   stale:=a.version is distinct from (u.before_image->>'version')::int;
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

-- Paged wire reads share the same ownership gates, including empty Projects.
create function public.read_organization_runs(p_project uuid,p_run uuid,p_collection text,p_status text,
  p_limit integer,p_time timestamptz,p_id uuid,p_ordinal bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r notewise_private.org_runs; rows jsonb;
begin
 if not exists(select from public.projects where id=p_project and owner_id=auth.uid()) then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if p_limit is null or p_limit not between 1 and 101 then raise exception using errcode='PT400',message='Invalid limit.'; end if;
 if p_collection='runs' then
   select coalesce(jsonb_agg(notewise_private.run_wire(x) order by created_at desc,id desc),'[]') into rows from (
     select * from notewise_private.org_runs where owner_id=auth.uid() and project_id=p_project and
       (p_time is null or (created_at,id)<(p_time,p_id)) order by created_at desc,id desc limit p_limit) x;
   return rows;
 end if;
 select * into r from notewise_private.org_runs where owner_id=auth.uid() and project_id=p_project and id=p_run;
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if p_collection='detail' then return notewise_private.run_wire(r); end if;
 if p_collection='targets' then
   select coalesce(jsonb_agg(jsonb_build_object('ordinal',ordinal,'ref',jsonb_build_object('kind',kind,'id',target_id),
     'baseVersion',base_version,'outcome',outcome) order by ordinal),'[]') into rows from (
     select * from notewise_private.run_targets where run_id=r.id and ordinal>coalesce(p_ordinal,0) order by ordinal limit p_limit) x;
 elsif p_collection='proposals' then
   select coalesce(jsonb_agg(wire||jsonb_build_object('status',status) order by created_at desc,id desc),'[]') into rows from (
     select * from notewise_private.run_proposals where run_id=r.id and (p_status is null or status=p_status)
       and (p_time is null or (created_at,id)<(p_time,p_id)) order by created_at desc,id desc limit p_limit) x;
 else raise exception using errcode='PT400',message='Invalid collection.'; end if;
 return rows;
end $$;

revoke all on function notewise_private.mirror_capture_run,notewise_private.wire_time,notewise_private.record_image,
 notewise_private.topic_choice,notewise_private.run_wire,notewise_private.run_replay from public,anon,authenticated;
revoke all on function public.start_organization_run,public.read_organization_runs,public.claim_run_checkpoint,
 public.finish_run_checkpoint,public.review_organization_run from public,anon;
grant execute on function public.start_organization_run,public.read_organization_runs,public.claim_run_checkpoint,
 public.finish_run_checkpoint,public.review_organization_run to authenticated;
