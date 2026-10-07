alter type public.run_status add value if not exists 'suspended';
alter type public.run_status add value if not exists 'cancelled';
create extension if not exists pg_cron;