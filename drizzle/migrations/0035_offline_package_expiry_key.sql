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
  if l.kind in ('pdf','video') and a.id is null then raise exception 'offline_media_unavailable'; end if;
  acc := public.my_course_access(l.course_id);
  exp := least(now() + interval '7 days', coalesce(nullif(acc->>'expires_at','')::timestamptz, 'infinity'::timestamptz));
  return jsonb_build_object(
    'lesson_id', l.id, 'course_id', l.course_id, 'course_title', c.title_th, 'title', l.title_th, 'kind', l.kind, 'body', l.body,
    'media_path', a.storage_path, 'media_bucket', case when a.id is not null then 'course-media' end, 'media_mime', a.mime, 'media_size', a.size_bytes,
    'offline_until', exp, 'packaged_at', now());
end $$;