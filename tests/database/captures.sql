begin;
insert into auth.users (id) values ('aaaaaaaa-0000-4000-8000-000000000001'), ('bbbbbbbb-0000-4000-8000-000000000001');
insert into public.projects(id, owner_id, name) values
 ('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','One'),
 ('aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Two');
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);
do $$
declare
  parent uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  key uuid := gen_random_uuid();
  original public.captures;
  replay public.captures;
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
  perform set_config('request.jwt.claim.sub','bbbbbbbb-0000-4000-8000-000000000001',true);
  if exists (select from public.captures) then raise exception 'Foreign capture visible'; end if;
  begin
    perform public.save_capture(parent, key, 'stolen', 'auto', null);
    raise exception 'Foreign replay succeeded';
  exception when sqlstate 'PT404' then null;
  end;
end $$;
rollback;
