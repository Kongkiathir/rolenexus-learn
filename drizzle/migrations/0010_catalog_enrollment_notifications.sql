alter table public.course_runs
  add column category text not null default '',
  add column level text not null default 'all' check (level in ('all','beginner','intermediate','advanced')),
  add column enroll_opens_at timestamptz,
  add column enroll_closes_at timestamptz,
  add column min_enrollment int check (min_enrollment is null or min_enrollment > 0),
  add column early_bird_price numeric,
  add column early_bird_until timestamptz,
  add column preview_video_url text check (preview_video_url is null or preview_video_url ~ '^https://(www\.)?(youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com)/'),
  add column status_reason text,
  add column expected_reopen_on date,
  add column status_changed_at timestamptz;
alter table public.course_runs
  add constraint run_enroll_window check (enroll_opens_at is null or enroll_closes_at is null or enroll_closes_at > enroll_opens_at),
  add constraint run_early_bird check (
    (early_bird_price is null and early_bird_until is null)
    or (access = 'paid' and early_bird_price > 0 and early_bird_price < price and early_bird_until is not null)),
  add constraint run_min_le_cap check (min_enrollment is null or capacity is null or min_enrollment <= capacity);

alter table public.run_enrollments add column amount_paid numeric not null default 0 check (amount_paid >= 0);
alter table public.notifications add column run_id uuid references public.course_runs(id) on delete cascade;

create table public.course_prerequisites (
  course_id uuid not null references public.courses(id) on delete cascade,
  prereq_course_id uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (course_id, prereq_course_id),
  check (course_id <> prereq_course_id)
);
grant select, insert, delete on public.course_prerequisites to authenticated;
grant all on public.course_prerequisites to service_role;
alter table public.course_prerequisites enable row level security;
create policy "prereq read" on public.course_prerequisites for select to authenticated using (public.session_ok(auth.uid()));
create policy "prereq fadmin insert" on public.course_prerequisites for insert to authenticated
  with check (public.is_faculty_admin(auth.uid(), public.course_faculty(course_id)));
create policy "prereq fadmin delete" on public.course_prerequisites for delete to authenticated
  using (public.is_faculty_admin(auth.uid(), public.course_faculty(course_id)));
create trigger audit_prereq after insert or delete on public.course_prerequisites for each row execute function public.audit_link();

create or replace function public.is_observer_only(_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _uid and role = 'observer')
     and not exists (select 1 from public.user_roles where user_id = _uid and role in ('learner','instructor','faculty_admin','admin'))
$$;
create or replace function public.run_course(_run uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select course_id from public.course_runs where id = _run
$$;

create table public.run_interests (
  run_id uuid not null references public.course_runs(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (run_id, user_id)
);
grant select, insert, delete on public.run_interests to authenticated;
grant all on public.run_interests to service_role;
alter table public.run_interests enable row level security;
create policy "interest read own" on public.run_interests for select to authenticated
  using (user_id = auth.uid() and public.session_ok(auth.uid()));
create policy "interest add own" on public.run_interests for insert to authenticated
  with check (user_id = auth.uid() and public.session_ok(auth.uid()) and not public.is_observer_only(auth.uid())
    and exists (select 1 from public.course_runs r where r.id = run_id and r.status = 'open'));
create policy "interest remove own" on public.run_interests for delete to authenticated
  using (user_id = auth.uid() and public.session_ok(auth.uid()));

create table public.notification_jobs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.course_runs(id) on delete cascade,
  user_id uuid not null,
  kind text not null check (kind in ('close_3d','close_1d','quota_80','run_suspended','run_cancelled','run_reopened')),
  channel text not null check (channel in ('in_app','email')),
  dedupe_key text not null unique,
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  due_at timestamptz not null default now(),
  deliver_by timestamptz,
  sent_at timestamptz,
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now()
);
create index on public.notification_jobs(status, due_at);
grant select on public.notification_jobs to authenticated;
grant all on public.notification_jobs to service_role;
alter table public.notification_jobs enable row level security;
create policy "jobs read own or staff" on public.notification_jobs for select to authenticated
  using ((user_id = auth.uid() and public.session_ok(auth.uid()))
    or (run_id is not null and public.is_faculty_admin(auth.uid(), public.course_faculty(public.run_course(run_id)))));

create or replace function public.enqueue_run_notification(_run uuid, _users uuid[], _kind text, _key_suffix text, _deliver_within interval)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notification_jobs(run_id, user_id, kind, channel, dedupe_key, deliver_by, status, last_error)
  select _run, u, _kind, ch, _kind || ':' || _run || ':' || u || ':' || ch || ':' || _key_suffix,
         now() + _deliver_within,
         case when ch = 'email' then 'skipped' else 'pending' end,
         case when ch = 'email' then 'Email adapter not connected (DEMO)' end
  from unnest(_users) u cross join unnest(array['in_app','email']) ch
  where u is not null
  on conflict (dedupe_key) do nothing;
end $$;

create or replace function public.deliver_notification_jobs()
returns int language plpgsql security definer set search_path = public as $$
declare j record; v_code text; v_close text; v_th text; v_en text; v_reason text; v_reopen text; n int := 0;
begin
  for j in select nj.* from public.notification_jobs nj
           where nj.status = 'pending' and nj.channel = 'in_app' and nj.due_at <= now()
           order by nj.due_at limit 500 for update skip locked
  loop
    begin
      select c.code || ' (' || r.term || ')',
             to_char(r.enroll_closes_at at time zone 'Asia/Bangkok', 'DD/MM/YYYY HH24:MI'),
             coalesce(r.status_reason, ''), coalesce(to_char(r.expected_reopen_on, 'DD/MM/YYYY'), '-')
        into v_code, v_close, v_reason, v_reopen
        from public.course_runs r join public.courses c on c.id = r.course_id where r.id = j.run_id;
      v_th := case j.kind
        when 'close_3d' then 'อีก 3 วันจะปิดรับสมัคร ' || v_code || ' (ปิด ' || v_close || ' น.)'
        when 'close_1d' then 'พรุ่งนี้ปิดรับสมัคร ' || v_code || ' (ปิด ' || v_close || ' น.)'
        when 'quota_80' then 'ผู้สมัคร ' || v_code || ' เกิน 80% ของโควตาแล้ว'
        when 'run_suspended' then v_code || ' ถูกพักการสอน: ' || v_reason || ' · คาดว่าจะเปิดใหม่ ' || v_reopen
        when 'run_cancelled' then v_code || ' ถูกยกเลิก: ' || v_reason
        else v_code || ' เปิดรับสมัครอีกครั้ง' end;
      v_en := case j.kind
        when 'close_3d' then 'Enrollment for ' || v_code || ' closes in 3 days (' || v_close || ' ICT)'
        when 'close_1d' then 'Enrollment for ' || v_code || ' closes tomorrow (' || v_close || ' ICT)'
        when 'quota_80' then v_code || ' has passed 80% of capacity'
        when 'run_suspended' then v_code || ' is suspended: ' || v_reason || ' · expected reopen ' || v_reopen
        when 'run_cancelled' then v_code || ' was cancelled: ' || v_reason
        else v_code || ' is open again' end;
      insert into public.notifications(user_id, run_id, message_th, message_en) values (j.user_id, j.run_id, v_th, v_en);
      update public.notification_jobs set status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = null where id = j.id;
      n := n + 1;
    exception when others then
      update public.notification_jobs set attempts = attempts + 1, last_error = left(sqlerrm, 500),
        status = case when attempts + 1 >= 5 then 'failed' else 'pending' end where id = j.id;
    end;
  end loop;
  return n;
end $$;

create or replace function public.run_notification_tick()
returns int language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id, enroll_closes_at from public.course_runs
           where status = 'open' and enroll_closes_at > now() and enroll_closes_at <= now() + interval '3 days'
  loop
    perform public.enqueue_run_notification(r.id,
      array(select i.user_id from public.run_interests i where i.run_id = r.id
            and not exists (select 1 from public.run_enrollments e where e.run_id = r.id and e.user_id = i.user_id)),
      case when r.enroll_closes_at <= now() + interval '1 day' then 'close_1d' else 'close_3d' end,
      extract(epoch from r.enroll_closes_at)::bigint::text, interval '1 hour');
  end loop;
  return public.deliver_notification_jobs();
end $$;

create or replace function public.check_run_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_cap int; v_cnt int; v_course uuid; v_fac uuid;
begin
  select capacity, course_id into v_cap, v_course from public.course_runs where id = new.run_id;
  if v_cap is null then return new; end if;
  select count(*) into v_cnt from public.run_enrollments where run_id = new.run_id;
  if v_cnt * 10 >= v_cap * 8 then
    v_fac := public.course_faculty(v_course);
    perform public.enqueue_run_notification(new.run_id,
      array(select user_id from public.user_roles where (role = 'faculty_admin' and faculty_id = v_fac)
            or (role = 'instructor' and (course_id = v_course or faculty_id = v_fac))),
      'quota_80', 'once', interval '1 hour');
    perform public.deliver_notification_jobs();
  end if;
  return new;
end $$;
create trigger check_run_quota after insert on public.run_enrollments for each row execute function public.check_run_quota();

create table public.refund_jobs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.course_runs(id) on delete restrict,
  enrollment_id uuid not null unique references public.run_enrollments(id) on delete restrict,
  user_id uuid not null,
  amount numeric not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','submitted','succeeded','failed')),
  gateway_ref text,
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.refund_jobs to authenticated;
grant all on public.refund_jobs to service_role;
alter table public.refund_jobs enable row level security;
create policy "refund read own or staff" on public.refund_jobs for select to authenticated
  using ((user_id = auth.uid() and public.session_ok(auth.uid()))
    or public.is_faculty_admin(auth.uid(), public.course_faculty(public.run_course(run_id))));
create trigger audit_refund_jobs after insert or update on public.refund_jobs for each row execute function public.audit_row();

create or replace function public.refund_record_attempt(_job uuid, _status text, _ref text, _error text, _actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare j public.refund_jobs;
begin
  if _status not in ('submitted','succeeded','failed') then raise exception 'invalid_status' using errcode = '22023'; end if;
  select * into j from public.refund_jobs where id = _job for update;
  if j.id is null then raise exception 'job_not_found' using errcode = 'P0002'; end if;
  if j.status = 'succeeded' then raise exception 'already_refunded' using errcode = '22023'; end if;
  update public.refund_jobs set status = _status, gateway_ref = coalesce(nullif(_ref,''), gateway_ref),
    last_error = nullif(_error,''), attempts = attempts + 1, updated_at = now() where id = _job;
  insert into public.audit_logs(actor_id, action, table_name, record_id, new_data)
  values (_actor, 'REFUND_' || upper(_status), 'refund_jobs', _job::text, jsonb_build_object('ref', _ref, 'error', _error));
end $$;
revoke execute on function public.refund_record_attempt(uuid, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.deliver_notification_jobs() from public, anon, authenticated;
revoke execute on function public.run_notification_tick() from public, anon, authenticated;
revoke execute on function public.enqueue_run_notification(uuid, uuid[], text, text, interval) from public, anon, authenticated;

create or replace function public.guard_run_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if old.status = 'cancelled' then raise exception 'run_cancelled_final' using errcode = '22023'; end if;
    if new.status in ('suspended','cancelled') then
      if char_length(btrim(coalesce(new.status_reason,''))) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
      if new.status = 'suspended' and new.expected_reopen_on is not null and new.expected_reopen_on < (now() at time zone 'Asia/Bangkok')::date then
        raise exception 'reopen_date_in_past' using errcode = '22023'; end if;
    end if;
    new.status_changed_at := now();
  end if;
  if tg_op = 'INSERT' and new.status in ('suspended','cancelled') then raise exception 'invalid_initial_status' using errcode = '22023'; end if;
  return new;
end $$;
create trigger guard_run_status before insert or update on public.course_runs for each row execute function public.guard_run_status();

create or replace function public.after_run_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_users uuid[]; v_kind text;
begin
  if new.status is not distinct from old.status then return new; end if;
  v_kind := case when new.status = 'suspended' then 'run_suspended' when new.status = 'cancelled' then 'run_cancelled'
                 when new.status = 'open' and old.status = 'suspended' then 'run_reopened' end;
  if v_kind is null then return new; end if;
  v_users := array(select user_id from public.run_enrollments where run_id = new.id
                   union select user_id from public.run_interests where run_id = new.id);
  perform public.enqueue_run_notification(new.id, v_users, v_kind, extract(epoch from new.status_changed_at)::bigint::text, interval '1 hour');
  perform public.deliver_notification_jobs();
  if new.status = 'cancelled' then
    insert into public.refund_jobs(run_id, enrollment_id, user_id, amount)
    select new.id, e.id, e.user_id, e.amount_paid from public.run_enrollments e where e.run_id = new.id and e.amount_paid > 0
    on conflict (enrollment_id) do nothing;
  end if;
  return new;
end $$;
create trigger after_run_status after update on public.course_runs for each row execute function public.after_run_status();

create or replace function public.run_stats(_run uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.course_runs; v jsonb;
begin
  select * into r from public.course_runs where id = _run;
  if r.id is null then raise exception 'run_not_found' using errcode = 'P0002'; end if;
  if not (public.can_teach_course(auth.uid(), r.course_id) or (public.session_ok(auth.uid()) and public.has_course_role(auth.uid(), r.course_id, 'observer'))) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'enrolled', (select count(*) from public.run_enrollments where run_id = _run),
    'interested', (select count(*) from public.run_interests where run_id = _run),
    'capacity', r.capacity, 'min_enrollment', r.min_enrollment,
    'trend', coalesce((select jsonb_agg(jsonb_build_object('day', t2.bd, 'count', t2.cnt, 'cumulative', t2.cum) order by t2.bd) from (
        select t.bd, t.cnt, (sum(t.cnt) over (order by t.bd))::int as cum from (
          select (e.created_at at time zone 'Asia/Bangkok')::date as bd, count(*)::int as cnt
          from public.run_enrollments e where e.run_id = _run group by 1) t) t2), '[]'::jsonb),
    'notifications', (select jsonb_object_agg(s.status, s.c) from (select nj.status, count(*) as c from public.notification_jobs nj where nj.run_id = _run group by nj.status) s)
  ) into v;
  return v;
end $$;

create or replace function public.run_effective_price(_run uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select case when early_bird_price is not null and now() < early_bird_until then early_bird_price else price end
  from public.course_runs where id = _run
$$;

create or replace function public.enroll_in_run(_run uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  r public.course_runs;
  v_fac uuid;
  v_id uuid;
  v_count int;
begin
  if not public.session_ok(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_observer_only(v_uid) then raise exception 'observer_cannot_enroll' using errcode = '42501'; end if;
  select * into r from public.course_runs where id = _run for update;
  if r.id is null then raise exception 'run_not_found' using errcode = 'P0002'; end if;
  if r.status <> 'open' then raise exception 'run_not_open' using errcode = '22023'; end if;
  if r.enroll_opens_at is not null and now() < r.enroll_opens_at then raise exception 'enrollment_not_open_yet' using errcode = '22023'; end if;
  if r.enroll_closes_at is not null and now() >= r.enroll_closes_at then raise exception 'enrollment_closed' using errcode = '22023'; end if;
  if exists (select 1 from public.course_prerequisites p where p.course_id = r.course_id
             and not exists (select 1 from public.run_enrollments e join public.course_runs x on x.id = e.run_id
                             where e.user_id = v_uid and e.passed and x.course_id = p.prereq_course_id)) then
    raise exception 'prerequisite_not_met' using errcode = '22023';
  end if;
  if r.access = 'paid' then raise exception 'payment_required' using errcode = '22023'; end if;
  if r.access = 'restricted' then
    select faculty_id into v_fac from public.profiles where id = v_uid;
    if v_fac is distinct from r.restricted_faculty_id then raise exception 'restricted_group' using errcode = '42501'; end if;
  end if;
  if r.capacity is not null then
    select count(*) into v_count from public.run_enrollments where run_id = r.id;
    if v_count >= r.capacity then raise exception 'run_full' using errcode = '22023'; end if;
  end if;
  insert into public.run_enrollments(run_id, user_id) values (r.id, v_uid)
    on conflict (run_id, user_id) do nothing returning id into v_id;
  insert into public.user_roles(user_id, role, course_id) values (v_uid, 'learner', r.course_id) on conflict do nothing;
  return v_id;
end $$;