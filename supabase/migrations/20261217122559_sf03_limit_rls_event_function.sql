-- Local/other projects may not have the optional Supabase auto-RLS event trigger.
-- Leave the function body, trigger, and owner untouched.
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_event_trigger
    where evtname = 'ensure_rls'
      and evtfoid = to_regprocedure('public.rls_auto_enable()')
  ) then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
