create type public.enrollment_status as enum ('pending','confirmed','waitlisted','ineligible','withdrawn','cancelled');
create type public.credit_policy as enum ('carry_progress','reset','review');
create sequence public.waitlist_seq;

alter table public.run_enrollments
  add column status public.enrollment_status not null default 'confirmed',
  add column status_reason text,
  add column waitlist_seq bigint,
  add column override_by uuid,
  add column override_reason text,
  add column over_quota boolean not null default false,
  add column updated_at timestamptz not null default now();
create index on public.run_enrollments(run_id, status, waitlist_seq);

alter table public.course_runs
  add column waitlist_enabled boolean not null default true,
  add column waitlist_limit int check (waitlist_limit is null or waitlist_limit > 0),
  add column reservation_minutes int not null default 15 check (reservation_minutes between 5 and 1440);

create table public.seat_reservations (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.course_runs(id) on delete cascade,
  enrollment_id uuid not null references public.run_enrollments(id) on delete cascade,
  user_id uuid not null,
  amount_due numeric not null check (amount_due > 0),
  status text not null default 'active' check (status in ('active','paid','expired','released')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index seat_reservations_one_active on public.seat_reservations(enrollment_id) where status = 'active';
grant select on public.seat_reservations to authenticated;
grant all on public.seat_reservations to service_role;
alter table public.seat_reservations enable row level security;
create policy "reservations own or staff" on public.seat_reservations for select to authenticated
  using ((user_id = auth.uid() and public.session_ok(auth.uid())) or public.can_teach_course(auth.uid(), public.run_course(run_id)));
create trigger audit_seat_reservations after insert or update on public.seat_reservations for each row execute function public.audit_row();

create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  gateway_ref text not null unique,
  reservation_id uuid references public.seat_reservations(id) on delete set null,
  amount numeric not null,
  outcome text,
  detail text,
  received_at timestamptz not null default now()
);
grant select on public.payment_events to authenticated;
grant all on public.payment_events to service_role;
alter table public.payment_events enable row level security;
create policy "payment events admin" on public.payment_events for select to authenticated using (public.is_admin(auth.uid()));

create table public.enrollment_transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  from_enrollment_id uuid not null references public.run_enrollments(id) on delete restrict,
  to_enrollment_id uuid not null references public.run_enrollments(id) on delete restrict,
  from_run_id uuid not null references public.course_runs(id) on delete restrict,
  to_run_id uuid not null references public.course_runs(id) on delete restrict,
  credit_policy public.credit_policy not null,
  progress_before int not null,
  progress_after int not null,
  reason text not null,
  actor_id uuid not null,
  created_at timestamptz not null default now()
);
grant select on public.enrollment_transfers to authenticated;
grant all on public.enrollment_transfers to service_role;
alter table public.enrollment_transfers enable row level security;
create policy "transfers own or staff" on public.enrollment_transfers for select to authenticated
  using ((user_id = auth.uid() and public.session_ok(auth.uid()))
    or public.is_faculty_admin(auth.uid(), public.course_faculty(public.run_course(from_run_id)))
    or public.is_faculty_admin(auth.uid(), public.course_faculty(public.run_course(to_run_id))));
create trigger audit_transfers after insert on public.enrollment_transfers for each row execute function public.audit_row();

insert into public.app_settings(key, value) values ('late_payment_policy', '{"mode":"honor_if_seat_and_no_waitlist"}') on conflict (key) do nothing;

alter table public.notification_jobs drop constraint notification_jobs_kind_check;
alter table public.notification_jobs add constraint notification_jobs_kind_check
  check (kind in ('close_3d','close_1d','quota_80','run_suspended','run_cancelled','run_reopened','waitlist_promoted'));

-- ===== seat accounting =====
create or replace function public.seats_taken(_run uuid)
returns int language sql stable security definer set search_path = public as $$
  select (select count(*) from public.run_enrollments where run_id = _run and status = 'confirmed')::int
       + (select count(*) from public.seat_reservations s join public.run_enrollments e on e.id = s.enrollment_id
          where s.run_id = _run and s.status = 'active' and s.expires_at > now() and e.status = 'pending')::int
$$;

create or replace function public.sync_learner_role(_user uuid, _course uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.run_enrollments e join public.course_runs r on r.id = e.run_id
             where e.user_id = _user and r.course_id = _course and e.status = 'confirmed') then
    insert into public.user_roles(user_id, role, course_id) values (_user, 'learner', _course) on conflict do nothing;
  else
    delete from public.user_roles where user_id = _user and role = 'learner' and course_id = _course;
  end if;
end $$;

create or replace function public.expire_reservations(_run uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  with x as (
    update public.seat_reservations set status = 'expired', updated_at = now()
    where run_id = _run and status = 'active' and expires_at <= now() returning enrollment_id)
  update public.run_enrollments e set status = 'cancelled', status_reason = 'reservation_expired', updated_at = now()
  from x where e.id = x.enrollment_id and e.status = 'pending';
end $$;

-- caller must hold the run row lock
create or replace function public.grant_seat(_enrollment uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.run_enrollments; r public.course_runs; v_price numeric;
begin
  select * into e from public.run_enrollments where id = _enrollment;
  select * into r from public.course_runs where id = e.run_id;
  v_price := public.run_effective_price(r.id);
  if r.access = 'paid' and v_price > 0 then
    update public.run_enrollments set status = 'pending', status_reason = 'awaiting_payment', waitlist_seq = null, updated_at = now() where id = e.id;
    update public.seat_reservations set status = 'released', updated_at = now() where enrollment_id = e.id and status = 'active';
    insert into public.seat_reservations(run_id, enrollment_id, user_id, amount_due, expires_at)
    values (r.id, e.id, e.user_id, v_price, now() + make_interval(mins => r.reservation_minutes));
  else
    update public.run_enrollments set status = 'confirmed', status_reason = null, waitlist_seq = null, updated_at = now() where id = e.id;
    perform public.sync_learner_role(e.user_id, r.course_id);
  end if;
end $$;

-- caller must hold the run row lock; promotes strictly by waitlist_seq
create or replace function public.promote_waitlist(_run uuid)
returns int language plpgsql security definer set search_path = public as $$
declare r public.course_runs; e public.run_enrollments; n int := 0;
begin
  select * into r from public.course_runs where id = _run;
  if r.status <> 'open' then return 0; end if;
  loop
    exit when r.capacity is not null and public.seats_taken(_run) >= r.capacity;
    select * into e from public.run_enrollments where run_id = _run and status = 'waitlisted' order by waitlist_seq limit 1;
    exit when e.id is null;
    perform public.grant_seat(e.id);
    perform public.enqueue_run_notification(_run, array[e.user_id], 'waitlist_promoted', e.id::text || ':' || extract(epoch from now())::bigint::text, interval '1 hour');
    n := n + 1;
    e := null;
  end loop;
  if n > 0 then perform public.deliver_notification_jobs(); end if;
  return n;
end $$;

create or replace function public.enrollment_state(_enrollment uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'enrollment_id', e.id, 'run_id', e.run_id, 'status', e.status, 'reason', e.status_reason,
    'waitlist_position', case when e.status = 'waitlisted' then
       (select count(*) from public.run_enrollments w where w.run_id = e.run_id and w.status = 'waitlisted' and w.waitlist_seq <= e.waitlist_seq) end,
    'reserved_until', (select s.expires_at from public.seat_reservations s where s.enrollment_id = e.id and s.status = 'active'),
    'amount_due', (select s.amount_due from public.seat_reservations s where s.enrollment_id = e.id and s.status = 'active'))
  from public.run_enrollments e where e.id = _enrollment
$$;

create or replace function public.my_enrollments()
returns setof jsonb language sql stable security definer set search_path = public as $$
  select public.enrollment_state(e.id) from public.run_enrollments e where e.user_id = auth.uid() and public.session_ok(auth.uid())
$$;

-- ===== the single, transactional enrollment entry point =====
drop function public.enroll_in_run(uuid);
create function public.enroll_in_run(_run uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  r public.course_runs;
  e public.run_enrollments;
  v_fac uuid;
  v_reason text;
  v_id uuid;
begin
  if not public.session_ok(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_observer_only(v_uid) then raise exception 'observer_cannot_enroll' using errcode = '42501'; end if;
  select * into r from public.course_runs where id = _run for update;  -- serialises all seat decisions for this run
  if r.id is null then raise exception 'run_not_found' using errcode = 'P0002'; end if;
  if r.status <> 'open' then raise exception 'run_not_open' using errcode = '22023'; end if;
  if r.enroll_opens_at is not null and now() < r.enroll_opens_at then raise exception 'enrollment_not_open_yet' using errcode = '22023'; end if;
  if r.enroll_closes_at is not null and now() >= r.enroll_closes_at then raise exception 'enrollment_closed' using errcode = '22023'; end if;

  perform public.expire_reservations(_run);
  perform public.promote_waitlist(_run);   -- freed seats go to the queue before newcomers

  select * into e from public.run_enrollments where run_id = _run and user_id = v_uid for update;
  if e.id is not null and e.status in ('pending','confirmed','waitlisted') then
    return public.enrollment_state(e.id) || jsonb_build_object('duplicate', true);
  end if;

  if exists (select 1 from public.course_prerequisites p where p.course_id = r.course_id
             and not exists (select 1 from public.run_enrollments x join public.course_runs xr on xr.id = x.run_id
                             where x.user_id = v_uid and x.passed and xr.course_id = p.prereq_course_id)) then
    v_reason := 'prerequisite_not_met';
  elsif r.access = 'restricted' then
    select faculty_id into v_fac from public.profiles where id = v_uid;
    if v_fac is distinct from r.restricted_faculty_id then v_reason := 'restricted_group'; end if;
  end if;

  insert into public.run_enrollments(run_id, user_id, status, status_reason)
  values (_run, v_uid, 'ineligible', v_reason)
  on conflict (run_id, user_id) do update set status = 'ineligible', status_reason = v_reason, waitlist_seq = null,
    override_by = null, override_reason = null, over_quota = false, updated_at = now()
  returning id into v_id;
  if v_reason is not null then return public.enrollment_state(v_id); end if;

  if r.capacity is null or public.seats_taken(_run) < r.capacity then
    perform public.grant_seat(v_id);
  elsif not r.waitlist_enabled then
    raise exception 'run_full' using errcode = '22023';
  elsif r.waitlist_limit is not null and (select count(*) from public.run_enrollments where run_id = _run and status = 'waitlisted') >= r.waitlist_limit then
    raise exception 'waitlist_full' using errcode = '22023';
  else
    update public.run_enrollments set status = 'waitlisted', status_reason = 'run_full', waitlist_seq = nextval('public.waitlist_seq'), updated_at = now() where id = v_id;
  end if;
  return public.enrollment_state(v_id);
end $$;
revoke execute on function public.enroll_in_run(uuid) from public, anon;
grant execute on function public.enroll_in_run(uuid) to authenticated;

-- ===== leaving =====
create or replace function public.leave_enrollment(_e uuid, _status public.enrollment_status, _reason text)
returns void language plpgsql security definer set search_path = public as $$
declare e public.run_enrollments; r public.course_runs;
begin
  select * into e from public.run_enrollments where id = _e for update;
  select * into r from public.course_runs where id = e.run_id;
  if e.status not in ('pending','confirmed','waitlisted') then raise exception 'invalid_transition' using errcode = '22023'; end if;
  update public.run_enrollments set status = _status, status_reason = _reason, waitlist_seq = null, updated_at = now() where id = e.id;
  update public.seat_reservations set status = 'released', updated_at = now() where enrollment_id = e.id and status = 'active';
  if e.status = 'confirmed' then perform public.sync_learner_role(e.user_id, r.course_id); end if;
  if e.amount_paid > 0 and r.starts_on > (now() at time zone 'Asia/Bangkok')::date then
    insert into public.refund_jobs(run_id, enrollment_id, user_id, amount) values (r.id, e.id, e.user_id, e.amount_paid)
    on conflict (enrollment_id) do nothing;
  end if;
  perform public.promote_waitlist(r.id);
end $$;

create or replace function public.withdraw_enrollment(_run uuid, _reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); e public.run_enrollments;
begin
  if not public.session_ok(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.course_runs where id = _run for update;
  select * into e from public.run_enrollments where run_id = _run and user_id = v_uid;
  if e.id is null then raise exception 'not_enrolled' using errcode = 'P0002'; end if;
  perform public.leave_enrollment(e.id, 'withdrawn', coalesce(nullif(left(btrim(coalesce(_reason,'')), 500), ''), 'withdrawn_by_learner'));
  return public.enrollment_state(e.id);
end $$;

create or replace function public.staff_cancel_enrollment(_enrollment uuid, _reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_run uuid;
begin
  select run_id into v_run from public.run_enrollments where id = _enrollment;
  if v_run is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.is_faculty_admin(auth.uid(), public.course_faculty(public.run_course(v_run))) then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(_reason,''))) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
  perform 1 from public.course_runs where id = v_run for update;
  perform public.leave_enrollment(_enrollment, 'cancelled', left(btrim(_reason), 500));
  return public.enrollment_state(_enrollment);
end $$;

-- ===== special approval / over quota (authorised staff, reason required) =====
create or replace function public.staff_override_enroll(_run uuid, _email text, _reason text, _over_quota boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); r public.course_runs; v_user uuid; e public.run_enrollments; v_id uuid;
begin
  select * into r from public.course_runs where id = _run for update;
  if r.id is null then raise exception 'run_not_found' using errcode = 'P0002'; end if;
  if not public.is_faculty_admin(v_uid, public.course_faculty(r.course_id)) then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(_reason,''))) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
  if r.status not in ('open','draft') then raise exception 'run_not_open' using errcode = '22023'; end if;
  select id into v_user from public.profiles where lower(email) = lower(btrim(_email)) and status = 'active';
  if v_user is null then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  perform public.expire_reservations(_run);
  select * into e from public.run_enrollments where run_id = _run and user_id = v_user for update;
  if e.id is not null and e.status in ('pending','confirmed') then raise exception 'already_enrolled' using errcode = '22023'; end if;
  if not _over_quota and r.capacity is not null and public.seats_taken(_run) >= r.capacity then raise exception 'run_full' using errcode = '22023'; end if;
  insert into public.run_enrollments(run_id, user_id, status) values (_run, v_user, 'ineligible')
  on conflict (run_id, user_id) do update set updated_at = now() returning id into v_id;
  update public.run_enrollments set override_by = v_uid, override_reason = left(btrim(_reason), 500),
    over_quota = coalesce(_over_quota, false) and r.capacity is not null and public.seats_taken(_run) >= r.capacity
  where id = v_id;
  perform public.grant_seat(v_id);
  return public.enrollment_state(v_id);
end $$;

-- ===== transfer between runs =====
create or replace function public.transfer_enrollment(_enrollment uuid, _to_run uuid, _policy public.credit_policy, _reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); e public.run_enrollments; src public.course_runs; dst public.course_runs; t public.run_enrollments; v_new uuid; v_prog int;
begin
  select * into e from public.run_enrollments where id = _enrollment;
  if e.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if e.run_id = _to_run then raise exception 'same_run' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(_reason,''))) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
  -- lock both runs in a fixed order to avoid deadlocks
  perform 1 from public.course_runs where id in (e.run_id, _to_run) order by id for update;
  select * into src from public.course_runs where id = e.run_id;
  select * into dst from public.course_runs where id = _to_run;
  if dst.id is null then raise exception 'run_not_found' using errcode = 'P0002'; end if;
  if not public.is_faculty_admin(v_uid, public.course_faculty(src.course_id)) or not public.is_faculty_admin(v_uid, public.course_faculty(dst.course_id)) then
    raise exception 'forbidden' using errcode = '42501'; end if;
  select * into e from public.run_enrollments where id = _enrollment for update;
  if e.status <> 'confirmed' then raise exception 'only_confirmed_can_transfer' using errcode = '22023'; end if;
  if dst.status <> 'open' then raise exception 'run_not_open' using errcode = '22023'; end if;
  perform public.expire_reservations(_to_run);
  if dst.capacity is not null and public.seats_taken(_to_run) >= dst.capacity then raise exception 'target_full' using errcode = '22023'; end if;
  select * into t from public.run_enrollments where run_id = _to_run and user_id = e.user_id for update;
  if t.id is not null and t.status in ('pending','confirmed') then raise exception 'already_enrolled' using errcode = '22023'; end if;
  v_prog := case when _policy = 'carry_progress' then e.progress_pct else 0 end;
  insert into public.run_enrollments(run_id, user_id, status, status_reason, progress_pct, amount_paid)
  values (_to_run, e.user_id, 'confirmed', 'transferred_in', v_prog, e.amount_paid)
  on conflict (run_id, user_id) do update set status = 'confirmed', status_reason = 'transferred_in', progress_pct = v_prog,
    passed = false, completed_at = null, amount_paid = e.amount_paid, waitlist_seq = null, updated_at = now()
  returning id into v_new;
  update public.run_enrollments set status = 'cancelled', status_reason = 'transferred_out', amount_paid = 0, updated_at = now() where id = e.id;
  insert into public.enrollment_transfers(user_id, from_enrollment_id, to_enrollment_id, from_run_id, to_run_id, credit_policy, progress_before, progress_after, reason, actor_id)
  values (e.user_id, e.id, v_new, src.id, dst.id, _policy, e.progress_pct, v_prog, left(btrim(_reason), 500), v_uid);
  perform public.sync_learner_role(e.user_id, dst.course_id);
  perform public.sync_learner_role(e.user_id, src.course_id);
  perform public.promote_waitlist(src.id);
  return public.enrollment_state(v_new);
end $$;

-- ===== payment results (service role only, idempotent) =====
create or replace function public.payment_confirm(_reservation uuid, _gateway_ref text, _amount numeric)
returns text language plpgsql security definer set search_path = public as $$
declare s public.seat_reservations; r public.course_runs; e public.run_enrollments; v_run uuid; v_mode text; v_outcome text; v_ev uuid;
begin
  insert into public.payment_events(gateway_ref, reservation_id, amount) values (_gateway_ref, _reservation, _amount)
  on conflict (gateway_ref) do nothing returning id into v_ev;
  if v_ev is null then
    return coalesce((select outcome from public.payment_events where gateway_ref = _gateway_ref), 'duplicate');
  end if;
  select run_id into v_run from public.seat_reservations where id = _reservation;
  if v_run is null then
    update public.payment_events set outcome = 'unknown_reservation' where id = v_ev; return 'unknown_reservation';
  end if;
  select * into r from public.course_runs where id = v_run for update;
  select * into s from public.seat_reservations where id = _reservation for update;
  select * into e from public.run_enrollments where id = s.enrollment_id for update;

  if s.status = 'paid' then
    v_outcome := 'already_paid';
  elsif _amount < s.amount_due then
    v_outcome := 'amount_mismatch_refund';
    update public.run_enrollments set amount_paid = amount_paid + _amount where id = e.id;
    insert into public.refund_jobs(run_id, enrollment_id, user_id, amount) values (r.id, e.id, e.user_id, _amount) on conflict (enrollment_id) do nothing;
  elsif s.status = 'active' and s.expires_at > now() and e.status = 'pending' then
    update public.seat_reservations set status = 'paid', updated_at = now() where id = s.id;
    update public.run_enrollments set status = 'confirmed', status_reason = null, amount_paid = _amount, updated_at = now() where id = e.id;
    perform public.sync_learner_role(e.user_id, r.course_id);
    v_outcome := 'confirmed';
  else
    -- late payment: reservation expired/released before the money arrived
    update public.seat_reservations set status = 'expired', updated_at = now() where id = s.id and status = 'active';
    select value->>'mode' into v_mode from public.app_settings where key = 'late_payment_policy';
    update public.run_enrollments set amount_paid = _amount where id = e.id;
    if coalesce(v_mode, 'honor_if_seat_and_no_waitlist') = 'honor_if_seat_and_no_waitlist'
       and e.status not in ('withdrawn')
       and r.status = 'open'
       and (r.capacity is null or public.seats_taken(r.id) < r.capacity)
       and not exists (select 1 from public.run_enrollments w where w.run_id = r.id and w.status = 'waitlisted') then
      update public.seat_reservations set status = 'paid', updated_at = now() where id = s.id;
      update public.run_enrollments set status = 'confirmed', status_reason = 'late_payment_honored', updated_at = now() where id = e.id;
      perform public.sync_learner_role(e.user_id, r.course_id);
      v_outcome := 'late_confirmed';
    else
      update public.run_enrollments set status = 'cancelled', status_reason = 'payment_after_expiry', waitlist_seq = null, updated_at = now()
      where id = e.id and status <> 'withdrawn';
      insert into public.refund_jobs(run_id, enrollment_id, user_id, amount) values (r.id, e.id, e.user_id, _amount) on conflict (enrollment_id) do nothing;
      v_outcome := 'late_refund';
    end if;
  end if;
  update public.payment_events set outcome = v_outcome where id = v_ev;
  insert into public.audit_logs(actor_id, action, table_name, record_id, new_data)
  values (null, 'PAYMENT_' || upper(v_outcome), 'seat_reservations', s.id::text, jsonb_build_object('ref', _gateway_ref, 'amount', _amount));
  return v_outcome;
end $$;

-- ===== roster for staff =====
create or replace function public.run_roster(_run uuid)
returns table(enrollment_id uuid, user_id uuid, email text, full_name text, status public.enrollment_status, reason text,
              waitlist_position bigint, progress_pct int, over_quota boolean, override_reason text, reserved_until timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_teach_course(auth.uid(), public.run_course(_run)) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select e.id, e.user_id, p.email, p.full_name, e.status, e.status_reason,
         case when e.status = 'waitlisted' then row_number() over (partition by (e.status = 'waitlisted') order by e.waitlist_seq) end,
         e.progress_pct, e.over_quota, e.override_reason,
         (select s.expires_at from public.seat_reservations s where s.enrollment_id = e.id and s.status = 'active'),
         e.created_at
  from public.run_enrollments e left join public.profiles p on p.id = e.user_id
  where e.run_id = _run
  order by array_position(array['confirmed','pending','waitlisted','ineligible','withdrawn','cancelled']::text[], e.status::text), e.waitlist_seq nulls last, e.created_at;
end $$;

revoke execute on function public.payment_confirm(uuid, text, numeric) from public, anon, authenticated;
revoke execute on function public.grant_seat(uuid) from public, anon, authenticated;
revoke execute on function public.promote_waitlist(uuid) from public, anon, authenticated;
revoke execute on function public.leave_enrollment(uuid, public.enrollment_status, text) from public, anon, authenticated;
revoke execute on function public.expire_reservations(uuid) from public, anon, authenticated;
revoke execute on function public.sync_learner_role(uuid, uuid) from public, anon, authenticated;

-- ===== quota, stats, notification text, hourly tick =====
create or replace function public.check_run_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_cap int; v_course uuid; v_fac uuid;
begin
  if new.status not in ('confirmed','pending') then return new; end if;
  select capacity, course_id into v_cap, v_course from public.course_runs where id = new.run_id;
  if v_cap is null then return new; end if;
  if public.seats_taken(new.run_id) * 10 >= v_cap * 8 then
    v_fac := public.course_faculty(v_course);
    perform public.enqueue_run_notification(new.run_id,
      array(select user_id from public.user_roles where (role = 'faculty_admin' and faculty_id = v_fac)
            or (role = 'instructor' and (course_id = v_course or faculty_id = v_fac))),
      'quota_80', 'once', interval '1 hour');
    perform public.deliver_notification_jobs();
  end if;
  return new;
end $$;
drop trigger check_run_quota on public.run_enrollments;
create trigger check_run_quota after insert or update of status on public.run_enrollments for each row execute function public.check_run_quota();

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
    'enrolled', (select count(*) from public.run_enrollments where run_id = _run and status = 'confirmed'),
    'seats_taken', public.seats_taken(_run),
    'pending', (select count(*) from public.run_enrollments where run_id = _run and status = 'pending'),
    'waitlisted', (select count(*) from public.run_enrollments where run_id = _run and status = 'waitlisted'),
    'interested', (select count(*) from public.run_interests where run_id = _run),
    'capacity', r.capacity, 'min_enrollment', r.min_enrollment,
    'trend', coalesce((select jsonb_agg(jsonb_build_object('day', t2.bd, 'count', t2.cnt, 'cumulative', t2.cum) order by t2.bd) from (
        select t.bd, t.cnt, (sum(t.cnt) over (order by t.bd))::int as cum from (
          select (e.created_at at time zone 'Asia/Bangkok')::date as bd, count(*)::int as cnt
          from public.run_enrollments e where e.run_id = _run and e.status = 'confirmed' group by 1) t) t2), '[]'::jsonb),
    'notifications', (select jsonb_object_agg(s.status, s.c) from (select nj.status, count(*) as c from public.notification_jobs nj where nj.run_id = _run group by nj.status) s)
  ) into v;
  return v;
end $$;

create or replace function public.run_notification_tick()
returns int language plpgsql security definer set search_path = public as $$
declare r record;
begin
  -- release expired reservations and hand seats to the waitlist in order
  for r in select distinct run_id from public.seat_reservations where status = 'active' and expires_at <= now()
  loop
    perform 1 from public.course_runs where id = r.run_id for update;
    perform public.expire_reservations(r.run_id);
    perform public.promote_waitlist(r.run_id);
  end loop;
  for r in select id, enroll_closes_at from public.course_runs
           where status = 'open' and enroll_closes_at > now() and enroll_closes_at <= now() + interval '3 days'
  loop
    perform public.enqueue_run_notification(r.id,
      array(select i.user_id from public.run_interests i where i.run_id = r.id
            and not exists (select 1 from public.run_enrollments e where e.run_id = r.id and e.user_id = i.user_id and e.status in ('confirmed','pending','waitlisted'))),
      case when r.enroll_closes_at <= now() + interval '1 day' then 'close_1d' else 'close_3d' end,
      extract(epoch from r.enroll_closes_at)::bigint::text, interval '1 hour');
  end loop;
  return public.deliver_notification_jobs();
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
        when 'waitlist_promoted' then 'คุณได้ที่นั่งใน ' || v_code || ' จาก Waiting List แล้ว'
        else v_code || ' เปิดรับสมัครอีกครั้ง' end;
      v_en := case j.kind
        when 'close_3d' then 'Enrollment for ' || v_code || ' closes in 3 days (' || v_close || ' ICT)'
        when 'close_1d' then 'Enrollment for ' || v_code || ' closes tomorrow (' || v_close || ' ICT)'
        when 'quota_80' then v_code || ' has passed 80% of capacity'
        when 'run_suspended' then v_code || ' is suspended: ' || v_reason || ' · expected reopen ' || v_reopen
        when 'run_cancelled' then v_code || ' was cancelled: ' || v_reason
        when 'waitlist_promoted' then 'You got a seat in ' || v_code || ' from the waiting list'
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