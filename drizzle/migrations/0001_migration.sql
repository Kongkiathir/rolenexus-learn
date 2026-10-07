revoke update on public.integration_adapters from authenticated;
drop policy if exists "integrations admin update" on public.integration_adapters;

create or replace function public.admin_set_account_status(_target uuid, _status public.account_status, _reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_current public.account_status;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if _target = auth.uid() then
    raise exception 'cannot change own account status' using errcode = '22023';
  end if;
  if _reason is null or char_length(btrim(_reason)) < 5 or char_length(_reason) > 500 then
    raise exception 'reason must be 5-500 characters' using errcode = '22023';
  end if;
  select status into v_current from public.profiles where id = _target for update;
  if v_current is null then raise exception 'user not found' using errcode = 'P0002'; end if;
  if v_current = 'deleted' then raise exception 'account already deleted' using errcode = '22023'; end if;
  if _status = 'active' and v_current not in ('pending','suspended') then
    raise exception 'invalid transition' using errcode = '22023';
  end if;
  if _status = 'suspended' and v_current <> 'active' then
    raise exception 'invalid transition' using errcode = '22023';
  end if;
  if _status = 'pending' then raise exception 'invalid transition' using errcode = '22023'; end if;
  update public.profiles
     set status = _status,
         status_reason = btrim(_reason),
         full_name = case when _status = 'deleted' then '' else full_name end,
         email = case when _status = 'deleted' then null else email end
   where id = _target;
  if _status = 'deleted' then
    delete from public.user_roles where user_id = _target;
  end if;
end $$;
revoke execute on function public.admin_set_account_status(uuid, public.account_status, text) from public, anon;
grant execute on function public.admin_set_account_status(uuid, public.account_status, text) to authenticated;