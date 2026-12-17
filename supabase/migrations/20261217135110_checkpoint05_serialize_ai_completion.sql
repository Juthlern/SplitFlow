-- A reservation and a cache write must see each other under the same lock.
create or replace function splitflow_private.ai_finish(p_group_id uuid, p_lease_id uuid, p_result jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := splitflow_private.ai_actor(p_group_id);
  completed_fingerprint text;
begin
  perform pg_advisory_xact_lock(2543671240975205);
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
