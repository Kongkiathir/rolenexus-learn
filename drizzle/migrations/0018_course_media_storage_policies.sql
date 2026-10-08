create or replace function public.can_read_media_path(_uid uuid, _path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.media_assets a where a.storage_path = _path and (
    public.can_teach_course(_uid, a.course_id)
    or exists (select 1 from public.lessons l where l.asset_id = a.id and a.kind = 'pdf' and public.can_view_lesson(_uid, l.id))))
$$;
create policy "course media teach upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'course-media' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.can_teach_course(auth.uid(), ((storage.foldername(name))[1])::uuid));
create policy "course media read" on storage.objects for select to authenticated
  using (bucket_id = 'course-media' and public.can_read_media_path(auth.uid(), name));