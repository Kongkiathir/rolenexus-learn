-- Test rows (dedupe_key 'test:%', written only by service-role test code) may be cleaned up; all other logs keep the retention hold.
create or replace function public.block_log_change() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then raise exception 'immutable'; end if;
  if old.dedupe_key like 'test:%' then return old; end if;
  if old.created_at > now() - make_interval(days => greatest(90, (select log_retention_days from public.ops_settings))) then raise exception 'retention_hold'; end if;
  return old;
end $$;