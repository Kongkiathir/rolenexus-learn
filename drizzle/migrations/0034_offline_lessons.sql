-- Module 13: offline lessons. Teachers opt lessons in; the device copy expires within the server's 7-day event window.
alter table public.lessons add column if not exists allow_offline boolean not null default false;

create or replace function public.offline_lesson_package(_lesson uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); l public.lessons; a public.media_assets; c public.courses; exp timestamptz; acc jsonb;
begin
  if not public.session_ok(uid) then raise exception 'not_authorized'; end if;
  select * into l from public.lessons where id = _lesson;
  if not found or not public.can_view_lesson(uid, _lesson) then raise exception 'not_authorized'; end if;
  if not l.allow_offline then raise exception 'offline_not_allowed'; end if;
  if l.kind not in ('text','pdf','video') then raise exception 'offline_not_supported'; end if;
  select * into c from public.courses where id = l.course_id;
  if l.asset_id is not null then select * into a from public.media_assets where id = l.asset_id; end if;
  if l.kind in ('pdf','video') and (a.id is null or (l.kind = 'video' and a.status <> 'ready' and a.mime not in ('video/mp4'))) then raise exception 'offline_media_unavailable'; end if;
  acc := public.my_course_access(l.course_id);
  exp := least(now() + interval '7 days', coalesce(nullif(acc->>'access_expires_at','')::timestamptz, 'infinity'::timestamptz));
  return jsonb_build_object(
    'lesson_id', l.id, 'course_id', l.course_id, 'course_title', c.title_th, 'title', l.title_th, 'kind', l.kind, 'body', l.body,
    'media_path', a.storage_path, 'media_bucket', case when a.id is not null then 'course-media' end, 'media_mime', a.mime, 'media_size', a.size_bytes,
    'offline_until', exp, 'packaged_at', now());
end $$;
revoke all on function public.offline_lesson_package(uuid) from public, anon;
grant execute on function public.offline_lesson_package(uuid) to authenticated;

-- which of a course's lessons may be saved (titles only; access still checked per package)
create or replace function public.offline_lessons(_course uuid) returns table(lesson_id uuid, title text, kind text, size_bytes bigint)
language sql stable security definer set search_path = public as $$
  select l.id, l.title_th, l.kind, a.size_bytes from public.lessons l left join public.media_assets a on a.id = l.asset_id
   where l.course_id = _course and l.allow_offline and l.kind in ('text','pdf','video') and public.can_view_lesson(auth.uid(), l.id)
   order by l.position
$$;
revoke all on function public.offline_lessons(uuid) from public, anon;
grant execute on function public.offline_lessons(uuid) to authenticated;