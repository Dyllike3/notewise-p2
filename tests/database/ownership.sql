-- Run only in an isolated test database. No fixture data survives the transaction.
begin;
insert into auth.users (id) values
  ('aaaaaaaa-0000-4000-8000-000000000001'), ('bbbbbbbb-0000-4000-8000-000000000001');
insert into public.projects (owner_id, id, name) values
  ('aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000002','Alice'),
  ('bbbbbbbb-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','Bob');
insert into public.captures (owner_id, project_id, id, raw_text) values
  ('aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000003', E'  original\r\ntext  ');
insert into public.records (owner_id, project_id, capture_id, type, title, body) values
  ('aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000003','idea','Note','Manual recovery');

do $$
begin
  begin
    insert into public.records (owner_id, project_id, capture_id, type, title, body) values
      ('bbbbbbbb-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000003','idea','Bad link','Wrong source');
    raise exception 'Foreign source accepted';
  exception when foreign_key_violation then null;
  end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','bbbbbbbb-0000-4000-8000-000000000001',true);
do $$
begin
  if (select count(*) from public.projects) <> 1
     or exists(select from public.captures) or exists(select from public.records) then
    raise exception 'Foreign workspace rows visible';
  end if;
  update public.projects set name = 'Stolen' where name = 'Alice';
  if found then raise exception 'Foreign update succeeded'; end if;
  delete from public.projects where name = 'Alice';
  if found then raise exception 'Foreign delete succeeded'; end if;
  begin
    insert into public.projects (owner_id,name) values ('aaaaaaaa-0000-4000-8000-000000000001','Spoof');
    raise exception 'Owner spoof succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);
do $$
begin
  if (select raw_text from public.captures) is distinct from E'  original\r\ntext  '
     or (select count(*) from public.records) <> 1 then raise exception 'Missing original capture or record'; end if;
  begin
    update public.captures set raw_text = 'rewritten';
    if found then raise exception 'Raw text is mutable'; end if;
  exception when insufficient_privilege then null;
  end;
  delete from public.projects where name = 'Alice';
  if not found then raise exception 'Owner delete failed'; end if;
end $$;
reset role;
do $$
begin
  if exists(select from public.captures) or exists(select from public.records) then raise exception 'Orphaned children'; end if;
  if not exists(select from public.projects where name = 'Bob') then raise exception 'Collateral deletion'; end if;
end $$;
rollback;
