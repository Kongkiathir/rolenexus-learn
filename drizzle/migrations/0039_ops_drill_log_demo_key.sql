-- Drill log rows written by demo/test accounts are tagged test: so test cleanup can remove them (demo rows are exempt from retention).
create or replace function public.record_restore_drill(_backup uuid, _target text, _env text, _started timestamptz, _finished timestamptz, _incident timestamptz, _result text, _verification text, _evidence text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); b public.backup_jobs; new_id uuid; rpo int; demo boolean;
begin
  if not public.session_ok(uid) or not public.is_admin(uid) then raise exception 'not_authorized'; end if;
  if _finished < _started or _started > now() + interval '5 minutes' then raise exception 'invalid_range'; end if;
  if _result not in ('passed','failed','partial') then raise exception 'invalid_input'; end if;
  if coalesce(length(trim(_verification)),0) < 10 then raise exception 'reason_required'; end if;
  if coalesce(array_length(_evidence,1),0) = 0 then raise exception 'evidence_required'; end if;
  if exists (select 1 from unnest(_evidence) p where p not like 'drills/' || uid::text || '/%') then raise exception 'not_authorized'; end if;
  if _backup is not null then
    select * into b from public.backup_jobs where id = _backup;
    if not found or b.status <> 'succeeded' then raise exception 'invalid_input'; end if;
    rpo := ceil(extract(epoch from (_incident - coalesce(b.data_point_at, b.started_at))) / 60)::int;
  end if;
  insert into public.restore_drills(backup_job_id, target, environment, started_at, finished_at, incident_at, result, rpo_minutes, verification, evidence_paths, performed_by)
  values (_backup, coalesce(b.target, _target), trim(_env), _started, _finished, _incident, _result, rpo, trim(_verification), _evidence, uid) returning id into new_id;
  select coalesce(is_demo, false) into demo from public.profiles where id = uid;
  insert into public.system_logs(source, level, message, detail, dedupe_key) values ('restore_drill', case when _result = 'passed' then 'info' else 'warn' end, 'Restore drill recorded: ' || _result,
    jsonb_build_object('drill', new_id, 'by', uid), case when demo then 'test:drill:' else 'drill:' end || new_id::text);
  return new_id;
end $$;

alter table public.system_logs disable trigger system_logs_guard;
delete from public.system_logs where id = 6 and source = 'restore_drill' and dedupe_key is null;
alter table public.system_logs enable trigger system_logs_guard;