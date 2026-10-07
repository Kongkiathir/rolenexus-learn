drop policy "requests read" on public.course_requests;
create policy "requests read" on public.course_requests for select to authenticated
  using ((requester_id = auth.uid() and public.session_ok(auth.uid())) or public.can_read_request(auth.uid(), id));