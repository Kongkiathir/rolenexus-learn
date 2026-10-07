revoke update on public.profiles from authenticated, anon;
grant update (full_name, locale) on public.profiles to authenticated;

create or replace function public.protect_profile_fields()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') and (
       new.status is distinct from old.status
    or new.status_reason is distinct from old.status_reason
    or new.email is distinct from old.email
    or new.is_demo is distinct from old.is_demo
    or new.id is distinct from old.id) then
    raise exception 'protected profile fields cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger protect_profile_fields before update on public.profiles
  for each row execute function public.protect_profile_fields();