-- Official grades are append-only, except rows of DEMO runs (test/seed data may be cleaned up).
create or replace function public.block_official_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.course_runs r where r.id = old.run_id and r.is_demo) then return old; end if;
    raise exception 'official_grades_immutable';
  end if;
  if (to_jsonb(new) - 'is_current') <> (to_jsonb(old) - 'is_current') or (new.is_current and not old.is_current) then
    raise exception 'official_grades_immutable';
  end if;
  return new;
end $$;
