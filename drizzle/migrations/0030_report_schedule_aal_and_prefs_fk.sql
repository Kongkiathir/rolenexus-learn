alter table public.notification_preferences drop constraint if exists notification_preferences_user_id_fkey;

alter table public.report_schedules add column if not exists created_aal text not null default 'aal1' check (created_aal in ('aal1','aal2'));

create or replace function public.save_report_schedule(_name text, _type text, _params jsonb, _cadence text, _hour int, _formats text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.session_ok(auth.uid()) then raise exception 'not_authorized'; end if;
  perform public.build_report(_type, _params);
  insert into public.report_schedules(name, report_type, params, cadence, hour_local, formats, next_run_at, created_aal)
  values (trim(_name), _type, _params, _cadence, _hour, _formats, public.next_report_time(_cadence, _hour, now()),
          case when coalesce(auth.jwt()->>'aal','aal1') = 'aal2' then 'aal2' else 'aal1' end) returning id into v;
  return v;
end $$;

-- Scheduled runs act as the owner with the assurance level actually proven when the schedule was saved
-- (never upgraded). Account status and roles are re-checked live on every run.
create or replace function public.run_due_reports() returns int
language plpgsql security definer set search_path = public as $$
declare s public.report_schedules; v uuid; n int := 0;
begin
  for s in select * from public.report_schedules where active and next_run_at <= now() order by next_run_at limit 50 for update skip locked loop
    perform set_config('request.jwt.claims', json_build_object('sub', s.owner_id, 'role', 'authenticated', 'aal', s.created_aal, 'scheduled_report', s.id)::text, true);
    insert into public.report_runs(schedule_id, owner_id, report_type, params, formats) values (s.id, s.owner_id, s.report_type, s.params, s.formats) returning id into v;
    perform public.execute_report_run(v);
    update public.report_schedules set next_run_at = public.next_report_time(s.cadence, s.hour_local, now()) where id = s.id;
    n := n + 1;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  return n;
end $$;
revoke all on function public.run_due_reports() from public, anon, authenticated;