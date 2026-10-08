-- 0026 accidentally dropped the commerce kinds from the check, which made paid-order confirmation fail.
alter table public.notification_jobs drop constraint notification_jobs_kind_check;
alter table public.notification_jobs add constraint notification_jobs_kind_check check (kind in (
  'close_3d','close_1d','quota_80','run_suspended','run_cancelled','run_reopened','waitlist_promoted',
  'receipt_issued','refund_update','announcement','forum','grades','report'));