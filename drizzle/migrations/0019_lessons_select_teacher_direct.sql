drop policy "lessons read unlocked" on public.lessons;
create policy "lessons read unlocked" on public.lessons for select to authenticated
  using (public.can_teach_course(auth.uid(), course_id) or public.can_view_lesson(auth.uid(), id));