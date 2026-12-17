create schema splitflow_private;
revoke all on schema splitflow_private from public, anon, authenticated;
grant usage on schema splitflow_private to authenticated;

create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  owner_id uuid not null,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_group_idx on public.group_members (user_id, group_id);

-- The group and the owner's membership must be created in the same transaction.
alter table public.groups add constraint group_owner_membership
  foreign key (id, owner_id) references public.group_members (group_id, user_id)
  deferrable initially deferred;

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at > created_at),
  revoked_at timestamptz check (revoked_at >= created_at)
);
create index invites_group_created_idx on public.invites (group_id, created_at desc);

create table public.budgets (
  group_id uuid not null references public.groups (id) on delete cascade,
  month date not null check (extract(day from month) = 1 and isfinite(month)),
  limit_minor bigint not null check (limit_minor between 1 and 9007199254740991),
  primary key (group_id, month)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  payer_id uuid not null,
  created_by uuid not null,
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  category text not null check (char_length(btrim(category)) between 1 and 80),
  description text check (char_length(description) <= 500),
  spent_on date not null check (isfinite(spent_on)),
  created_at timestamptz not null default now(),
  unique (id, group_id),
  foreign key (group_id, payer_id) references public.group_members (group_id, user_id),
  foreign key (group_id, created_by) references public.group_members (group_id, user_id)
);
create index expenses_group_date_idx on public.expenses (group_id, spent_on desc);
create index expenses_group_payer_idx on public.expenses (group_id, payer_id);
create index expenses_group_creator_idx on public.expenses (group_id, created_by);

create table public.expense_splits (
  expense_id uuid not null,
  group_id uuid not null,
  user_id uuid not null,
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  primary key (expense_id, user_id),
  foreign key (expense_id, group_id) references public.expenses (id, group_id) on delete cascade,
  foreign key (group_id, user_id) references public.group_members (group_id, user_id)
);
create index expense_splits_group_user_idx on public.expense_splits (group_id, user_id);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  from_user_id uuid not null,
  to_user_id uuid not null,
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  created_by uuid not null,
  settled_on date not null check (isfinite(settled_on)),
  check (from_user_id <> to_user_id),
  foreign key (group_id, from_user_id) references public.group_members (group_id, user_id),
  foreign key (group_id, to_user_id) references public.group_members (group_id, user_id),
  foreign key (group_id, created_by) references public.group_members (group_id, user_id)
);
create index settlements_group_sender_idx on public.settlements (group_id, from_user_id);
create index settlements_group_recipient_idx on public.settlements (group_id, to_user_id);
create index settlements_group_creator_idx on public.settlements (group_id, created_by);

create function splitflow_private.create_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(left(btrim(new.raw_user_meta_data ->> 'display_name'), 80), ''), 'Участник'));
  return new;
end;
$$;

create trigger splitflow_create_profile
after insert on auth.users
for each row execute function splitflow_private.create_profile();

insert into public.profiles (id, display_name)
select id, 'Участник' from auth.users
on conflict (id) do nothing;

-- These lookups use the caller's Auth identity and do not recurse through RLS.
create function splitflow_private.my_group_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select group_id from public.group_members where user_id = (select auth.uid());
$$;

create function splitflow_private.my_owned_group_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.groups where owner_id = (select auth.uid());
$$;
create index groups_owner_idx on public.groups (owner_id);

create function splitflow_private.my_visible_profile_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct peer.user_id
  from public.group_members mine
  join public.group_members peer using (group_id)
  where mine.user_id = (select auth.uid());
$$;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.invites enable row level security;
alter table public.budgets enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements enable row level security;

revoke all on table public.profiles, public.groups, public.group_members, public.invites,
  public.budgets, public.expenses, public.expense_splits, public.settlements
from public, anon, authenticated;
grant select on table public.profiles, public.groups, public.group_members,
  public.budgets, public.expenses, public.expense_splits, public.settlements to authenticated;
grant select (id, group_id, created_at, expires_at, revoked_at) on public.invites to authenticated;

create policy visible_profiles on public.profiles for select to authenticated
  using (id = (select auth.uid()) or id in (select splitflow_private.my_visible_profile_ids()));
create policy member_groups on public.groups for select to authenticated
  using (id in (select splitflow_private.my_group_ids()));
create policy member_list on public.group_members for select to authenticated
  using (group_id in (select splitflow_private.my_group_ids()));
create policy owner_invites on public.invites for select to authenticated
  using (group_id in (select splitflow_private.my_owned_group_ids()));
create policy member_budgets on public.budgets for select to authenticated
  using (group_id in (select splitflow_private.my_group_ids()));
create policy member_expenses on public.expenses for select to authenticated
  using (group_id in (select splitflow_private.my_group_ids()));
create policy member_splits on public.expense_splits for select to authenticated
  using (group_id in (select splitflow_private.my_group_ids()));
create policy member_settlements on public.settlements for select to authenticated
  using (group_id in (select splitflow_private.my_group_ids()));

create function splitflow_private.create_group(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  new_group uuid;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  insert into public.groups (name, owner_id)
  values (btrim(p_name), caller) returning id into new_group;
  insert into public.group_members (group_id, user_id) values (new_group, caller);
  return new_group;
end;
$$;

create function splitflow_private.create_invite(p_group_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  code text;
begin
  if not exists (select 1 from public.groups where id = p_group_id and owner_id = auth.uid()) then
    raise exception using errcode = '42501', message = 'Only the group owner can create invitations';
  end if;

  code := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.invites (group_id, token_hash, expires_at)
  values (p_group_id, sha256(convert_to(code, 'UTF8')), now() + interval '7 days');
  return code;
end;
$$;

create function splitflow_private.revoke_invite(p_group_id uuid, p_invite_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.groups where id = p_group_id and owner_id = auth.uid()) then
    raise exception using errcode = '42501', message = 'Only the group owner can revoke invitations';
  end if;

  update public.invites set revoked_at = coalesce(revoked_at, clock_timestamp())
  where id = p_invite_id and group_id = p_group_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Invitation not found';
  end if;
end;
$$;

create function splitflow_private.join_group(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  invitation public.invites%rowtype;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if p_code is null or p_code !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Invalid or inactive invitation';
  end if;

  -- The row lock orders join attempts against revocation of the same invitation.
  select * into invitation from public.invites
  where token_hash = sha256(convert_to(p_code, 'UTF8')) for update;
  if not found or invitation.revoked_at is not null or invitation.expires_at <= clock_timestamp() then
    raise exception using errcode = '22023', message = 'Invalid or inactive invitation';
  end if;

  insert into public.group_members (group_id, user_id) values (invitation.group_id, caller)
  on conflict (group_id, user_id) do nothing;
  return invitation.group_id;
end;
$$;

create function splitflow_private.create_expense(
  p_group_id uuid, p_payer_id uuid, p_amount_minor numeric, p_category text,
  p_spent_on date, p_member_ids uuid[], p_description text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  new_expense uuid;
  member_count integer := coalesce(cardinality(p_member_ids), 0);
  amount bigint;
begin
  if not exists (select 1 from public.group_members where group_id = p_group_id and user_id = caller) then
    raise exception using errcode = '42501', message = 'Group membership required';
  end if;
  if p_amount_minor is null or p_amount_minor not between 1 and 9007199254740991
      or trunc(p_amount_minor) <> p_amount_minor then
    raise exception using errcode = '22023', message = 'Amount must be a positive safe integer in kopecks';
  end if;
  if member_count = 0 or member_count <> (
    select count(*) from public.group_members
    where group_id = p_group_id and user_id = any(p_member_ids)
  ) then
    raise exception using errcode = '22023', message = 'Participants must be distinct members of the group';
  end if;

  amount := p_amount_minor::bigint;
  insert into public.expenses (group_id, payer_id, created_by, amount_minor, category, spent_on, description)
  values (p_group_id, p_payer_id, caller, amount, btrim(p_category), p_spent_on, p_description)
  returning id into new_expense;

  insert into public.expense_splits (expense_id, group_id, user_id, amount_minor)
  select new_expense, p_group_id, user_id,
         amount / member_count
         + case when row_number() over (order by user_id) <= amount % member_count then 1 else 0 end
  from unnest(p_member_ids) as members(user_id);
  return new_expense;
end;
$$;

-- Only invoker wrappers are exposed by the Data API. Elevated code stays in the
-- non-exposed schema and checks auth.uid() against the necessary scope.
create function public.create_group(p_name text)
returns uuid language sql security invoker set search_path = '' as $$
  select splitflow_private.create_group(p_name);
$$;
create function public.create_invite(p_group_id uuid)
returns text language sql security invoker set search_path = '' as $$
  select splitflow_private.create_invite(p_group_id);
$$;
create function public.revoke_invite(p_group_id uuid, p_invite_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select splitflow_private.revoke_invite(p_group_id, p_invite_id);
$$;
create function public.join_group(p_code text)
returns uuid language sql security invoker set search_path = '' as $$
  select splitflow_private.join_group(p_code);
$$;
create function public.create_expense(
  p_group_id uuid, p_payer_id uuid, p_amount_minor numeric, p_category text,
  p_spent_on date, p_member_ids uuid[], p_description text default null
) returns uuid language sql security invoker set search_path = '' as $$
  select splitflow_private.create_expense(
    p_group_id, p_payer_id, p_amount_minor, p_category, p_spent_on, p_member_ids, p_description
  );
$$;

revoke all on all functions in schema splitflow_private from public, anon, authenticated;
grant execute on function
  splitflow_private.my_group_ids(), splitflow_private.my_owned_group_ids(),
  splitflow_private.my_visible_profile_ids(), splitflow_private.create_group(text),
  splitflow_private.create_invite(uuid), splitflow_private.revoke_invite(uuid, uuid),
  splitflow_private.join_group(text),
  splitflow_private.create_expense(uuid, uuid, numeric, text, date, uuid[], text)
to authenticated;

revoke all on function
  public.create_group(text), public.create_invite(uuid), public.revoke_invite(uuid, uuid),
  public.join_group(text), public.create_expense(uuid, uuid, numeric, text, date, uuid[], text)
from public, anon, authenticated;
grant execute on function
  public.create_group(text), public.create_invite(uuid), public.revoke_invite(uuid, uuid),
  public.join_group(text), public.create_expense(uuid, uuid, numeric, text, date, uuid[], text)
to authenticated;
