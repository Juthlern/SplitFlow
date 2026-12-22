-- Run ONLY against a local test database with all migrations applied.
-- Uses synthetic identities, validates RPCs as authenticated and rolls back.
begin;
insert into auth.users (id, raw_user_meta_data) values
 ('00000000-0000-4000-8000-000000000001', '{"display_name":"Test A"}'),
 ('00000000-0000-4000-8000-000000000002', '{"display_name":"Test B"}'),
 ('00000000-0000-4000-8000-000000000003', '{"display_name":"Test C"}');
insert into public.groups (id, name, owner_id) values
 ('00000000-0000-4000-8000-000000000010', 'Custom splits test', '00000000-0000-4000-8000-000000000001');
insert into public.group_members (group_id, user_id) values
 ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000002');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$
declare
  a uuid := '00000000-0000-4000-8000-000000000001';
  b uuid := '00000000-0000-4000-8000-000000000002';
  c uuid := '00000000-0000-4000-8000-000000000003';
  grp uuid := '00000000-0000-4000-8000-000000000010';
  expense uuid;
  eq uuid;
begin
  expense := public.create_expense_with_splits(grp, a, 100000, 'Cafe', date '2026-12-22', array[a,b], array[75000,25000]::numeric[]);
  if (select array_agg(amount_minor order by user_id) from public.expense_splits where expense_id=expense) is distinct from array[75000,25000]::bigint[] then
    raise exception 'Incorrect persisted 75/25 shares';
  end if;
  eq := public.create_expense(grp,a,101,'Cafe',date '2026-12-22',array[a,b]);
  if (select array_agg(amount_minor order by user_id) from public.expense_splits where expense_id=eq) is distinct from array[51,50]::bigint[] then
    raise exception 'Legacy equal allocation changed';
  end if;
  perform public.update_expense_with_splits(expense,grp,1,a,100001,'Cafe',date '2026-12-22',array[a,b],array[75001,25000]::numeric[]);
  if (select revision from public.expenses where id=expense) <> 2
    or (select array_agg(amount_minor order by user_id) from public.expense_splits where expense_id=expense) is distinct from array[75001,25000]::bigint[] then
    raise exception 'Incorrect custom update';
  end if;

  begin
    perform public.update_expense(expense,grp,2,a,100001,'Cafe',date '2026-12-22',array[a,b]);
    raise exception 'Legacy edit silently flattened unequal amounts';
  exception when invalid_parameter_value then null;
  end;
  perform public.update_expense(eq,grp,1,a,103,'Cafe',date '2026-12-22',array[a,b]);
  if (select array_agg(amount_minor order by user_id) from public.expense_splits where expense_id=eq) is distinct from array[52,51]::bigint[] then
    raise exception 'Legacy edit failed for equal splits';
  end if;
  begin
    perform public.update_expense_with_splits(expense,grp,2,a,100001,'Cafe',date '2026-12-22',array[a,b],array[1,2]::numeric[]);
    raise exception 'Invalid total accepted';
  exception when invalid_parameter_value then null;
  end;
  if (select revision from public.expenses where id=expense) <> 2
    or (select array_agg(amount_minor order by user_id) from public.expense_splits where expense_id=expense) is distinct from array[75001,25000]::bigint[] then
    raise exception 'Invalid update did not rollback';
  end if;
  begin
    perform public.update_expense_with_splits(expense,grp,1,a,100001,'Cafe',date '2026-12-22',array[a,b],array[75001,25000]::numeric[]);
    raise exception 'Stale revision accepted';
  exception when serialization_failure then null;
  end;
  begin
    perform public.create_expense_with_splits(grp,a,100,'Cafe',date '2026-12-22',array[a,b],array[100.5,-0.5]::numeric[]);
    raise exception 'Invalid negative or fractional accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.create_expense_with_splits(grp,a,100,'Cafe',date '2026-12-22',array[a,b],array[100]::numeric[]);
    raise exception 'Wrong array length accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.create_expense_with_splits(grp,a,100,'Cafe',date '2026-12-22',array[a,a],array[50,50]::numeric[]);
    raise exception 'Duplicate member accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.create_expense_with_splits(grp,a,100,'Cafe',date '2026-12-22',array[a,c],array[50,50]::numeric[]);
    raise exception 'Non-member accepted';
  exception when invalid_parameter_value then null;
  end;
  if (select count(*) from public.expenses where group_id=grp) <> 2 then
    raise exception 'Invalid create left an expense';
  end if;

  perform set_config('request.jwt.claim.sub',b::text,true);
  begin
    perform public.update_expense_with_splits(expense,grp,2,b,100001,'Cafe',date '2026-12-22',array[a,b],array[75001,25000]::numeric[]);
    raise exception 'Non-creator update accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform splitflow_private.replace_expense_allocations(expense,grp,100001,array[a,b],array[1,100000]::numeric[]);
    raise exception 'Private helper was directly callable';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',c::text,true);
  if exists(select 1 from public.expenses where group_id=grp) then
    raise exception 'Nonmember can read expenses';
  end if;
  begin
    perform public.create_expense_with_splits(grp,a,100,'Cafe',date '2026-12-22',array[a,b],array[50,50]::numeric[]);
    raise exception 'Nonmember can create expense';
  exception when insufficient_privilege then null;
  end;
  raise notice 'Custom shares, legacy equal, revision, rollback, member isolation and helper grants verified';
end;
$$;
reset role;
do $$
begin
  if has_function_privilege('anon','public.create_expense_with_splits(uuid,uuid,numeric,text,date,uuid[],numeric[],text)','EXECUTE')
    or has_function_privilege('anon','public.update_expense_with_splits(uuid,uuid,integer,uuid,numeric,text,date,uuid[],numeric[],text)','EXECUTE')
    or has_function_privilege('anon','splitflow_private.create_expense_with_splits(uuid,uuid,numeric,text,date,uuid[],numeric[],text)','EXECUTE') then
    raise exception 'Anonymous execute grant';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('create_expense_with_splits','update_expense_with_splits') and p.prosecdef) then
    raise exception 'Public wrappers unexpectedly elevated';
  end if;
  raise notice 'Anonymous grant and invoker wrapper checks passed';
end;
$$;
set constraints all immediate;
rollback;
