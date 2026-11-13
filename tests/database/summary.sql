begin;
insert into auth.users(id) values ('aaaaaaaa-0000-4000-8000-000000000001'),('bbbbbbbb-0000-4000-8000-000000000001');
insert into public.projects(id,owner_id,name) values
 ('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','Overview'),
 ('aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Other');
insert into notewise_private.organization_writer values(true,sha256(convert_to('isolated-fixture','UTF8')));
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);
do $$
declare
 p uuid:='aaaaaaaa-0000-4000-8000-000000000002';
 original public.captures;
 linked uuid;
 independent uuid;
 key uuid:=gen_random_uuid();
 work jsonb; saved jsonb; claims jsonb; evidence jsonb; rows jsonb;
begin
 if public.read_project_summary(p) is not null then raise exception 'Expected no saved summary'; end if;
 begin
   perform public.claim_project_summary(p,key);
   raise exception 'Browser obtained summary worker lease';
 exception when insufficient_privilege then null; end;
 perform set_config('request.headers','{"x-notewise-writer":"isolated-fixture"}',true);
 original:=public.save_capture(p,gen_random_uuid(),'Maybe use PostgreSQL.','auto',null);
 linked:=(public.manual_record(p,jsonb_build_object('captureId',original.id,'type','idea','topic','Legacy',
   'title','PostgreSQL','body',original.raw_text))->>'id')::uuid;
 work:=public.claim_project_summary(p,key);
 evidence:=jsonb_build_array(jsonb_build_object('source',jsonb_build_object('kind','capture','id',original.id),'recordVersion',null,'excerpt',original.raw_text),
   jsonb_build_object('source',jsonb_build_object('kind','record','id',linked),'recordVersion',1,'excerpt',original.raw_text));
 claims:=jsonb_build_array(jsonb_build_object('text','PostgreSQL is under consideration.','evidence',evidence));
 saved:=public.publish_project_summary(p,(work->>'lease')::uuid,claims);
 if saved->'claims' is distinct from '[]'::jsonb or saved#>>'{coverage,eligible}'<>'2' then raise exception 'Duplicate lineage supported a Summary'; end if;
 independent:=(public.manual_record(p,'{"type":"question","topic":null,"title":"PostgreSQL","body":"Will PostgreSQL fit?"}')->>'id')::uuid;
 key:=gen_random_uuid();work:=public.claim_project_summary(p,key);
 begin
   perform public.claim_project_summary(p,gen_random_uuid());
   raise exception 'Competing refresh admitted';
 exception when sqlstate 'PT409' then if sqlerrm<>'operationInProgress' then raise; end if; end;
 evidence:=jsonb_set(evidence,'{1,source,id}',to_jsonb(independent));
 evidence:=jsonb_set(evidence,'{1,excerpt}','"Will PostgreSQL fit?"');
 claims:=jsonb_build_array(jsonb_build_object('text','PostgreSQL is a possibility with an open question.','evidence',evidence));
 begin
   perform public.publish_project_summary(p,(work->>'lease')::uuid,jsonb_set(claims,'{0,evidence,0,excerpt}','"Unrelated."'));
   raise exception 'Forged citation accepted';
 exception when sqlstate 'PT502' then null; end;
 saved:=public.publish_project_summary(p,(work->>'lease')::uuid,claims);
 if saved->'claims' is distinct from claims or public.read_project_summary(p) is distinct from saved or
   public.claim_project_summary(p,key)->'result' is distinct from saved then raise exception 'Summary persistence/replay'; end if;
 work:=public.claim_project_summary(p,gen_random_uuid());
 perform public.release_project_summary(p,(work->>'lease')::uuid);
 if public.read_project_summary(p) is distinct from saved then raise exception 'Failed refresh erased prior success'; end if;
 rows:=public.project_overview(p,null,null,2);
 if jsonb_array_length(rows)<>2 or not exists(select from jsonb_array_elements(rows) r where r->>'id'=linked::text and r->>'topic'='Legacy' and r->'topicId'='null' and r->>'captureId'=original.id::text) then raise exception 'Overview lost source or legacy label'; end if;
 if public.project_overview(p,(rows#>>'{0,createdAt}')::timestamptz,(rows#>>'{0,id}')::uuid,1)->0 is distinct from rows->1 then raise exception 'Unstable continuation'; end if;
 if exists(select from public.records where project_id=p and version<>1) then raise exception 'Refresh changed Records'; end if;
 perform set_config('request.jwt.claim.sub','bbbbbbbb-0000-4000-8000-000000000001',true);
 begin perform public.claim_project_summary(p,key);raise exception 'Foreign receipt';exception when sqlstate 'PT404' then null;end;
 begin perform public.read_project_summary(p);raise exception 'Foreign summary';exception when sqlstate 'PT404' then null;end;
 begin perform public.project_overview(p,null,null,1);raise exception 'Foreign overview';exception when sqlstate 'PT404' then null;end;
end $$;
reset role;
update public.records set body='New question?' where type='question';
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);
do $$
declare saved jsonb:=public.read_project_summary('aaaaaaaa-0000-4000-8000-000000000002');
begin
 if saved->'stale' is distinct from 'true'::jsonb or saved->'claims' is distinct from '[]'::jsonb then raise exception 'Stale citation exposed'; end if;
end $$;
rollback;
