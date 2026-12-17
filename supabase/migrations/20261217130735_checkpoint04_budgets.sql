-- Existing PK, month/amount checks, and read policies remain in force.
create function splitflow_private.set_budget(p_group_id uuid, p_month date, p_limit_minor numeric)
returns bigint language plpgsql security definer set search_path = '' as $$
declare amount bigint;
begin
  perform 1 from public.groups g where g.id = p_group_id and g.owner_id = auth.uid() for share;
  if not found then
    raise exception using errcode = '42501', message = 'Group owner access required';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    raise exception using errcode = '22023', message = 'Expected the first day of a month';
  end if;

  amount := splitflow_private.checked_amount(p_limit_minor);
  insert into public.budgets (group_id, month, limit_minor)
  values (p_group_id, p_month, amount)
  on conflict (group_id, month) do update set limit_minor = excluded.limit_minor;
  return amount;
end;
$$;

create function public.set_budget(p_group_id uuid, p_month date, p_limit_minor numeric)
returns bigint language sql security invoker set search_path = '' as $$
  select splitflow_private.set_budget(p_group_id, p_month, p_limit_minor);
$$;

revoke all on function splitflow_private.set_budget(uuid, date, numeric), public.set_budget(uuid, date, numeric)
from public, anon, authenticated;
grant execute on function splitflow_private.set_budget(uuid, date, numeric), public.set_budget(uuid, date, numeric)
to authenticated;
