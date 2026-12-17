alter table public.expenses add column revision integer not null default 1 check (revision > 0);

create function splitflow_private.checked_amount(p_amount numeric)
returns bigint language plpgsql immutable set search_path = '' as $$
begin
  if p_amount is null or p_amount not between 1 and 9007199254740991
      or trunc(p_amount) <> p_amount then
    raise exception using errcode = '22023', message = 'Amount must be a positive safe integer in kopecks';
  end if;
  return p_amount::bigint;
end;
$$;

create function splitflow_private.insert_expense_splits(
  expense uuid, grp uuid, amount bigint, members uuid[]
) returns void language plpgsql set search_path = '' as $$
declare
  member_count integer := coalesce(cardinality(members), 0);
begin
  if member_count = 0 or member_count <> (
    select count(*) from public.group_members where group_id = grp and user_id = any(members)
  ) then
    raise exception using errcode = '22023', message = 'Participants must be distinct members of the group';
  end if;
  insert into public.expense_splits (expense_id, group_id, user_id, amount_minor)
  select expense, grp, user_id,
         amount / member_count
         + case when row_number() over (order by user_id) <= amount % member_count then 1 else 0 end
  from unnest(members) as selected(user_id);
end;
$$;

create or replace function splitflow_private.create_expense(
  p_group_id uuid, p_payer_id uuid, p_amount_minor numeric, p_category text,
  p_spent_on date, p_member_ids uuid[], p_description text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  new_expense uuid;
  amount bigint;
begin
  if not exists (select 1 from public.group_members where group_id = p_group_id and user_id = caller) then
    raise exception using errcode = '42501', message = 'Group membership required';
  end if;
  amount := splitflow_private.checked_amount(p_amount_minor);
  insert into public.expenses (group_id, payer_id, created_by, amount_minor, category, spent_on, description)
  values (p_group_id, p_payer_id, caller, amount, btrim(p_category), p_spent_on, p_description)
  returning id into new_expense;
  perform splitflow_private.insert_expense_splits(new_expense, p_group_id, amount, p_member_ids);
  return new_expense;
end;
$$;

create function splitflow_private.lock_own_expense(expense uuid, grp uuid, expected_revision integer)
returns void language plpgsql set search_path = '' as $$
declare
  current_revision integer;
begin
  select e.revision into current_revision
  from public.expenses e
  where e.id = expense and e.group_id = grp and e.created_by = auth.uid()
    and exists (select 1 from public.group_members where group_id = grp and user_id = auth.uid())
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'Expense creator access required';
  end if;
  if current_revision is distinct from expected_revision then
    raise exception using errcode = '40001', message = 'The expense has changed';
  end if;
end;
$$;

create function splitflow_private.update_expense(
  p_expense_id uuid, p_group_id uuid, p_revision integer, p_payer_id uuid, p_amount_minor numeric,
  p_category text, p_spent_on date, p_member_ids uuid[], p_description text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare amount bigint;
begin
  perform splitflow_private.lock_own_expense(p_expense_id, p_group_id, p_revision);
  amount := splitflow_private.checked_amount(p_amount_minor);
  update public.expenses set payer_id = p_payer_id, amount_minor = amount, category = btrim(p_category),
    spent_on = p_spent_on, description = p_description, revision = revision + 1
  where id = p_expense_id;
  delete from public.expense_splits where expense_id = p_expense_id;
  perform splitflow_private.insert_expense_splits(p_expense_id, p_group_id, amount, p_member_ids);
  return p_expense_id;
end;
$$;

create function splitflow_private.delete_expense(p_expense_id uuid, p_group_id uuid, p_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform splitflow_private.lock_own_expense(p_expense_id, p_group_id, p_revision);
  delete from public.expenses where id = p_expense_id;
end;
$$;

create function splitflow_private.record_settlement(
  p_id uuid, p_group_id uuid, p_from_user_id uuid, p_to_user_id uuid, p_amount_minor numeric, p_settled_on date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  amount bigint;
begin
  if caller is null or (caller is distinct from p_from_user_id and caller is distinct from p_to_user_id)
     or not exists (select 1 from public.group_members where group_id = p_group_id and user_id = caller) then
    raise exception using errcode = '42501', message = 'Only participants in the return can record it';
  end if;
  amount := splitflow_private.checked_amount(p_amount_minor);
  insert into public.settlements (id, group_id, from_user_id, to_user_id, amount_minor, created_by, settled_on)
  values (p_id, p_group_id, p_from_user_id, p_to_user_id, amount, caller, p_settled_on)
  on conflict (id) do nothing;
  if not found and not exists (
    select 1 from public.settlements s where s.id = p_id and s.created_by = caller
     and (s.group_id, s.from_user_id, s.to_user_id, s.amount_minor, s.settled_on)
       = (p_group_id, p_from_user_id, p_to_user_id, amount, p_settled_on)
  ) then
    raise exception using errcode = '23505', message = 'Settlement request already exists';
  end if;
  return p_id;
end;
$$;

create function public.update_expense(
  p_expense_id uuid, p_group_id uuid, p_revision integer, p_payer_id uuid, p_amount_minor numeric,
  p_category text, p_spent_on date, p_member_ids uuid[], p_description text default null
) returns uuid language sql security invoker set search_path = '' as $$
  select splitflow_private.update_expense(p_expense_id, p_group_id, p_revision, p_payer_id,
    p_amount_minor, p_category, p_spent_on, p_member_ids, p_description);
$$;
create function public.delete_expense(p_expense_id uuid, p_group_id uuid, p_revision integer)
returns void language sql security invoker set search_path = '' as $$
  select splitflow_private.delete_expense(p_expense_id, p_group_id, p_revision);
$$;
create function public.record_settlement(
  p_id uuid, p_group_id uuid, p_from_user_id uuid, p_to_user_id uuid, p_amount_minor numeric, p_settled_on date
) returns uuid language sql security invoker set search_path = '' as $$
  select splitflow_private.record_settlement(p_id, p_group_id, p_from_user_id, p_to_user_id, p_amount_minor, p_settled_on);
$$;

-- One MVCC snapshot for the ledger, without independent REST pagination limits.
-- An inaccessible group yields NULL and every subquery also obeys RLS.
create function public.group_ledger(p_group_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.display_name) order by m.joined_at, m.user_id)
      from public.group_members m join public.profiles p on p.id = m.user_id
      where m.group_id = g.id
    ), '[]'::jsonb),
    'expenses', coalesce((
      select jsonb_agg(to_jsonb(e) || jsonb_build_object('splits', coalesce((
        select jsonb_agg(jsonb_build_object('userId', s.user_id, 'amountMinor', s.amount_minor) order by s.user_id)
        from public.expense_splits s where s.expense_id = e.id and s.group_id = g.id
      ), '[]'::jsonb)) order by e.spent_on desc, e.created_at desc, e.id)
      from public.expenses e where e.group_id = g.id
    ), '[]'::jsonb),
    'settlements', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.settled_on desc, s.id)
      from public.settlements s where s.group_id = g.id
    ), '[]'::jsonb)
  ) from public.groups g where g.id = p_group_id;
$$;

revoke all on function splitflow_private.checked_amount(numeric),
  splitflow_private.insert_expense_splits(uuid, uuid, bigint, uuid[]),
  splitflow_private.lock_own_expense(uuid, uuid, integer),
  splitflow_private.update_expense(uuid, uuid, integer, uuid, numeric, text, date, uuid[], text),
  splitflow_private.delete_expense(uuid, uuid, integer),
  splitflow_private.record_settlement(uuid, uuid, uuid, uuid, numeric, date)
from public, anon, authenticated;
grant execute on function
  splitflow_private.update_expense(uuid, uuid, integer, uuid, numeric, text, date, uuid[], text),
  splitflow_private.delete_expense(uuid, uuid, integer),
  splitflow_private.record_settlement(uuid, uuid, uuid, uuid, numeric, date)
to authenticated;
revoke all on function public.update_expense(uuid, uuid, integer, uuid, numeric, text, date, uuid[], text),
  public.delete_expense(uuid, uuid, integer), public.record_settlement(uuid, uuid, uuid, uuid, numeric, date),
  public.group_ledger(uuid)
from public, anon, authenticated;
grant execute on function public.update_expense(uuid, uuid, integer, uuid, numeric, text, date, uuid[], text),
  public.delete_expense(uuid, uuid, integer), public.record_settlement(uuid, uuid, uuid, uuid, numeric, date),
  public.group_ledger(uuid)
to authenticated;
