revoke update on public.run_enrollments from authenticated;
grant update (progress_pct, passed, completed_at) on public.run_enrollments to authenticated;