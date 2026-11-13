begin;
insert into auth.users (id) values ('aaaaaaaa-0000-4000-8000-000000000001'), ('bbbbbbbb-0000-4000-8000-000000000001');
insert into public.projects(id, owner_id, name) values
 ('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','One'),
 ('aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Two');
insert into notewise_private.organization_writer values (true, sha256(convert_to('isolated-fixture','UTF8')));
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);
do $$
declare
  parent uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  key uuid := gen_random_uuid();
  original public.captures;
  replay public.captures;
  proposals jsonb;
  candidate jsonb := jsonb_build_array(jsonb_build_object('type','reference','topic',null,'title','source','body','source','sourceExcerpt','source','reason','Original text.'));
begin
  original := public.save_capture(parent, key, E'  source\r\n', 'prefer', 'reference');
  replay := public.save_capture(parent, key, E'  source\r\n', 'prefer', 'reference');
  if original.id is null or original.id <> replay.id or original.raw_text <> E'  source\r\n' then
    raise exception 'Capture replay changed the original';
  end if;
  begin
    perform public.save_capture(parent, key, 'different', 'prefer', 'reference');
    raise exception 'Conflicting receipt succeeded';
  exception when sqlstate 'PT409' then null;
  end;
  replay := public.save_capture('aaaaaaaa-0000-4000-8000-000000000003', key, 'independent', 'auto', null);
  if original.id = replay.id then raise exception 'Cross-project replay'; end if;
  if exists (select from public.records) then raise exception 'Capture created a record'; end if;
  begin
    perform public.publish_organization(original.id, candidate);
    raise exception 'Browser manufactured verified suggestions';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.headers','{"x-notewise-writer":"isolated-fixture"}',true);
  if not public.reserve_ai_call() then raise exception 'Unexpected quota denial'; end if;
  proposals := public.publish_organization(original.id, candidate);
  if jsonb_array_length(proposals) <> 1 or proposals->0->>'id' is null or
    proposals->0->>'captureId' <> original.id::text or public.publish_organization(original.id,'[]') <> proposals then
    raise exception 'Unstable proposal identity';
  end if;
  if public.publish_organization(replay.id,'[]') <> '[]' or
    public.publish_organization(replay.id,candidate) <> '[]' then raise exception 'Empty result lost'; end if;
  if exists (select from public.records) then raise exception 'Organization accepted records'; end if;
  perform set_config('request.jwt.claim.sub','bbbbbbbb-0000-4000-8000-000000000001',true);
  if exists (select from public.captures) then raise exception 'Foreign capture visible'; end if;
  if exists(select from public.capture_suggestions) or exists(select from public.organizations) then
    raise exception 'Foreign proposals visible'; end if;
  begin
    perform public.publish_organization(original.id, candidate);
    raise exception 'Foreign organization succeeded';
  exception when sqlstate 'PT404' then null;
  end;
  begin
    perform public.save_capture(parent, key, 'stolen', 'auto', null);
    raise exception 'Foreign replay succeeded';
  exception when sqlstate 'PT404' then null;
  end;
end $$;
rollback;
