-- Preserve the existing profile trigger and permissions. Google users supply
-- names via provider metadata; email/password users keep their chosen name.
create or replace function splitflow_private.create_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(left(btrim(new.raw_user_meta_data ->> 'display_name'), 80), ''),
      case when new.raw_app_meta_data ->> 'provider' = 'google' then
        coalesce(
          nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 80), ''),
          nullif(left(btrim(new.raw_user_meta_data ->> 'name'), 80), '')
        )
      end,
      'Участник'
    )
  );
  return new;
end;
$$;
