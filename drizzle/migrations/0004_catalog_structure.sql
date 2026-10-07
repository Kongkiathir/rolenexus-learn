alter table public.faculties
  add column unit_type text not null default 'faculty' check (unit_type in ('faculty','unit')),
  add column logo_url text,
  add column color text not null default '#1f5c45' check (color ~ '^#[0-9a-fA-F]{6}$'),
  add column theme text not null default 'light' check (theme in ('light','dark'));

alter table public.profiles add column faculty_id uuid references public.faculties(id) on delete set null;

alter table public.courses
  add column description text not null default '',
  add column credits numeric(4,1) not null default 0 check (credits >= 0 and credits <= 30);

create or replace function public.is_faculty_admin(_uid uuid, _faculty uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and (
    public.has_role(_uid,'admin')
    or exists (select 1 from public.user_roles where user_id = _uid and role = 'faculty_admin' and faculty_id = _faculty)
  )
$$;

create or replace function public.can_teach_course(_uid uuid, _course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and (
    public.has_role(_uid,'admin')
    or public.has_course_role(_uid,_course,'instructor')
    or public.has_course_role(_uid,_course,'faculty_admin')
  )
$$;

create or replace function public.can_view_course(_uid uuid, _course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and (
    public.has_role(_uid,'admin')
    or public.has_course_role(_uid,_course,'instructor')
    or public.has_course_role(_uid,_course,'faculty_admin')
    or public.has_course_role(_uid,_course,'learner')
    or public.has_course_role(_uid,_course,'observer')
  )
$$;

create or replace function public.protect_profile_fields()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') and (
       new.status is distinct from old.status
    or new.status_reason is distinct from old.status_reason
    or new.email is distinct from old.email
    or new.is_demo is distinct from old.is_demo
    or new.faculty_id is distinct from old.faculty_id
    or new.id is distinct from old.id) then
    raise exception 'protected profile fields cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.admin_set_profile_faculty(_target uuid, _faculty uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.profiles set faculty_id = _faculty where id = _target;
end $$;
revoke execute on function public.admin_set_profile_faculty(uuid, uuid) from public, anon;
grant execute on function public.admin_set_profile_faculty(uuid, uuid) to authenticated;

create table public.course_runs (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  term text not null check (term ~ '^[1-3S]/[0-9]{4}$'),
  starts_on date not null,
  ends_on date not null,
  status public.run_status not null default 'draft',
  access public.access_type not null default 'free',
  price numeric(10,2) not null default 0,
  restricted_faculty_id uuid references public.faculties(id) on delete set null,
  capacity int check (capacity is null or capacity > 0),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (course_id, term),
  constraint run_dates check (ends_on >= starts_on),
  constraint run_price check ((access = 'paid' and price > 0) or (access <> 'paid' and price = 0)),
  constraint run_restricted check ((access = 'restricted') = (restricted_faculty_id is not null))
);

create table public.run_enrollments (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.course_runs(id) on delete cascade,
  user_id uuid not null,
  progress_pct int not null default 0 check (progress_pct between 0 and 100),
  passed boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (run_id, user_id)
);

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references public.faculties(id) on delete restrict,
  kind public.program_kind not null,
  code text not null unique,
  title_th text not null check (char_length(title_th) between 2 and 200),
  title_en text not null default '',
  description text not null default '',
  access public.access_type not null default 'free',
  price numeric(10,2) not null default 0,
  restricted_faculty_id uuid references public.faculties(id) on delete set null,
  min_electives int not null default 0 check (min_electives >= 0),
  is_published boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint program_price check ((access = 'paid' and price > 0) or (access <> 'paid' and price = 0)),
  constraint program_restricted check ((access = 'restricted') = (restricted_faculty_id is not null))
);

create table public.program_courses (
  program_id uuid not null references public.programs(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete restrict,
  requirement public.requirement_type not null default 'required',
  position int not null default 0,
  primary key (program_id, course_id)
);

create table public.learning_paths (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references public.faculties(id) on delete restrict,
  code text not null unique,
  title_th text not null check (char_length(title_th) between 2 and 200),
  title_en text not null default '',
  is_published boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.learning_path_items (
  id uuid primary key default gen_random_uuid(),
  path_id uuid not null references public.learning_paths(id) on delete cascade,
  position int not null default 0,
  course_id uuid references public.courses(id) on delete cascade,
  program_id uuid references public.programs(id) on delete cascade,
  child_path_id uuid references public.learning_paths(id) on delete cascade,
  constraint lpi_one_target check (num_nonnulls(course_id, program_id, child_path_id) = 1)
);

grant select on public.course_runs, public.run_enrollments, public.programs, public.program_courses,
  public.learning_paths, public.learning_path_items to authenticated;
grant insert, update, delete on public.course_runs, public.programs, public.program_courses,
  public.learning_paths, public.learning_path_items to authenticated;
grant update (progress_pct, passed, completed_at) on public.run_enrollments to authenticated;
grant all on public.course_runs, public.run_enrollments, public.programs, public.program_courses,
  public.learning_paths, public.learning_path_items to service_role;

alter table public.course_runs enable row level security;
alter table public.run_enrollments enable row level security;
alter table public.programs enable row level security;
alter table public.program_courses enable row level security;
alter table public.learning_paths enable row level security;
alter table public.learning_path_items enable row level security;

create or replace function public.course_faculty(_course uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select faculty_id from public.courses where id = _course
$$;

create policy "faculties fadmin update" on public.faculties for update to authenticated
  using (public.is_faculty_admin(auth.uid(), id)) with check (public.is_faculty_admin(auth.uid(), id));
create policy "courses fadmin insert" on public.courses for insert to authenticated
  with check (public.is_faculty_admin(auth.uid(), faculty_id));
create policy "courses fadmin read" on public.courses for select to authenticated
  using (public.is_faculty_admin(auth.uid(), faculty_id));

create policy "runs read" on public.course_runs for select to authenticated
  using ((status = 'open' and public.session_ok(auth.uid())) or public.can_view_course(auth.uid(), course_id));
create policy "runs fadmin write" on public.course_runs for all to authenticated
  using (public.is_faculty_admin(auth.uid(), public.course_faculty(course_id)))
  with check (public.is_faculty_admin(auth.uid(), public.course_faculty(course_id)));

create policy "enroll read" on public.run_enrollments for select to authenticated
  using ((user_id = auth.uid() and public.session_ok(auth.uid()))
    or public.can_teach_course(auth.uid(), (select course_id from public.course_runs r where r.id = run_id))
    or (public.session_ok(auth.uid()) and public.has_course_role(auth.uid(), (select course_id from public.course_runs r where r.id = run_id), 'observer')));
create policy "enroll teach update" on public.run_enrollments for update to authenticated
  using (public.can_teach_course(auth.uid(), (select course_id from public.course_runs r where r.id = run_id)))
  with check (public.can_teach_course(auth.uid(), (select course_id from public.course_runs r where r.id = run_id)));

create policy "programs read" on public.programs for select to authenticated
  using ((is_published and public.session_ok(auth.uid())) or public.is_faculty_admin(auth.uid(), faculty_id)
    or exists (select 1 from public.program_courses pc where pc.program_id = id and public.can_view_course(auth.uid(), pc.course_id)));
create policy "programs fadmin write" on public.programs for all to authenticated
  using (public.is_faculty_admin(auth.uid(), faculty_id)) with check (public.is_faculty_admin(auth.uid(), faculty_id));

create policy "program_courses read" on public.program_courses for select to authenticated
  using (public.session_ok(auth.uid()));
create policy "program_courses fadmin write" on public.program_courses for all to authenticated
  using (public.is_faculty_admin(auth.uid(), (select faculty_id from public.programs p where p.id = program_id)))
  with check (public.is_faculty_admin(auth.uid(), (select faculty_id from public.programs p where p.id = program_id)));

create policy "paths read" on public.learning_paths for select to authenticated
  using ((is_published and public.session_ok(auth.uid())) or public.is_faculty_admin(auth.uid(), faculty_id));
create policy "paths fadmin write" on public.learning_paths for all to authenticated
  using (public.is_faculty_admin(auth.uid(), faculty_id)) with check (public.is_faculty_admin(auth.uid(), faculty_id));

create policy "path_items read" on public.learning_path_items for select to authenticated
  using (public.session_ok(auth.uid()));
create policy "path_items fadmin write" on public.learning_path_items for all to authenticated
  using (public.is_faculty_admin(auth.uid(), (select faculty_id from public.learning_paths p where p.id = path_id)))
  with check (public.is_faculty_admin(auth.uid(), (select faculty_id from public.learning_paths p where p.id = path_id)));

create or replace function public.prevent_path_cycle()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_cycle boolean;
begin
  if new.child_path_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('learning_path_items'));
  if new.child_path_id = new.path_id then
    raise exception 'learning_path_cycle' using errcode = '23514';
  end if;
  with recursive reach(pid) as (
    select new.child_path_id
    union
    select i.child_path_id from public.learning_path_items i join reach r on i.path_id = r.pid
    where i.child_path_id is not null and i.id <> new.id
  )
  select exists (select 1 from reach where pid = new.path_id) into v_cycle;
  if v_cycle then raise exception 'learning_path_cycle' using errcode = '23514'; end if;
  return new;
end $$;
create trigger prevent_path_cycle before insert or update on public.learning_path_items
  for each row execute function public.prevent_path_cycle();

create or replace function public.enroll_in_run(_run uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  r public.course_runs;
  v_fac uuid;
  v_id uuid;
  v_count int;
begin
  if not public.session_ok(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (select 1 from public.user_roles where user_id = v_uid and role = 'observer')
     and not exists (select 1 from public.user_roles where user_id = v_uid and role = 'learner') then
    raise exception 'observer_cannot_enroll' using errcode = '42501';
  end if;
  select * into r from public.course_runs where id = _run for update;
  if r.id is null then raise exception 'run_not_found' using errcode = 'P0002'; end if;
  if r.status <> 'open' then raise exception 'run_not_open' using errcode = '22023'; end if;
  if r.access = 'paid' then raise exception 'payment_required' using errcode = '22023'; end if;
  if r.access = 'restricted' then
    select faculty_id into v_fac from public.profiles where id = v_uid;
    if v_fac is distinct from r.restricted_faculty_id then
      raise exception 'restricted_group' using errcode = '42501';
    end if;
  end if;
  if r.capacity is not null then
    select count(*) into v_count from public.run_enrollments where run_id = r.id;
    if v_count >= r.capacity then raise exception 'run_full' using errcode = '22023'; end if;
  end if;
  insert into public.run_enrollments(run_id, user_id) values (r.id, v_uid)
    on conflict (run_id, user_id) do nothing returning id into v_id;
  insert into public.user_roles(user_id, role, course_id) values (v_uid, 'learner', r.course_id)
    on conflict do nothing;
  return v_id;
end $$;
revoke execute on function public.enroll_in_run(uuid) from public, anon;
grant execute on function public.enroll_in_run(uuid) to authenticated;

create or replace function public.catalog_courses()
returns table(id uuid, faculty_id uuid, code text, title_th text, title_en text, description text, credits numeric, is_demo boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.faculty_id, c.code, c.title_th, c.title_en, c.description, c.credits, c.is_demo
  from public.courses c
  where public.session_ok(auth.uid()) and (
    exists (select 1 from public.course_runs r where r.course_id = c.id and r.status = 'open')
    or exists (select 1 from public.program_courses pc join public.programs p on p.id = pc.program_id where pc.course_id = c.id and p.is_published)
    or exists (select 1 from public.learning_path_items i join public.learning_paths lp on lp.id = i.path_id where i.course_id = c.id and lp.is_published)
  )
$$;
revoke execute on function public.catalog_courses() from public, anon;
grant execute on function public.catalog_courses() to authenticated;

create or replace function public.program_progress(_program uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  p public.programs;
  v_courses jsonb;
  v_req_total int; v_req_passed int; v_el_total int; v_el_passed int; v_need int; v_done int;
begin
  if not public.session_ok(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into p from public.programs where id = _program;
  if p.id is null then raise exception 'program_not_found' using errcode = 'P0002'; end if;
  with per as (
    select pc.course_id, pc.requirement, pc.position,
      coalesce(max(e.progress_pct), 0) as progress,
      coalesce(bool_or(e.passed), false) as passed
    from public.program_courses pc
    left join public.course_runs r on r.course_id = pc.course_id
    left join public.run_enrollments e on e.run_id = r.id and e.user_id = v_uid
    where pc.program_id = _program
    group by pc.course_id, pc.requirement, pc.position
  )
  select
    coalesce(jsonb_agg(jsonb_build_object('course_id', course_id, 'requirement', requirement, 'progress', progress, 'passed', passed) order by position), '[]'::jsonb),
    count(*) filter (where requirement = 'required'),
    count(*) filter (where requirement = 'required' and passed),
    count(*) filter (where requirement = 'elective'),
    count(*) filter (where requirement = 'elective' and passed)
  into v_courses, v_req_total, v_req_passed, v_el_total, v_el_passed
  from per;
  v_need := least(p.min_electives, v_el_total);
  v_done := v_req_passed + least(v_el_passed, v_need);
  return jsonb_build_object(
    'courses', v_courses,
    'required_total', v_req_total, 'required_passed', v_req_passed,
    'elective_total', v_el_total, 'elective_passed', v_el_passed,
    'min_electives', p.min_electives,
    'misconfigured', p.min_electives > v_el_total,
    'percent', case when v_req_total + v_need = 0 then 0 else round(100.0 * v_done / (v_req_total + v_need)) end,
    'passed', p.min_electives <= v_el_total and v_req_passed = v_req_total and v_el_passed >= p.min_electives and (v_req_total + p.min_electives) > 0
  );
end $$;
revoke execute on function public.program_progress(uuid) from public, anon;
grant execute on function public.program_progress(uuid) to authenticated;

create trigger audit_course_runs after insert or update or delete on public.course_runs for each row execute function public.audit_row();
create trigger audit_run_enrollments after insert or update on public.run_enrollments for each row execute function public.audit_row();
create trigger audit_programs after insert or update or delete on public.programs for each row execute function public.audit_row();
create trigger audit_learning_paths after insert or update or delete on public.learning_paths for each row execute function public.audit_row();

create or replace function public.audit_link()
returns trigger language plpgsql security definer set search_path = public as $$
declare v jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_logs(actor_id, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name, coalesce(v->>'id', v->>'program_id'),
          case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
create trigger audit_program_courses after insert or update or delete on public.program_courses for each row execute function public.audit_link();
create trigger audit_path_items after insert or update or delete on public.learning_path_items for each row execute function public.audit_link();

create policy "logos public read" on storage.objects for select using (bucket_id = 'faculty-logos');
create policy "logos fadmin write" on storage.objects for insert to authenticated
  with check (bucket_id = 'faculty-logos' and public.is_faculty_admin(auth.uid(), ((storage.foldername(name))[1])::uuid));
create policy "logos fadmin update" on storage.objects for update to authenticated
  using (bucket_id = 'faculty-logos' and public.is_faculty_admin(auth.uid(), ((storage.foldername(name))[1])::uuid));
create policy "logos fadmin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'faculty-logos' and public.is_faculty_admin(auth.uid(), ((storage.foldername(name))[1])::uuid));