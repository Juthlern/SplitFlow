-- Preserve the existing equal split RPC contracts and ledger schema.
-- Reuse authorization and revision checks. New allocation writes are atomic;
-- an exception rolls back every related write. Legacy edits cannot flatten unequal shares.
create function splitflow_private.replace_expense_allocations(
  expense uuid, grp uuid, amount numeric, members uuid[], shares numeric[]
) returns void language plpgsql set search_path = '' as $$
begin
  if coalesce(cardinality(members), 0) = 0
     or cardinality(members) is distinct from cardinality(shares)
     or cardinality(members) <> (select count(*) from public.group_members where group_id = grp and user_id = any(members))
     or exists (select 1 from unnest(shares) as val(share)
       where share is null or share not between 0 and 9007199254740991 or trunc(share) <> share)
     or (select sum(share) from unnest(shares) as val(share)) is distinct from amount then
    raise exception using errcode = '22023', message = 'Expense allocations must sum exactly to the amount';
  end if;
  delete from public.expense_splits s where s.expense_id = expense and s.group_id = grp;
  insert into public.expense_splits (expense_id, group_id, user_id, amount_minor)
  select expense, grp, member_id, share::bigint
  from unnest(members, shares) as allocation(member_id, share);
end;
$$;

create function splitflow_private.create_expense_with_splits(
  p_group_id uuid, p_payer_id uuid, p_amount_minor numeric, p_category text,
  p_spent_on date, p_member_ids uuid[], p_share_amounts numeric[], p_description text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare expense uuid;
begin
  expense := splitflow_private.create_expense(p_group_id, p_payer_id, p_amount_minor, p_category,
    p_spent_on, p_member_ids, p_description);
  perform splitflow_private.replace_expense_allocations(expense, p_group_id, p_amount_minor, p_member_ids, p_share_amounts);
  return expense;
end;
$$;

create function splitflow_private.update_expense_with_splits(
  p_expense_id uuid, p_group_id uuid, p_revision integer, p_payer_id uuid, p_amount_minor numeric,
  p_category text, p_spent_on date, p_member_ids uuid[], p_share_amounts numeric[], p_description text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare amount bigint;
begin
  perform splitflow_private.lock_own_expense(p_expense_id, p_group_id, p_revision);
  amount := splitflow_private.checked_amount(p_amount_minor);
  update public.expenses set payer_id = p_payer_id, amount_minor = amount, category = btrim(p_category),
    spent_on = p_spent_on, description = p_description, revision = revision + 1
  where id = p_expense_id;
  perform splitflow_private.replace_expense_allocations(p_expense_id, p_group_id, amount, p_member_ids, p_share_amounts);
  return p_expense_id;
end;
$$;

-- Older clients default to equal shares on edit. Fail closed if they try to
-- silently flatten a historical unequal allocation after a frontend rollback.
create or replace function splitflow_private.update_expense(
  p_expense_id uuid, p_group_id uuid, p_revision integer, p_payer_id uuid, p_amount_minor numeric,
  p_category text, p_spent_on date, p_member_ids uuid[], p_description text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare amount bigint;
begin
  perform splitflow_private.lock_own_expense(p_expense_id, p_group_id, p_revision);
  if exists (
    select 1 from (
      select s.amount_minor as actual,
        e.amount_minor / count(*) over () + case
          when row_number() over (order by s.user_id) <= e.amount_minor % count(*) over () then 1 else 0 end as expected
      from public.expense_splits s join public.expenses e on e.id = s.expense_id and e.group_id = s.group_id
      where s.expense_id = p_expense_id and s.group_id = p_group_id
    ) allocations where actual <> expected
  ) then
    raise exception using errcode = '22023', message = 'Unequal expense requires explicit allocation';
  end if;
  amount := splitflow_private.checked_amount(p_amount_minor);
  update public.expenses set payer_id = p_payer_id, amount_minor = amount, category = btrim(p_category),
    spent_on = p_spent_on, description = p_description, revision = revision + 1
  where id = p_expense_id;
  delete from public.expense_splits where expense_id = p_expense_id;
  perform splitflow_private.insert_expense_splits(p_expense_id, p_group_id, amount, p_member_ids);
  return p_expense_id;
end;
$$;

create function public.create_expense_with_splits(
  p_group_id uuid, p_payer_id uuid, p_amount_minor numeric, p_category text,
  p_spent_on date, p_member_ids uuid[], p_share_amounts numeric[], p_description text default null
) returns uuid language sql security invoker set search_path = '' as $$
  select splitflow_private.create_expense_with_splits(p_group_id, p_payer_id, p_amount_minor,
    p_category, p_spent_on, p_member_ids, p_share_amounts, p_description);
$$;

create function public.update_expense_with_splits(
  p_expense_id uuid, p_group_id uuid, p_revision integer, p_payer_id uuid, p_amount_minor numeric,
  p_category text, p_spent_on date, p_member_ids uuid[], p_share_amounts numeric[], p_description text default null
) returns uuid language sql security invoker set search_path = '' as $$
  select splitflow_private.update_expense_with_splits(p_expense_id, p_group_id, p_revision, p_payer_id,
    p_amount_minor, p_category, p_spent_on, p_member_ids, p_share_amounts, p_description);
$$;

revoke all on function
  splitflow_private.replace_expense_allocations(uuid, uuid, numeric, uuid[], numeric[]),
  splitflow_private.create_expense_with_splits(uuid, uuid, numeric, text, date, uuid[], numeric[], text),
  splitflow_private.update_expense_with_splits(uuid, uuid, integer, uuid, numeric, text, date, uuid[], numeric[], text),
  public.create_expense_with_splits(uuid, uuid, numeric, text, date, uuid[], numeric[], text),
  public.update_expense_with_splits(uuid, uuid, integer, uuid, numeric, text, date, uuid[], numeric[], text)
from public, anon, authenticated;
grant execute on function
  splitflow_private.create_expense_with_splits(uuid, uuid, numeric, text, date, uuid[], numeric[], text),
  splitflow_private.update_expense_with_splits(uuid, uuid, integer, uuid, numeric, text, date, uuid[], numeric[], text),
  public.create_expense_with_splits(uuid, uuid, numeric, text, date, uuid[], numeric[], text),
  public.update_expense_with_splits(uuid, uuid, integer, uuid, numeric, text, date, uuid[], numeric[], text)
to authenticated;
