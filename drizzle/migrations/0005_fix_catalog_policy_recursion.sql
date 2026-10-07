create or replace function public.program_faculty(_program uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select faculty_id from public.programs where id = _program
$$;
create or replace function public.path_faculty(_path uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select faculty_id from public.learning_paths where id = _path
$$;
create or replace function public.program_has_viewable_course(_uid uuid, _program uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.program_courses pc where pc.program_id = _program and public.can_view_course(_uid, pc.course_id))
$$;

drop policy "programs read" on public.programs;
create policy "programs read" on public.programs for select to authenticated
  using ((is_published and public.session_ok(auth.uid())) or public.is_faculty_admin(auth.uid(), faculty_id)
    or public.program_has_viewable_course(auth.uid(), id));

drop policy "program_courses fadmin write" on public.program_courses;
create policy "program_courses fadmin insert" on public.program_courses for insert to authenticated
  with check (public.is_faculty_admin(auth.uid(), public.program_faculty(program_id)));
create policy "program_courses fadmin update" on public.program_courses for update to authenticated
  using (public.is_faculty_admin(auth.uid(), public.program_faculty(program_id)))
  with check (public.is_faculty_admin(auth.uid(), public.program_faculty(program_id)));
create policy "program_courses fadmin delete" on public.program_courses for delete to authenticated
  using (public.is_faculty_admin(auth.uid(), public.program_faculty(program_id)));

drop policy "path_items fadmin write" on public.learning_path_items;
create policy "path_items fadmin insert" on public.learning_path_items for insert to authenticated
  with check (public.is_faculty_admin(auth.uid(), public.path_faculty(path_id)));
create policy "path_items fadmin update" on public.learning_path_items for update to authenticated
  using (public.is_faculty_admin(auth.uid(), public.path_faculty(path_id)))
  with check (public.is_faculty_admin(auth.uid(), public.path_faculty(path_id)));
create policy "path_items fadmin delete" on public.learning_path_items for delete to authenticated
  using (public.is_faculty_admin(auth.uid(), public.path_faculty(path_id)));