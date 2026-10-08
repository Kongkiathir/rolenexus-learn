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
  -- orders paid through checkout are refunded only through refund requests (refund policy), never automatically on withdrawal
  if e.amount_paid > 0 and r.starts_on > (now() at time zone 'Asia/Bangkok')::date
     and not (_status = 'withdrawn' and exists (select 1 from public.order_items i where i.enrollment_id = e.id)) then
    insert into public.refund_jobs(run_id, enrollment_id, user_id, amount) values (r.id, e.id, e.user_id, e.amount_paid)
    on conflict (enrollment_id) do nothing;
  end if;
  perform public.promote_waitlist(r.id);
end $$;
revoke execute on function public.leave_enrollment(uuid, public.enrollment_status, text) from public, anon, authenticated;