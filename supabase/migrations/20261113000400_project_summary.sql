-- The state row serializes source revisions, leases and publication. Source
-- changes bump the revision in the same transaction as the original write.
create table notewise_private.summary_state (
  project_id uuid primary key, owner_id uuid not null, revision bigint not null default 1,
  lease uuid, lease_until timestamptz, request_key uuid, base_revision bigint,
  eligible bigint, source_window jsonb, latest uuid,
  foreign key(owner_id,project_id) references public.projects(owner_id,id) on delete cascade
);
create table notewise_private.summary_snapshots (
  id uuid primary key default gen_random_uuid(), project_id uuid not null, owner_id uuid not null,
  request_key uuid not null, revision bigint not null, created_at timestamptz not null default clock_timestamp(),
  coverage jsonb not null, claims jsonb not null, unique(owner_id,project_id,request_key),
  foreign key(owner_id,project_id) references public.projects(owner_id,id) on delete cascade
);
revoke all on notewise_private.summary_state,notewise_private.summary_snapshots from public,anon,authenticated;
alter table notewise_private.summary_state enable row level security;
alter table notewise_private.summary_snapshots enable row level security;

create function notewise_private.init_summary_state() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into notewise_private.summary_state(project_id,owner_id) values(new.id,new.owner_id);
 return null;
end $$;
create trigger init_summary after insert on public.projects for each row execute function notewise_private.init_summary_state();
insert into notewise_private.summary_state(project_id,owner_id) select id,owner_id from public.projects;

create function notewise_private.invalidate_summary() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update notewise_private.summary_state set revision=revision+1
 where project_id=case when tg_op='DELETE' then old.project_id else new.project_id end;
 return null;
end $$;
create trigger invalidate_capture_summary after insert or delete on public.captures for each row execute function notewise_private.invalidate_summary();
create trigger invalidate_record_summary after insert or update or delete on public.records for each row execute function notewise_private.invalidate_summary();
-- A Topic rename/merge updates the referenced Records and their versions.

create function public.project_overview(p_project uuid,p_time timestamptz,p_id uuid,p_limit integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not exists(select from public.projects where owner_id=auth.uid() and id=p_project) then
   raise exception using errcode='PT404',message='Resource not found.'; end if;
 if p_limit is null or p_limit not between 1 and 101 or (p_time is null)<>(p_id is null) then
   raise exception using errcode='PT400',message='Invalid page.'; end if;
 select coalesce(jsonb_agg(notewise_private.record_image(r) order by created_at desc,id desc),'[]') into result
 from (select a.* from public.records a where owner_id=auth.uid() and project_id=p_project
   and (p_time is null or (created_at,id)<(p_time,p_id)) order by created_at desc,id desc limit p_limit) r;
 return result;
end $$;

-- The window is an ordered prefix. Both source count and bytes sent to the
-- model are bounded. Never silently truncate a statement or count omitted rows.
create function notewise_private.summary_window(p_project uuid) returns jsonb language sql stable set search_path='' as $$
 with recent as (
   (select 'capture' as kind,id,created_at,null::int as version,raw_text as text,null::text as type,'capture:'||id as lineage
     from public.captures where owner_id=auth.uid() and project_id=p_project order by created_at desc,id desc limit 32)
   union all
   (select 'record',id,created_at,version,body,type::text,
     case when capture_id is null then 'record:'||id else 'capture:'||capture_id end
     from public.records where owner_id=auth.uid() and project_id=p_project order by created_at desc,id desc limit 32)
 ), ranked as (
   select created_at,id,kind,jsonb_build_object('source',jsonb_build_object('kind',kind,'id',id),
     'recordVersion',version,'text',text,'type',type,'lineage',lineage) as wire
     from recent order by created_at desc,id desc,kind limit 32
 ), sized as (
   select *,sum(octet_length(wire::text)+1) over(order by created_at desc,id desc,kind) as bytes from ranked
 )
 select coalesce(jsonb_agg(wire order by created_at desc,id desc,kind),'[]') from sized where bytes<=46000
$$;

-- Resolve citations to current authorized evidence, also when the original
-- source has since fallen outside the recent generation window.
create function notewise_private.summary_citation(p_project uuid, e jsonb) returns text
language sql stable set search_path='' as $$
 select case when e#>>'{source,kind}'='capture' and e->'recordVersion'='null' then
   (select 'capture:'||c.id from public.captures c where c.project_id=p_project and c.owner_id=auth.uid()
     and c.id=(e#>>'{source,id}')::uuid and strpos(c.raw_text,e->>'excerpt')>0)
 when e#>>'{source,kind}'='record' then
   (select case when r.capture_id is null then 'record:'||r.id else 'capture:'||r.capture_id end from public.records r
     where r.project_id=p_project and r.owner_id=auth.uid() and r.id=(e#>>'{source,id}')::uuid
       and to_jsonb(r.version)=e->'recordVersion' and strpos(r.body,e->>'excerpt')>0) end
$$;

create function notewise_private.summary_wire(s notewise_private.summary_snapshots, stale boolean, claims jsonb) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'createdAt',notewise_private.wire_time(s.created_at),'coverage',s.coverage,'stale',stale,'claims',claims)
$$;
create function public.read_project_summary(p_project uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare state notewise_private.summary_state; snap notewise_private.summary_snapshots; visible jsonb;
begin
 select * into state from notewise_private.summary_state where owner_id=auth.uid() and project_id=p_project;
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if state.latest is null then return null; end if;
 select * into strict snap from notewise_private.summary_snapshots where id=state.latest and project_id=p_project and owner_id=auth.uid();
 if state.revision=snap.revision then return notewise_private.summary_wire(snap,false,snap.claims); end if;
 with valid as (
   select c,ord from jsonb_array_elements(snap.claims) with ordinality as claims(c,ord)
   where not exists(select from jsonb_array_elements(c->'evidence') e where notewise_private.summary_citation(p_project,e) is null)
 )
 select case when (select count(distinct notewise_private.summary_citation(p_project,e)) from valid cross join lateral jsonb_array_elements(c->'evidence') e)>=2
   then coalesce(jsonb_agg(c order by ord),'[]') else '[]'::jsonb end into visible from valid;
 return notewise_private.summary_wire(snap,true,visible);
end $$;

create function public.claim_project_summary(p_project uuid,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare state notewise_private.summary_state; snap notewise_private.summary_snapshots;
begin
 select * into state from notewise_private.summary_state where project_id=p_project and owner_id=auth.uid() for update;
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if not notewise_private.is_organization_writer() then raise insufficient_privilege; end if;
 if p_key is null then raise exception using errcode='PT400',message='Missing receipt key.'; end if;
 select * into snap from notewise_private.summary_snapshots where project_id=p_project and owner_id=auth.uid() and request_key=p_key;
 if found then return jsonb_build_object('result',notewise_private.summary_wire(snap,false,snap.claims)); end if;
 if state.lease_until>clock_timestamp() then raise exception using errcode='PT409',message='operationInProgress'; end if;
 update notewise_private.summary_state set lease=gen_random_uuid(),lease_until=clock_timestamp()+interval '75 seconds',
   base_revision=revision,request_key=p_key,source_window=notewise_private.summary_window(p_project),
   eligible=(select count(*) from public.captures where owner_id=auth.uid() and project_id=p_project)+
     (select count(*) from public.records where owner_id=auth.uid() and project_id=p_project)
   where project_id=p_project returning * into state;
 return jsonb_build_object('lease',state.lease,'sources',state.source_window);
end $$;

create function public.release_project_summary(p_project uuid,p_lease uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not notewise_private.is_organization_writer() then raise insufficient_privilege; end if;
 update notewise_private.summary_state set lease=null,lease_until=null,source_window=null,request_key=null
   where owner_id=auth.uid() and project_id=p_project and lease=p_lease;
end $$;

create function public.publish_project_summary(p_project uuid,p_lease uuid,p_claims jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare state notewise_private.summary_state; snap notewise_private.summary_snapshots; claim jsonb; e jsonb; lineage text; cited text[]:='{}';
begin
 select * into state from notewise_private.summary_state where owner_id=auth.uid() and project_id=p_project for update;
 if not found then raise exception using errcode='PT404',message='Resource not found.'; end if;
 if not notewise_private.is_organization_writer() then raise insufficient_privilege; end if;
 if p_lease is null or state.lease is distinct from p_lease or state.lease_until<=clock_timestamp() or state.revision<>state.base_revision then
   raise exception using errcode='PT409',message='staleVersion'; end if;
 if jsonb_typeof(p_claims) is distinct from 'array' or jsonb_array_length(p_claims)>8 then
   raise exception using errcode='PT502',message='invalidAiOutput'; end if;
 for claim in select value from jsonb_array_elements(p_claims) loop
   if jsonb_typeof(claim) is distinct from 'object' or claim-array['text','evidence']<>'{}'
     or jsonb_typeof(claim->'text') is distinct from 'string' or char_length(notewise_private.trim_text(claim->>'text')) not between 1 and 2400
     or jsonb_typeof(claim->'evidence') is distinct from 'array' then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
   if jsonb_array_length(claim->'evidence') not between 1 and 4 then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
   for e in select value from jsonb_array_elements(claim->'evidence') loop
     if jsonb_typeof(e) is distinct from 'object' or e-array['source','recordVersion','excerpt']<>'{}' or
       jsonb_typeof(e->'excerpt') is distinct from 'string' or char_length(notewise_private.trim_text(e->>'excerpt')) not between 1 and 500 or
       not exists(select from jsonb_array_elements(state.source_window) src where src->'source'=e->'source' and src->'recordVersion'=e->'recordVersion')
       then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
     lineage:=notewise_private.summary_citation(p_project,e);
     if lineage is null then raise exception using errcode='PT502',message='invalidAiOutput'; end if;
     if not lineage=any(cited) then cited:=array_append(cited,lineage); end if;
   end loop;
 end loop;
 insert into notewise_private.summary_snapshots(owner_id,project_id,request_key,revision,coverage,claims)
 values(auth.uid(),p_project,state.request_key,state.revision,jsonb_build_object('considered',jsonb_array_length(state.source_window),'eligible',state.eligible),
   case when cardinality(cited)>=2 then p_claims else '[]'::jsonb end) returning * into snap;
 update notewise_private.summary_state set latest=snap.id,lease=null,lease_until=null,source_window=null,request_key=null where project_id=p_project;
 return notewise_private.summary_wire(snap,false,snap.claims);
end $$;

revoke all on function notewise_private.init_summary_state,notewise_private.invalidate_summary,notewise_private.summary_window,
 notewise_private.summary_wire,notewise_private.summary_citation from public,anon,authenticated;
revoke all on function public.project_overview,public.read_project_summary,public.claim_project_summary,
 public.release_project_summary,public.publish_project_summary from public,anon,authenticated;
grant execute on function public.project_overview,public.read_project_summary,public.claim_project_summary,
 public.release_project_summary,public.publish_project_summary to authenticated;
