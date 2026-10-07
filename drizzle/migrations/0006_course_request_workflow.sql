create type public.request_status as enum ('draft','submitted','faculty_review','central_review','approved','returned','rejected');
create type public.provisioning_status as enum ('pending','running','succeeded','provisioning_failed');

alter table public.courses add column lifecycle text not null default 'active' check (lifecycle in ('provisioning','active'));

create table public.course_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null default auth.uid(),
  faculty_id uuid not null references public.faculties(id) on delete restrict,
  status public.request_status not null default 'draft',
  draft jsonb not null default '{}'::jsonb,
  current_revision int not null default 0,
  deadline_at timestamptz,
  course_id uuid references public.courses(id) on delete set null,
  retention_until date not null default (current_date + interval '5 years'),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.course_request_revisions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.course_requests(id) on delete restrict,
  revision int not null,
  data jsonb not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (request_id, revision)
);
create table public.course_request_events (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.course_requests(id) on delete restrict,
  action text not null,
  from_status public.request_status,
  to_status public.request_status,
  revision int,
  actor_id uuid,
  comment text,
  created_at timestamptz not null default now()
);
create table public.provisioning_jobs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.course_requests(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete restrict,
  target text not null default 'openedx',
  status public.provisioning_status not null default 'pending',
  attempts int not null default 0,
  last_error text,
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  request_id uuid references public.course_requests(id) on delete restrict,
  message_th text not null,
  message_en text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications(user_id, read_at);
create index on public.course_request_events(request_id);

grant select on public.course_requests, public.course_request_revisions, public.course_request_events,
  public.provisioning_jobs, public.notifications to authenticated;
grant insert (faculty_id, draft, requester_id, is_demo) on public.course_requests to authenticated;
grant update (draft, faculty_id) on public.course_requests to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.course_requests, public.course_request_revisions, public.course_request_events,
  public.provisioning_jobs, public.notifications to service_role;

alter table public.course_requests enable row level security;
alter table public.course_request_revisions enable row level security;
alter table public.course_request_events enable row level security;
alter table public.provisioning_jobs enable row level security;
alter table public.notifications enable row level security;

-- ===== helpers =====
create or replace function public.can_request_for(_uid uuid, _faculty uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and (
    public.is_faculty_admin(_uid, _faculty)
    or exists (select 1 from public.user_roles r left join public.courses c on c.id = r.course_id
               where r.user_id = _uid and r.role = 'instructor' and (r.faculty_id = _faculty or c.faculty_id = _faculty))
  )
$$;

create or replace function public.can_read_request(_uid uuid, _request uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and exists (
    select 1 from public.course_requests q where q.id = _request and (
      q.requester_id = _uid
      or public.is_faculty_admin(_uid, q.faculty_id)
      or exists (select 1 from public.user_roles r where r.user_id = _uid and r.role = 'observer' and r.faculty_id = q.faculty_id)
    ))
$$;

create policy "requests read" on public.course_requests for select to authenticated
  using (public.can_read_request(auth.uid(), id));
create policy "requests create draft" on public.course_requests for insert to authenticated
  with check (requester_id = auth.uid() and status = 'draft' and current_revision = 0
              and public.can_request_for(auth.uid(), faculty_id));
create policy "requests edit own draft" on public.course_requests for update to authenticated
  using (requester_id = auth.uid() and status in ('draft','returned') and public.session_ok(auth.uid()))
  with check (requester_id = auth.uid() and status in ('draft','returned') and public.can_request_for(auth.uid(), faculty_id));

create policy "revisions read" on public.course_request_revisions for select to authenticated
  using (public.can_read_request(auth.uid(), request_id));
create policy "events read" on public.course_request_events for select to authenticated
  using (public.can_read_request(auth.uid(), request_id));
create policy "jobs read" on public.provisioning_jobs for select to authenticated
  using (public.can_read_request(auth.uid(), request_id));
create policy "notifications own" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "notifications mark read" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ===== retention: history cannot be deleted before retention_until =====
create or replace function public.block_request_delete()
returns trigger language plpgsql set search_path = public as $$
declare v_until date;
begin
  if tg_table_name = 'course_requests' then v_until := old.retention_until;
  else select retention_until into v_until from public.course_requests where id = old.request_id; end if;
  if v_until is not null and current_date < v_until then
    raise exception 'retention_policy: history kept until %', v_until using errcode = '42501';
  end if;
  return old;
end $$;
create trigger retention_requests before delete on public.course_requests for each row execute function public.block_request_delete();
create trigger retention_revisions before delete on public.course_request_revisions for each row execute function public.block_request_delete();
create trigger retention_events before delete on public.course_request_events for each row execute function public.block_request_delete();
create or replace function public.block_history_update()
returns trigger language plpgsql set search_path = public as $$
begin raise exception 'history_is_immutable' using errcode = '42501'; end $$;
create trigger immutable_revisions before update on public.course_request_revisions for each row execute function public.block_history_update();
create trigger immutable_events before update on public.course_request_events for each row execute function public.block_history_update();

-- retention_until from settings
create or replace function public.set_request_retention()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_years int;
begin
  select coalesce((value->>'retention_years')::int, 5) into v_years from public.app_settings where key = 'request_workflow';
  new.retention_until := current_date + make_interval(years => greatest(coalesce(v_years,5), 5));
  new.requester_id := coalesce(auth.uid(), new.requester_id);
  return new;
end $$;
create trigger set_request_retention before insert on public.course_requests for each row execute function public.set_request_retention();

-- runs cannot open before the course really exists
create or replace function public.block_open_unprovisioned()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'open' and exists (select 1 from public.courses where id = new.course_id and lifecycle <> 'active') then
    raise exception 'course_not_provisioned' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger block_open_unprovisioned before insert or update on public.course_runs for each row execute function public.block_open_unprovisioned();

create or replace function public.catalog_courses()
returns table(id uuid, faculty_id uuid, code text, title_th text, title_en text, description text, credits numeric, is_demo boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.faculty_id, c.code, c.title_th, c.title_en, c.description, c.credits, c.is_demo
  from public.courses c
  where public.session_ok(auth.uid()) and c.lifecycle = 'active' and (
    exists (select 1 from public.course_runs r where r.course_id = c.id and r.status = 'open')
    or exists (select 1 from public.program_courses pc join public.programs p on p.id = pc.program_id where pc.course_id = c.id and p.is_published)
    or exists (select 1 from public.learning_path_items i join public.learning_paths lp on lp.id = i.path_id where i.course_id = c.id and lp.is_published)
  )
$$;

-- ===== validation of submitted data =====
create or replace function public.validate_request_data(_id uuid, d jsonb)
returns void language plpgsql stable set search_path = public as $$
begin
  if coalesce(d->>'code','') !~ '^[A-Z0-9-]{2,20}$' then raise exception 'invalid_request_data: code' using errcode = '22023'; end if;
  if char_length(coalesce(d->>'title_th','')) not between 2 and 200 then raise exception 'invalid_request_data: title_th' using errcode = '22023'; end if;
  if char_length(coalesce(d->>'title_en','')) not between 2 and 200 then raise exception 'invalid_request_data: title_en' using errcode = '22023'; end if;
  if coalesce(d->>'course_type','') not in ('credit','non_credit','micro_module') then raise exception 'invalid_request_data: course_type' using errcode = '22023'; end if;
  if char_length(coalesce(d->>'target_group','')) not between 2 and 500 then raise exception 'invalid_request_data: target_group' using errcode = '22023'; end if;
  if coalesce(d->>'hours','') !~ '^[0-9]+$' or (d->>'hours')::int not between 1 and 500 then raise exception 'invalid_request_data: hours' using errcode = '22023'; end if;
  if jsonb_typeof(d->'lessons') <> 'array' or jsonb_array_length(d->'lessons') not between 1 and 200 then raise exception 'invalid_request_data: lessons' using errcode = '22023'; end if;
  if coalesce(d->>'term','') !~ '^[1-3S]/[0-9]{4}$' then raise exception 'invalid_request_data: term' using errcode = '22023'; end if;
  if coalesce(d->>'start_date','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(d->>'end_date','') !~ '^\d{4}-\d{2}-\d{2}$'
     or (d->>'end_date')::date < (d->>'start_date')::date then raise exception 'invalid_request_data: dates' using errcode = '22023'; end if;
  if coalesce(d->>'capacity','') !~ '^[0-9]+$' or (d->>'capacity')::int not between 1 and 10000 then raise exception 'invalid_request_data: capacity' using errcode = '22023'; end if;
  if coalesce(d->>'syllabus_path','') not like _id::text || '/%' or lower(d->>'syllabus_path') not like '%.pdf' then
    raise exception 'invalid_request_data: syllabus_path' using errcode = '22023'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'syllabi' and o.name = d->>'syllabus_path') then
    raise exception 'invalid_request_data: syllabus_missing' using errcode = '22023'; end if;
  if exists (select 1 from public.courses c where c.code = d->>'code') then
    raise exception 'invalid_request_data: code_taken' using errcode = '22023'; end if;
end $$;

create or replace function public.notify_users(_users uuid[], _request uuid, _th text, _en text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications(user_id, request_id, message_th, message_en)
  select distinct u, _request, _th, _en from unnest(_users) u where u is not null and u <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
$$;
revoke execute on function public.notify_users(uuid[], uuid, text, text) from public, anon, authenticated;

-- ===== the only way to change request status =====
create or replace function public.request_transition(_id uuid, _action text, _comment text default null)
returns public.request_status language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  r public.course_requests;
  v_to public.request_status;
  v_rev int;
  v_days int;
  d jsonb;
  v_course uuid;
  v_fadmins uuid[];
  v_admins uuid[];
  v_code text;
begin
  if not public.session_ok(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.course_requests where id = _id for update;
  if r.id is null then raise exception 'request_not_found' using errcode = 'P0002'; end if;
  _comment := nullif(btrim(coalesce(_comment, '')), '');
  if _comment is not null and char_length(_comment) > 2000 then raise exception 'comment_too_long' using errcode = '22023'; end if;

  if _action = 'submit' then
    if r.requester_id <> v_uid then raise exception 'forbidden' using errcode = '42501'; end if;
    if r.status not in ('draft','returned') then raise exception 'invalid_transition' using errcode = '22023'; end if;
    if not public.can_request_for(v_uid, r.faculty_id) then raise exception 'forbidden' using errcode = '42501'; end if;
    perform public.validate_request_data(r.id, r.draft);
    v_rev := r.current_revision + 1;
    insert into public.course_request_revisions(request_id, revision, data, created_by) values (r.id, v_rev, r.draft, v_uid);
    v_to := 'submitted';
  elsif _action in ('start_review','faculty_approve') then
    if not public.is_faculty_admin(v_uid, r.faculty_id) or v_uid = r.requester_id then raise exception 'forbidden' using errcode = '42501'; end if;
    if _action = 'start_review' and r.status <> 'submitted' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    if _action = 'faculty_approve' and r.status <> 'faculty_review' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    v_to := case when _action = 'start_review' then 'faculty_review' else 'central_review' end;
  elsif _action = 'central_approve' then
    if not public.is_admin(v_uid) or v_uid = r.requester_id then raise exception 'forbidden' using errcode = '42501'; end if;
    if r.status <> 'central_review' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    v_to := 'approved';
  elsif _action in ('return','reject') then
    if _comment is null or char_length(_comment) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
    if v_uid = r.requester_id then raise exception 'forbidden' using errcode = '42501'; end if;
    if r.status in ('submitted','faculty_review') then
      if not public.is_faculty_admin(v_uid, r.faculty_id) then raise exception 'forbidden' using errcode = '42501'; end if;
    elsif r.status = 'central_review' then
      if not public.is_admin(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
    else
      raise exception 'invalid_transition' using errcode = '22023';
    end if;
    v_to := case when _action = 'return' then 'returned' else 'rejected' end;
  else
    raise exception 'invalid_action' using errcode = '22023';
  end if;

  select coalesce((value->>'stage_days')::int, 7) into v_days from public.app_settings where key = 'request_workflow';
  update public.course_requests set
    status = v_to,
    current_revision = coalesce(v_rev, current_revision),
    deadline_at = case when v_to in ('approved','rejected') then null else now() + make_interval(days => coalesce(v_days, 7)) end,
    updated_at = now()
  where id = r.id;

  insert into public.course_request_events(request_id, action, from_status, to_status, revision, actor_id, comment)
  values (r.id, _action, r.status, v_to, coalesce(v_rev, r.current_revision), v_uid, _comment);

  v_code := coalesce(r.draft->>'code', '');
  select array_agg(user_id) into v_fadmins from public.user_roles where role = 'faculty_admin' and faculty_id = r.faculty_id;
  select array_agg(user_id) into v_admins from public.user_roles where role = 'admin';
  if v_to = 'submitted' then
    perform public.notify_users(v_fadmins, r.id, 'มีคำขอเปิดรายวิชา ' || v_code || ' รอตรวจสอบระดับคณะ', 'Course request ' || v_code || ' awaits faculty review');
  elsif v_to = 'central_review' then
    perform public.notify_users(v_admins, r.id, 'คำขอ ' || v_code || ' รออนุมัติจากส่วนกลาง', 'Request ' || v_code || ' awaits central approval');
  end if;
  perform public.notify_users(array[r.requester_id], r.id,
    'คำขอ ' || v_code || ' เปลี่ยนสถานะเป็น ' || v_to::text, 'Request ' || v_code || ' is now ' || v_to::text);

  if v_to = 'approved' then
    select data into d from public.course_request_revisions where request_id = r.id and revision = r.current_revision;
    insert into public.courses(faculty_id, code, title_th, title_en, description, lifecycle, is_demo)
    values (r.faculty_id, d->>'code', d->>'title_th', d->>'title_en', coalesce(d->>'description',''), 'provisioning', r.is_demo)
    returning id into v_course;
    update public.course_requests set course_id = v_course where id = r.id;
    insert into public.provisioning_jobs(request_id, course_id) values (r.id, v_course);
    insert into public.user_roles(user_id, role, course_id) values (r.requester_id, 'instructor', v_course) on conflict do nothing;
  end if;
  return v_to;
end $$;
revoke execute on function public.request_transition(uuid, text, text) from public, anon;
grant execute on function public.request_transition(uuid, text, text) to authenticated;

-- ===== provisioning (server/service role only) =====
create or replace function public.provisioning_claim(_job uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare j public.provisioning_jobs; d jsonb;
begin
  select * into j from public.provisioning_jobs where id = _job for update;
  if j.id is null then raise exception 'job_not_found' using errcode = 'P0002'; end if;
  if j.status not in ('pending','provisioning_failed') then raise exception 'job_not_retryable' using errcode = '22023'; end if;
  update public.provisioning_jobs set status = 'running', attempts = attempts + 1, updated_at = now() where id = _job;
  select rv.data into d from public.course_request_revisions rv join public.course_requests q on q.id = rv.request_id
    where q.id = j.request_id and rv.revision = q.current_revision;
  return jsonb_build_object('job_id', j.id, 'course_id', j.course_id, 'request_id', j.request_id, 'data', d);
end $$;

create or replace function public.provisioning_finish(_job uuid, _ok boolean, _external text, _error text, _actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare j public.provisioning_jobs; d jsonb; q public.course_requests;
begin
  select * into j from public.provisioning_jobs where id = _job for update;
  if j.status <> 'running' then raise exception 'job_not_running' using errcode = '22023'; end if;
  select * into q from public.course_requests where id = j.request_id;
  if _ok then
    if coalesce(_external,'') = '' then raise exception 'external_id_required' using errcode = '22023'; end if;
    update public.provisioning_jobs set status = 'succeeded', external_id = _external, last_error = null, updated_at = now() where id = _job;
    update public.courses set lifecycle = 'active' where id = j.course_id;
    select data into d from public.course_request_revisions where request_id = q.id and revision = q.current_revision;
    insert into public.course_runs(course_id, term, starts_on, ends_on, status, capacity, is_demo)
    values (j.course_id, d->>'term', (d->>'start_date')::date, (d->>'end_date')::date, 'draft', (d->>'capacity')::int, q.is_demo)
    on conflict (course_id, term) do nothing;
    insert into public.lessons(course_id, title_th, position, is_demo)
    select j.course_id, l.value #>> '{}', l.ordinality::int, q.is_demo from jsonb_array_elements(d->'lessons') with ordinality l;
  else
    update public.provisioning_jobs set status = 'provisioning_failed', last_error = left(coalesce(_error,'unknown error'), 1000), updated_at = now() where id = _job;
  end if;
  insert into public.course_request_events(request_id, action, to_status, actor_id, comment)
  values (j.request_id, case when _ok then 'provisioning_succeeded' else 'provisioning_failed' end, q.status, _actor,
          case when _ok then 'Open edX: ' || _external else left(_error, 1000) end);
  insert into public.audit_logs(actor_id, action, table_name, record_id, new_data)
  values (_actor, case when _ok then 'PROVISION_OK' else 'PROVISION_FAIL' end, 'provisioning_jobs', j.id::text,
          jsonb_build_object('external_id', _external, 'error', _error));
  perform public.notify_users(array[q.requester_id], q.id,
    case when _ok then 'รายวิชาถูกสร้างบน Open edX สำเร็จ' else 'สร้างรายวิชาบน Open edX ไม่สำเร็จ (provisioning_failed)' end,
    case when _ok then 'Course created on Open edX' else 'Open edX provisioning failed' end);
end $$;
revoke execute on function public.provisioning_claim(uuid) from public, anon, authenticated;
revoke execute on function public.provisioning_finish(uuid, boolean, text, text, uuid) from public, anon, authenticated;

create trigger audit_course_requests after insert or update on public.course_requests for each row execute function public.audit_row();

-- ===== storage policies (syllabi PDF, private) =====
create policy "syllabi upload own draft" on storage.objects for insert to authenticated
  with check (bucket_id = 'syllabi' and lower(name) like '%.pdf' and exists (
    select 1 from public.course_requests q
    where q.id::text = (storage.foldername(name))[1] and q.requester_id = auth.uid() and q.status in ('draft','returned')));
create policy "syllabi read" on storage.objects for select to authenticated
  using (bucket_id = 'syllabi' and public.can_read_request(auth.uid(), ((storage.foldername(name))[1])::uuid));