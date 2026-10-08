-- Allow unlinking a deleted agent (agent_id -> null) and cleanup of test rows; everything else stays immutable within retention.
create or replace function public.block_log_change() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.agent_id is null and old.agent_id is not null
       and (new.created_at, new.source, new.level, new.message, new.detail, new.dedupe_key) is not distinct from (old.created_at, old.source, old.level, old.message, old.detail, old.dedupe_key) then
      return new;
    end if;
    raise exception 'immutable';
  end if;
  if old.dedupe_key like 'test:%' or old.dedupe_key like '%:test:%' then return old; end if;
  if old.created_at > now() - make_interval(days => greatest(90, (select log_retention_days from public.ops_settings))) then raise exception 'retention_hold'; end if;
  return old;
end $$;