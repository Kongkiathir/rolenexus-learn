revoke insert on public.course_requests from authenticated;
grant insert (faculty_id, draft, requester_id) on public.course_requests to authenticated;

create or replace function public.block_request_delete()
returns trigger language plpgsql set search_path = public as $$
declare v_until date; v_demo boolean;
begin
  if tg_table_name = 'course_requests' then v_until := old.retention_until; v_demo := old.is_demo;
  else select retention_until, is_demo into v_until, v_demo from public.course_requests where id = old.request_id; end if;
  if coalesce(v_demo, false) then return old; end if; -- DEMO/test records are not official history
  if v_until is not null and current_date < v_until then
    raise exception 'retention_policy: history kept until %', v_until using errcode = '42501';
  end if;
  return old;
end $$;