-- Only the digest of the server transport key is provisioned in this schema.
create table splitflow_private.ai_runtime_key (
  slot boolean primary key default true check (slot),
  key_hash bytea not null check (octet_length(key_hash) = 32)
);

create table splitflow_private.ai_daily_usage (
  day date primary key,
  used integer not null check (used >= 0)
);

create table splitflow_private.ai_user_daily_usage (
  day date not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  used integer not null check (used >= 0),
  primary key (day, user_id)
);
create index ai_user_usage_user_idx on splitflow_private.ai_user_daily_usage (user_id);

create table splitflow_private.ai_group_cache (
  group_id uuid primary key references public.groups (id) on delete cascade,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  result jsonb not null check (jsonb_typeof(result) = 'object' and octet_length(result::text) <= 1500),
  created_at timestamptz not null default now()
);

create table splitflow_private.ai_leases (
  group_id uuid primary key references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);
create index ai_leases_user_idx on splitflow_private.ai_leases (user_id);

alter table splitflow_private.ai_runtime_key enable row level security;
alter table splitflow_private.ai_daily_usage enable row level security;
alter table splitflow_private.ai_user_daily_usage enable row level security;
alter table splitflow_private.ai_group_cache enable row level security;
alter table splitflow_private.ai_leases enable row level security;
revoke all on splitflow_private.ai_runtime_key, splitflow_private.ai_daily_usage,
  splitflow_private.ai_user_daily_usage, splitflow_private.ai_group_cache, splitflow_private.ai_leases
from public, anon, authenticated;

-- Only the server transport can access this store on behalf of a real group member.
create function splitflow_private.ai_actor(p_group_id uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  supplied text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-splitflow-ai-key';
begin
  if supplied is null or supplied !~ '^[0-9a-f]{64}$' or caller is null
      or not exists (
        select 1 from splitflow_private.ai_runtime_key
        where slot and key_hash = sha256(convert_to(supplied, 'UTF8'))
      )
      or not exists (
        select 1 from public.group_members where group_id = p_group_id and user_id = caller
      ) then
    raise exception using errcode = '42501', message = 'AI runtime access denied';
  end if;
  return caller;
end;
$$;

create function splitflow_private.ai_read(p_group_id uuid, p_fingerprint text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform splitflow_private.ai_actor(p_group_id);
  return (
    select jsonb_build_object('result', result, 'createdAt', created_at)
    from splitflow_private.ai_group_cache where group_id = p_group_id and fingerprint = p_fingerprint
      and created_at >= now() - interval '6 hours'
  );
end;
$$;

create function splitflow_private.ai_reserve(
  p_group_id uuid, p_fingerprint text, p_app_limit integer, p_user_limit integer, p_parallel integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := splitflow_private.ai_actor(p_group_id);
  utc_day date;
  cached jsonb;
  lease_id uuid;
begin
  if p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$'
      or p_app_limit is null or p_app_limit not between 1 and 1000
      or p_user_limit is null or p_user_limit not between 1 and 100
      or p_parallel is null or p_parallel not between 1 and 8 then
    raise exception using errcode = '22023', message = 'Invalid AI reservation';
  end if;

  -- Serialize reservations across processes. The transaction ends before calling the external API.
  perform pg_advisory_xact_lock(2543671240975205);
  utc_day := timezone('UTC', clock_timestamp())::date;
  cached := splitflow_private.ai_read(p_group_id, p_fingerprint);
  if cached is not null then
    return jsonb_build_object('status', 'cached', 'entry', cached);
  end if;
  delete from splitflow_private.ai_leases where expires_at <= clock_timestamp();
  if exists (select 1 from splitflow_private.ai_leases where group_id = p_group_id)
     or (select count(*) from splitflow_private.ai_leases) >= p_parallel then
    return jsonb_build_object('status', 'busy');
  end if;
  if coalesce((select used from splitflow_private.ai_daily_usage where day = utc_day), 0) >= p_app_limit
     or coalesce((select used from splitflow_private.ai_user_daily_usage where day = utc_day and user_id = caller), 0) >= p_user_limit then
    return jsonb_build_object('status', 'quota');
  end if;

  delete from splitflow_private.ai_daily_usage where day < utc_day - 1;
  delete from splitflow_private.ai_user_daily_usage where day < utc_day - 1;
  insert into splitflow_private.ai_daily_usage (day, used) values (utc_day, 1)
  on conflict (day) do update set used = splitflow_private.ai_daily_usage.used + 1;
  insert into splitflow_private.ai_user_daily_usage (day, user_id, used) values (utc_day, caller, 1)
  on conflict (day, user_id) do update set used = splitflow_private.ai_user_daily_usage.used + 1;
  insert into splitflow_private.ai_leases (group_id, user_id, fingerprint, expires_at)
  values (p_group_id, caller, p_fingerprint, clock_timestamp() + interval '90 seconds')
  returning token into lease_id;
  return jsonb_build_object('status', 'reserved', 'leaseId', lease_id);
end;
$$;

create function splitflow_private.ai_finish(p_group_id uuid, p_lease_id uuid, p_result jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := splitflow_private.ai_actor(p_group_id);
  completed_fingerprint text;
begin
  delete from splitflow_private.ai_leases
  where group_id = p_group_id and token = p_lease_id and user_id = caller and expires_at > clock_timestamp()
  returning fingerprint into completed_fingerprint;
  if not found then return false; end if;
  if p_result is not null then
    insert into splitflow_private.ai_group_cache (group_id, fingerprint, result, created_at)
    values (p_group_id, completed_fingerprint, p_result, clock_timestamp())
    on conflict (group_id) do update set
      fingerprint = excluded.fingerprint, result = excluded.result, created_at = excluded.created_at;
  end if;
  return true;
end;
$$;

create function public.ai_read(p_group_id uuid, p_fingerprint text)
returns jsonb language sql security invoker set search_path = '' as $$
  select splitflow_private.ai_read(p_group_id, p_fingerprint);
$$;
create function public.ai_reserve(p_group_id uuid, p_fingerprint text, p_app_limit integer, p_user_limit integer, p_parallel integer)
returns jsonb language sql security invoker set search_path = '' as $$
  select splitflow_private.ai_reserve(p_group_id, p_fingerprint, p_app_limit, p_user_limit, p_parallel);
$$;
create function public.ai_finish(p_group_id uuid, p_lease_id uuid, p_result jsonb)
returns boolean language sql security invoker set search_path = '' as $$
  select splitflow_private.ai_finish(p_group_id, p_lease_id, p_result);
$$;

revoke all on function splitflow_private.ai_actor(uuid), splitflow_private.ai_read(uuid, text),
  splitflow_private.ai_reserve(uuid, text, integer, integer, integer), splitflow_private.ai_finish(uuid, uuid, jsonb),
  public.ai_read(uuid, text), public.ai_reserve(uuid, text, integer, integer, integer), public.ai_finish(uuid, uuid, jsonb)
from public, anon, authenticated;
grant execute on function splitflow_private.ai_read(uuid, text),
  splitflow_private.ai_reserve(uuid, text, integer, integer, integer), splitflow_private.ai_finish(uuid, uuid, jsonb),
  public.ai_read(uuid, text), public.ai_reserve(uuid, text, integer, integer, integer), public.ai_finish(uuid, uuid, jsonb)
to authenticated;
