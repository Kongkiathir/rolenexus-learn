create or replace function public.guard_ai_source() returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('request.jwt.claims', true), '') <> '' and current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role' then
    new.updated_at := now(); return new;
  end if;
  if tg_op = 'INSERT' then
    if new.kind = 'lesson' and (new.lesson_id is null or not exists (select 1 from public.lessons where id = new.lesson_id and course_id = new.course_id)) then raise exception 'invalid_lesson'; end if;
    if new.kind = 'pdf' and (new.asset_id is null or not exists (select 1 from public.media_assets where id = new.asset_id and course_id = new.course_id and kind = 'pdf')) then raise exception 'invalid_asset'; end if;
    if new.kind = 'text' and coalesce(btrim(new.body),'') = '' then raise exception 'body_required'; end if;
    new.chunk_count := 0; new.error := null; new.ingested_at := null;
    return new;
  end if;
  if new.course_id <> old.course_id or new.kind <> old.kind or new.lesson_id is distinct from old.lesson_id or new.asset_id is distinct from old.asset_id
     or new.chunk_count <> old.chunk_count or new.ingested_at is distinct from old.ingested_at or new.error is distinct from old.error then
    raise exception 'protected_fields';
  end if;
  if new.status <> old.status and new.status not in ('withdrawn','queued') then raise exception 'protected_fields'; end if;
  if new.status in ('withdrawn','queued') and new.status <> old.status then new.chunk_count := 0; new.error := null; end if;
  if new.status = 'queued' then new.approved_by := auth.uid(); new.approved_at := now(); end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.ai_source_withdrawn() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('withdrawn','queued') and old.status <> new.status then
    delete from public.ai_chunks where source_id = new.id;
  end if;
  return new;
end $$;