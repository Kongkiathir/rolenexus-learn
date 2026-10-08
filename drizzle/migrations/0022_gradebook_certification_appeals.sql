-- Module 9: Gradebook, certification workflow, official grades, change requests, appeals, import/export jobs.
-- All writes go through SECURITY DEFINER RPCs; tables are read-only to clients via RLS.

create table public.gradebooks (
  run_id uuid primary key references public.course_runs(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft','submitted','returned','certified','published')),
  mode text not null default 'absolute' check (mode in ('absolute','curve')),
  scale_type text not null default 'letter' check (scale_type in ('letter','su')),
  cutoffs jsonb not null default '{"A":80,"B+":75,"B":70,"C+":65,"C":60,"D+":55,"D":50}'::jsonb,
  curve_cutoffs jsonb not null default '{"A":1.5,"B+":1.0,"B":0.5,"C+":0,"C":-0.5,"D+":-1.0,"D":-1.5}'::jsonb,
  su_pass numeric not null default 50 check (su_pass between 0 and 100),
  curve_min_n int not null default 10 check (curve_min_n >= 2),
  appeal_days int not null default 14 check (appeal_days between 0 and 365),
  return_reason text,
  submitted_by uuid, submitted_at timestamptz,
  certified_by uuid, certified_at timestamptz,
  published_by uuid, published_at timestamptz,
  stats jsonb,
  updated_at timestamptz not null default now()
);

create table public.grade_components (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.course_runs(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  weight numeric not null check (weight > 0 and weight <= 100),
  max_score numeric not null default 100 check (max_score > 0),
  source text not null default 'manual' check (source in ('manual','quiz','assignment')),
  source_id uuid,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (run_id, name)
);

create table public.grade_scores (
  component_id uuid not null references public.grade_components(id) on delete cascade,
  user_id uuid not null,
  score numeric not null check (score >= 0),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (component_id, user_id)
);

create table public.grade_results (
  run_id uuid not null references public.course_runs(id) on delete cascade,
  user_id uuid not null,
  total numeric not null,
  letter text not null,
  z numeric,
  computed_at timestamptz not null default now(),
  primary key (run_id, user_id)
);

create table public.official_grades (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.course_runs(id) on delete cascade,
  user_id uuid not null,
  version int not null,
  total numeric not null,
  letter text not null,
  is_current boolean not null default true,
  reason text,
  change_request_id uuid,
  actor_id uuid,
  approved_by uuid,
  created_at timestamptz not null default now(),
  unique (run_id, user_id, version)
);
create unique index official_grades_current on public.official_grades(run_id, user_id) where is_current;

create table public.grade_appeals (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.course_runs(id) on delete cascade,
  user_id uuid not null,
  reason text not null check (length(trim(reason)) between 10 and 4000),
  evidence jsonb not null default '[]'::jsonb,
  status text not null default 'submitted' check (status in ('submitted','under_review','upheld','rejected')),
  decision text,
  decided_by uuid, decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index grade_appeals_one_open on public.grade_appeals(run_id, user_id) where status in ('submitted','under_review');

create table public.grade_change_requests (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.course_runs(id) on delete cascade,
  user_id uuid not null,
  from_version int not null,
  new_total numeric not null check (new_total between 0 and 100),
  new_letter text not null,
  reason text not null check (length(trim(reason)) >= 5),
  appeal_id uuid references public.grade_appeals(id),
  requested_by uuid not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  approver_id uuid, decision_note text, decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.grade_appeal_events (
  id uuid primary key default gen_random_uuid(),
  appeal_id uuid not null references public.grade_appeals(id) on delete cascade,
  actor_id uuid,
  kind text not null,
  note text,
  created_at timestamptz not null default now()
);

create table public.grade_jobs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.course_runs(id) on delete cascade,
  kind text not null check (kind in ('import','export','registrar_push')),
  status text not null default 'running' check (status in ('running','succeeded','partial','failed')),
  file_name text,
  target text,
  total_rows int not null default 0,
  ok_rows int not null default 0,
  error_rows int not null default 0,
  errors jsonb not null default '[]'::jsonb,
  actor_id uuid,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

grant select on public.gradebooks, public.grade_components, public.grade_scores, public.grade_results,
  public.official_grades, public.grade_appeals, public.grade_change_requests, public.grade_appeal_events, public.grade_jobs to authenticated;
grant all on public.gradebooks, public.grade_components, public.grade_scores, public.grade_results,
  public.official_grades, public.grade_appeals, public.grade_change_requests, public.grade_appeal_events, public.grade_jobs to service_role;

alter table public.gradebooks enable row level security;
alter table public.grade_components enable row level security;
alter table public.grade_scores enable row level security;
alter table public.grade_results enable row level security;
alter table public.official_grades enable row level security;
alter table public.grade_appeals enable row level security;
alter table public.grade_change_requests enable row level security;
alter table public.grade_appeal_events enable row level security;
alter table public.grade_jobs enable row level security;

create or replace function public.gb_is_staff(_uid uuid, _run uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_teach_course(_uid, public.run_course(_run))
      or public.is_faculty_admin(_uid, public.course_faculty(public.run_course(_run)))
$$;
create or replace function public.gb_is_certifier(_uid uuid, _run uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_faculty_admin(_uid, public.course_faculty(public.run_course(_run)))
$$;
create or replace function public.gb_can_read(_uid uuid, _run uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.gb_is_staff(_uid, _run)
      or (public.session_ok(_uid) and public.has_course_role(_uid, public.run_course(_run), 'observer'))
$$;

create policy "gb read" on public.gradebooks for select to authenticated using (public.gb_can_read(auth.uid(), run_id));
create policy "gc read" on public.grade_components for select to authenticated using (public.gb_can_read(auth.uid(), run_id));
create policy "gs read" on public.grade_scores for select to authenticated using (
  exists (select 1 from public.grade_components c where c.id = component_id and public.gb_can_read(auth.uid(), c.run_id)));
create policy "gr read" on public.grade_results for select to authenticated using (public.gb_can_read(auth.uid(), run_id));
create policy "og read" on public.official_grades for select to authenticated using (
  (user_id = auth.uid() and public.session_ok(auth.uid())) or public.gb_can_read(auth.uid(), run_id));
create policy "ga read" on public.grade_appeals for select to authenticated using (
  (user_id = auth.uid() and public.session_ok(auth.uid())) or public.gb_can_read(auth.uid(), run_id));
create policy "gcr read" on public.grade_change_requests for select to authenticated using (public.gb_can_read(auth.uid(), run_id));
create policy "gae read" on public.grade_appeal_events for select to authenticated using (
  exists (select 1 from public.grade_appeals a where a.id = appeal_id
    and ((a.user_id = auth.uid() and public.session_ok(auth.uid())) or public.gb_can_read(auth.uid(), a.run_id))));
create policy "gj read" on public.grade_jobs for select to authenticated using (public.gb_can_read(auth.uid(), run_id));

create or replace function public.block_official_change() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'official_grades_immutable'; end if;
  if (to_jsonb(new) - 'is_current') <> (to_jsonb(old) - 'is_current') or (new.is_current and not old.is_current) then
    raise exception 'official_grades_immutable';
  end if;
  return new;
end $$;
create trigger official_grades_immutable before update or delete on public.official_grades
  for each row execute function public.block_official_change();

create trigger audit_gradebooks after insert or update on public.gradebooks for each row execute function public.audit_row();
create trigger audit_grade_components after insert or update or delete on public.grade_components for each row execute function public.audit_row();
create trigger audit_grade_scores after insert or update or delete on public.grade_scores for each row execute function public.audit_row();
create trigger audit_official_grades after insert or update on public.official_grades for each row execute function public.audit_row();
create trigger audit_grade_change_requests after insert or update on public.grade_change_requests for each row execute function public.audit_row();
create trigger audit_grade_appeals after insert or update on public.grade_appeals for each row execute function public.audit_row();
create trigger audit_grade_jobs after insert or update on public.grade_jobs for each row execute function public.audit_row();

create or replace function public.gb_ensure(_run uuid) returns public.gradebooks
language plpgsql security definer set search_path = public as $$
declare g public.gradebooks;
begin
  insert into public.gradebooks(run_id) values (_run) on conflict do nothing;
  select * into g from public.gradebooks where run_id = _run for update;
  return g;
end $$;

create or replace function public.gb_editable(_run uuid) returns public.gradebooks
language plpgsql security definer set search_path = public as $$
declare g public.gradebooks;
begin
  if not public.gb_is_staff(auth.uid(), _run) then raise exception 'not_authorized'; end if;
  g := public.gb_ensure(_run);
  if g.status not in ('draft','returned') then raise exception 'gradebook_locked'; end if;
  return g;
end $$;

create or replace function public.gb_letter(_value numeric, _cut jsonb) returns text
language sql immutable as $$
  select coalesce((select k from unnest(array['A','B+','B','C+','C','D+','D']) with ordinality as t(k, i)
                   where _value >= (_cut->>k)::numeric order by i limit 1), 'F')
$$;

create or replace function public.gb_valid_cutoffs(_cut jsonb) returns boolean
language plpgsql immutable as $$
declare prev numeric := null; k text; v numeric;
begin
  foreach k in array array['A','B+','B','C+','C','D+','D'] loop
    if _cut->>k is null then return false; end if;
    v := (_cut->>k)::numeric;
    if prev is not null and v >= prev then return false; end if;
    prev := v;
  end loop;
  return true;
exception when others then return false;
end $$;

create or replace function public.gb_required_users(_run uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select user_id from public.run_enrollments where run_id = _run and status = 'confirmed'
$$;

-- total = Σ (score_i / max_i) × weight_i ; absolute: first cutoff with total ≥ cutoff ; S/U: S when total ≥ su_pass
-- curve: z = (total − mean) / sd (population sd over required enrollments), first z-cutoff with z ≥ cutoff ; else F
create or replace function public.gb_compute(_run uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare
  g public.gradebooks; wsum numeric; n int; mean numeric; sd numeric; ncomp int;
  rows jsonb; errs text[] := '{}'; dist jsonb;
begin
  select * into g from public.gradebooks where run_id = _run;
  if g.run_id is null then
    g := row(_run,'draft','absolute','letter','{"A":80,"B+":75,"B":70,"C+":65,"C":60,"D+":55,"D":50}'::jsonb,
      '{"A":1.5,"B+":1.0,"B":0.5,"C+":0,"C":-0.5,"D+":-1.0,"D":-1.5}'::jsonb,50,10,14,null,null,null,null,null,null,null,null,now())::public.gradebooks;
  end if;
  select coalesce(sum(weight),0), count(*) into wsum, ncomp from public.grade_components where run_id = _run;
  if wsum <> 100 then errs := errs || 'weights_not_100'; end if;
  if ncomp = 0 then errs := errs || 'no_components'; end if;

  create temp table if not exists _gb_t (user_id uuid, total numeric, missing int, missing_names text[]) on commit drop;
  delete from _gb_t;
  insert into _gb_t
  select u.uid,
    round(coalesce(sum(case when s.score is not null then least(s.score, c.max_score) / c.max_score * c.weight end), 0), 2),
    count(c.id) filter (where s.score is null),
    coalesce(array_agg(c.name order by c.sort_order) filter (where c.id is not null and s.score is null), '{}')
  from public.gb_required_users(_run) as u(uid)
  left join public.grade_components c on c.run_id = _run
  left join public.grade_scores s on s.component_id = c.id and s.user_id = u.uid
  group by u.uid;

  select count(*), avg(total), stddev_pop(total) into n, mean, sd from _gb_t;
  if exists (select 1 from _gb_t where missing > 0) then errs := errs || 'missing_scores'; end if;
  if n = 0 then errs := errs || 'no_enrollments'; end if;
  if g.mode = 'curve' and g.scale_type = 'letter' and (n < g.curve_min_n or coalesce(sd,0) = 0) then errs := errs || 'curve_insufficient'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', t.user_id, 'email', au.email, 'name', p.full_name, 'total', t.total,
      'z', case when sd > 0 then round((t.total - mean) / sd, 3) end,
      'missing', t.missing_names,
      'letter', case
        when g.scale_type = 'su' then case when t.total >= g.su_pass then 'S' else 'U' end
        when g.mode = 'curve' then case when n >= g.curve_min_n and sd > 0 then public.gb_letter((t.total - mean) / sd, g.curve_cutoffs) end
        else public.gb_letter(t.total, g.cutoffs) end)
      order by p.full_name nulls last, au.email), '[]'::jsonb)
  into rows
  from _gb_t t left join auth.users au on au.id = t.user_id left join public.profiles p on p.id = t.user_id;

  select coalesce(jsonb_object_agg(l, c), '{}'::jsonb) into dist
  from (select r->>'letter' l, count(*) c from jsonb_array_elements(rows) r where r->>'letter' is not null group by 1) x;

  return jsonb_build_object('rows', rows, 'errors', to_jsonb(errs), 'weight_total', wsum,
    'stats', jsonb_build_object('n', n, 'mean', round(mean, 3), 'sd', round(sd, 3)),
    'distribution', dist, 'mode', g.mode, 'scale_type', g.scale_type);
end $$;

create or replace function public.gb_preview(_run uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.gb_can_read(auth.uid(), _run) then raise exception 'not_authorized'; end if;
  return public.gb_compute(_run);
end $$;

create or replace function public.gb_save_settings(_run uuid, _mode text, _scale text, _cutoffs jsonb, _curve jsonb,
  _su_pass numeric, _curve_min_n int, _appeal_days int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.gb_editable(_run);
  if not public.gb_valid_cutoffs(_cutoffs) or not public.gb_valid_cutoffs(_curve) then raise exception 'invalid_cutoffs'; end if;
  if exists (select 1 from jsonb_each_text(_cutoffs) where value::numeric not between 0 and 100) then raise exception 'invalid_cutoffs'; end if;
  update public.gradebooks set mode = _mode, scale_type = _scale, cutoffs = _cutoffs, curve_cutoffs = _curve,
    su_pass = _su_pass, curve_min_n = _curve_min_n, appeal_days = _appeal_days, updated_at = now()
  where run_id = _run;
end $$;

create or replace function public.gb_save_component(_run uuid, _id uuid, _name text, _weight numeric, _max numeric,
  _source text, _source_id uuid, _sort int) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; course uuid := public.run_course(_run);
begin
  perform public.gb_editable(_run);
  if _source = 'quiz' and not exists (select 1 from public.quizzes where id = _source_id and course_id = course) then raise exception 'invalid_source'; end if;
  if _source = 'assignment' and not exists (select 1 from public.assignments where id = _source_id and course_id = course) then raise exception 'invalid_source'; end if;
  if _source = 'manual' then _source_id := null; end if;
  if (select coalesce(sum(weight),0) from public.grade_components where run_id = _run and id is distinct from _id) + _weight > 100 then
    raise exception 'weights_exceed_100';
  end if;
  if _id is null then
    insert into public.grade_components(run_id, name, weight, max_score, source, source_id, sort_order)
    values (_run, trim(_name), _weight, _max, _source, _source_id, coalesce(_sort,0)) returning id into v;
  else
    update public.grade_components set name = trim(_name), weight = _weight, max_score = _max, source = _source,
      source_id = _source_id, sort_order = coalesce(_sort,0) where id = _id and run_id = _run returning id into v;
    if v is null then raise exception 'not_found'; end if;
  end if;
  return v;
end $$;

create or replace function public.gb_delete_component(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  select run_id into r from public.grade_components where id = _id;
  if r is null then raise exception 'not_found'; end if;
  perform public.gb_editable(r);
  delete from public.grade_components where id = _id;
end $$;

create or replace function public.gb_apply_scores(_run uuid, _rows jsonb, _dry boolean) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare r jsonb; i int := 0; uid uuid; comp public.grade_components; sc numeric; errs jsonb := '[]'; ok int := 0;
  seen text[] := '{}'; key text;
begin
  perform public.gb_editable(_run);
  if jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) > 20000 then raise exception 'invalid_rows'; end if;
  for r in select * from jsonb_array_elements(_rows) loop
    i := i + 1;
    uid := null; comp := null; sc := null;
    begin
      if r ? 'user_id' then uid := (r->>'user_id')::uuid;
      else select id into uid from auth.users where lower(email) = lower(trim(r->>'email')); end if;
      if uid is null then errs := errs || jsonb_build_object('row', i, 'code', 'unknown_user', 'value', r->>'email'); continue; end if;
      if uid not in (select public.gb_required_users(_run)) then errs := errs || jsonb_build_object('row', i, 'code', 'not_enrolled', 'value', coalesce(r->>'email', uid::text)); continue; end if;
      select * into comp from public.grade_components where id = (r->>'component_id')::uuid and run_id = _run;
      if comp.id is null then errs := errs || jsonb_build_object('row', i, 'code', 'unknown_component'); continue; end if;
      if r->>'score' is null or trim(r->>'score') = '' then continue; end if;
      sc := (r->>'score')::numeric;
      if sc < 0 or sc > comp.max_score then errs := errs || jsonb_build_object('row', i, 'code', 'out_of_range', 'value', r->>'score', 'max', comp.max_score); continue; end if;
      key := uid::text || comp.id::text;
      if key = any(seen) then errs := errs || jsonb_build_object('row', i, 'code', 'duplicate'); continue; end if;
      seen := seen || key;
    exception when invalid_text_representation or numeric_value_out_of_range then
      errs := errs || jsonb_build_object('row', i, 'code', 'invalid_number', 'value', r->>'score'); continue;
    end;
    if not _dry then
      insert into public.grade_scores(component_id, user_id, score, updated_by) values (comp.id, uid, sc, auth.uid())
      on conflict (component_id, user_id) do update set score = excluded.score, updated_by = excluded.updated_by, updated_at = now()
      where grade_scores.score is distinct from excluded.score;
    end if;
    ok := ok + 1;
  end loop;
  return jsonb_build_object('total', i, 'ok', ok, 'errors', errs);
end $$;

create or replace function public.gb_set_scores(_run uuid, _rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  res := public.gb_apply_scores(_run, _rows, true);
  if jsonb_array_length(res->'errors') > 0 then raise exception 'invalid_scores'; end if;
  return public.gb_apply_scores(_run, _rows, false);
end $$;

create or replace function public.gb_import_scores(_run uuid, _file text, _rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb; j uuid; e int; t int; o int;
begin
  res := public.gb_apply_scores(_run, _rows, false);
  e := jsonb_array_length(res->'errors'); t := (res->>'total')::int; o := (res->>'ok')::int;
  insert into public.grade_jobs(run_id, kind, status, file_name, total_rows, ok_rows, error_rows, errors, actor_id, finished_at)
  values (_run, 'import', case when e = 0 then 'succeeded' when o = 0 then 'failed' else 'partial' end,
          left(_file, 200), t, o, e, res->'errors', auth.uid(), now())
  returning id into j;
  return res || jsonb_build_object('job_id', j);
end $$;

create or replace function public.gb_sync_sources(_run uuid) returns int
language plpgsql security definer set search_path = public as $$
declare c public.grade_components; n int := 0; k int;
begin
  perform public.gb_editable(_run);
  for c in select * from public.grade_components where run_id = _run and source <> 'manual' loop
    if c.source = 'quiz' then
      insert into public.grade_scores(component_id, user_id, score, updated_by)
      select c.id, a.user_id, round(max(a.score / nullif(a.max_score,0)) * c.max_score, 2), auth.uid()
      from public.quiz_attempts a
      where a.quiz_id = c.source_id and a.status in ('submitted','auto_submitted') and a.score is not null and a.max_score > 0 and a.user_id in (select public.gb_required_users(_run))
      group by a.user_id
      on conflict (component_id, user_id) do update set score = excluded.score, updated_by = excluded.updated_by, updated_at = now();
    else
      insert into public.grade_scores(component_id, user_id, score, updated_by)
      select c.id, s.user_id,
        round(s.score / nullif((select sum((x->>'max_points')::numeric) from public.assignments asg, jsonb_array_elements(asg.rubric) x where asg.id = c.source_id), 0) * c.max_score, 2),
        auth.uid()
      from public.assignment_submissions s
      where s.assignment_id = c.source_id and s.status = 'graded' and s.score is not null and s.user_id in (select public.gb_required_users(_run))
      on conflict (component_id, user_id) do update set score = excluded.score, updated_by = excluded.updated_by, updated_at = now();
    end if;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;

create or replace function public.gb_transition(_run uuid, _action text, _reason text) returns text
language plpgsql security definer set search_path = public as $$
declare g public.gradebooks; res jsonb; uid uuid := auth.uid(); course uuid := public.run_course(_run);
begin
  if uid is null then raise exception 'not_authorized'; end if;
  if not public.gb_is_staff(uid, _run) then raise exception 'not_authorized'; end if;
  g := public.gb_ensure(_run);
  if _action = 'submit' then
    if g.status not in ('draft','returned') then raise exception 'invalid_transition'; end if;
    res := public.gb_compute(_run);
    if jsonb_array_length(res->'errors') > 0 then raise exception 'gradebook_incomplete: %', res->'errors'; end if;
    delete from public.grade_results where run_id = _run;
    insert into public.grade_results(run_id, user_id, total, letter, z)
    select _run, (x->>'user_id')::uuid, (x->>'total')::numeric, x->>'letter', (x->>'z')::numeric from jsonb_array_elements(res->'rows') x;
    update public.gradebooks set status = 'submitted', submitted_by = uid, submitted_at = now(), return_reason = null,
      stats = res->'stats' || jsonb_build_object('distribution', res->'distribution'), updated_at = now() where run_id = _run;
    perform public.notify_users(array(select user_id from public.user_roles where role = 'faculty_admin' and faculty_id = public.course_faculty(course)),
      null, 'มีผลการเรียนรอรับรอง', 'Grades awaiting certification');
    return 'submitted';
  elsif _action in ('return','certify') then
    if not public.gb_is_certifier(uid, _run) then raise exception 'not_authorized'; end if;
    if g.status <> 'submitted' then raise exception 'invalid_transition'; end if;
    if g.submitted_by = uid then raise exception 'self_certification'; end if;
    if _action = 'return' then
      if coalesce(length(trim(_reason)),0) < 5 then raise exception 'reason_required'; end if;
      update public.gradebooks set status = 'returned', return_reason = _reason, updated_at = now() where run_id = _run;
      perform public.notify_users(array[g.submitted_by], null, 'ผลการเรียนถูกส่งกลับ: ' || _reason, 'Grades returned: ' || _reason);
      return 'returned';
    end if;
    if exists (select 1 from public.gb_required_users(_run) u(x) where not exists (select 1 from public.grade_results gr where gr.run_id = _run and gr.user_id = u.x))
       or exists (select 1 from public.grade_results gr where gr.run_id = _run and gr.user_id not in (select public.gb_required_users(_run))) then
      raise exception 'results_incomplete';
    end if;
    update public.gradebooks set status = 'certified', certified_by = uid, certified_at = now(), updated_at = now() where run_id = _run;
    return 'certified';
  elsif _action = 'publish' then
    if not public.gb_is_certifier(uid, _run) then raise exception 'not_authorized'; end if;
    if g.status <> 'certified' then raise exception 'invalid_transition'; end if;
    insert into public.official_grades(run_id, user_id, version, total, letter, actor_id, approved_by, reason)
    select _run, user_id, 1, total, letter, g.submitted_by, g.certified_by, 'initial' from public.grade_results where run_id = _run;
    update public.gradebooks set status = 'published', published_by = uid, published_at = now(), updated_at = now() where run_id = _run;
    perform public.notify_users(array(select user_id from public.grade_results where run_id = _run), null,
      'ประกาศผลการเรียนอย่างเป็นทางการแล้ว', 'Official grades published');
    return 'published';
  end if;
  raise exception 'invalid_action';
end $$;

create or replace function public.gb_request_change(_run uuid, _user uuid, _total numeric, _letter text, _reason text, _appeal uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare g public.gradebooks; cur public.official_grades; v uuid;
begin
  if not public.gb_is_staff(auth.uid(), _run) then raise exception 'not_authorized'; end if;
  select * into g from public.gradebooks where run_id = _run;
  if g.status is distinct from 'published' then raise exception 'not_published'; end if;
  select * into cur from public.official_grades where run_id = _run and user_id = _user and is_current;
  if cur.id is null then raise exception 'not_found'; end if;
  if coalesce(length(trim(_reason)),0) < 5 then raise exception 'reason_required'; end if;
  if _total is null or _total < 0 or _total > 100 then raise exception 'out_of_range'; end if;
  if (g.scale_type = 'su' and _letter not in ('S','U')) or (g.scale_type = 'letter' and _letter not in ('A','B+','B','C+','C','D+','D','F')) then
    raise exception 'invalid_letter';
  end if;
  if _appeal is not null and not exists (select 1 from public.grade_appeals where id = _appeal and run_id = _run and user_id = _user and status = 'upheld') then
    raise exception 'invalid_appeal';
  end if;
  if exists (select 1 from public.grade_change_requests where run_id = _run and user_id = _user and status = 'pending') then raise exception 'change_pending'; end if;
  insert into public.grade_change_requests(run_id, user_id, from_version, new_total, new_letter, reason, appeal_id, requested_by)
  values (_run, _user, cur.version, _total, _letter, _reason, _appeal, auth.uid()) returning id into v;
  return v;
end $$;

create or replace function public.gb_decide_change(_id uuid, _approve boolean, _note text) returns void
language plpgsql security definer set search_path = public as $$
declare cr public.grade_change_requests; cur public.official_grades;
begin
  select * into cr from public.grade_change_requests where id = _id for update;
  if cr.id is null then raise exception 'not_found'; end if;
  if not public.gb_is_certifier(auth.uid(), cr.run_id) then raise exception 'not_authorized'; end if;
  if cr.requested_by = auth.uid() then raise exception 'self_approval'; end if;
  if cr.status <> 'pending' then raise exception 'invalid_transition'; end if;
  if not _approve and coalesce(length(trim(_note)),0) < 5 then raise exception 'reason_required'; end if;
  update public.grade_change_requests set status = case when _approve then 'approved' else 'rejected' end,
    approver_id = auth.uid(), decision_note = _note, decided_at = now() where id = _id;
  if _approve then
    select * into cur from public.official_grades where run_id = cr.run_id and user_id = cr.user_id and is_current for update;
    if cur.version <> cr.from_version then raise exception 'stale_version'; end if;
    update public.official_grades set is_current = false where id = cur.id;
    insert into public.official_grades(run_id, user_id, version, total, letter, reason, change_request_id, actor_id, approved_by)
    values (cr.run_id, cr.user_id, cur.version + 1, cr.new_total, cr.new_letter, cr.reason, cr.id, cr.requested_by, auth.uid());
    perform public.notify_users(array[cr.user_id], null, 'ผลการเรียนของคุณได้รับการแก้ไข', 'Your official grade was amended');
  end if;
end $$;

create or replace function public.gb_submit_appeal(_run uuid, _reason text, _evidence jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare g public.gradebooks; v uuid; f jsonb; uid uuid := auth.uid();
begin
  if not public.session_ok(uid) or public.is_observer_only(uid) then raise exception 'not_authorized'; end if;
  if not exists (select 1 from public.official_grades where run_id = _run and user_id = uid and is_current) then raise exception 'not_authorized'; end if;
  select * into g from public.gradebooks where run_id = _run;
  if now() > g.published_at + make_interval(days => g.appeal_days) then raise exception 'appeal_window_closed'; end if;
  if coalesce(length(trim(_reason)),0) < 10 then raise exception 'reason_required'; end if;
  if jsonb_typeof(coalesce(_evidence,'[]')) <> 'array' or jsonb_array_length(coalesce(_evidence,'[]')) > 5 then raise exception 'invalid_file'; end if;
  for f in select * from jsonb_array_elements(coalesce(_evidence,'[]')) loop
    if split_part(f->>'path','/',1) <> _run::text or split_part(f->>'path','/',2) <> uid::text
       or not exists (select 1 from storage.objects o where o.bucket_id = 'appeal-evidence' and o.name = f->>'path') then raise exception 'invalid_file'; end if;
  end loop;
  insert into public.grade_appeals(run_id, user_id, reason, evidence) values (_run, uid, trim(_reason), coalesce(_evidence,'[]')) returning id into v;
  insert into public.grade_appeal_events(appeal_id, actor_id, kind, note) values (v, uid, 'submitted', null);
  perform public.notify_users(array(select user_id from public.user_roles where course_id = public.run_course(_run) and role in ('instructor','faculty_admin')), null,
    'มีคำขออุทธรณ์ผลการเรียนใหม่', 'New grade appeal');
  return v;
exception when unique_violation then raise exception 'appeal_open';
end $$;

create or replace function public.gb_review_appeal(_id uuid, _action text, _note text) returns text
language plpgsql security definer set search_path = public as $$
declare a public.grade_appeals; ns text;
begin
  select * into a from public.grade_appeals where id = _id for update;
  if a.id is null then raise exception 'not_found'; end if;
  if not public.gb_is_staff(auth.uid(), a.run_id) then raise exception 'not_authorized'; end if;
  if _action = 'start_review' and a.status = 'submitted' then ns := 'under_review';
  elsif _action in ('uphold','reject') and a.status in ('submitted','under_review') then
    if coalesce(length(trim(_note)),0) < 5 then raise exception 'reason_required'; end if;
    ns := case when _action = 'uphold' then 'upheld' else 'rejected' end;
  elsif _action = 'comment' then
    if coalesce(length(trim(_note)),0) < 1 then raise exception 'reason_required'; end if;
    insert into public.grade_appeal_events(appeal_id, actor_id, kind, note) values (_id, auth.uid(), 'comment', _note);
    return a.status;
  else raise exception 'invalid_transition'; end if;
  update public.grade_appeals set status = ns,
    decision = case when ns in ('upheld','rejected') then _note else decision end,
    decided_by = case when ns in ('upheld','rejected') then auth.uid() else decided_by end,
    decided_at = case when ns in ('upheld','rejected') then now() else decided_at end
  where id = _id;
  insert into public.grade_appeal_events(appeal_id, actor_id, kind, note) values (_id, auth.uid(), ns, _note);
  if ns in ('upheld','rejected') then
    perform public.notify_users(array[a.user_id], null, 'ผลพิจารณาอุทธรณ์: ' || case when ns = 'upheld' then 'รับคำอุทธรณ์' else 'ไม่รับคำอุทธรณ์' end,
      'Appeal decision: ' || ns);
  end if;
  return ns;
end $$;

create or replace function public.gb_export(_run uuid, _kind text, _target text) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare g public.gradebooks; rows jsonb; j uuid; n int; cr public.course_runs; co public.courses;
begin
  if not public.gb_is_staff(auth.uid(), _run) then raise exception 'not_authorized'; end if;
  if _kind not in ('export','registrar_push') then raise exception 'invalid_action'; end if;
  select * into g from public.gradebooks where run_id = _run;
  if g.status is distinct from 'published' then raise exception 'not_published'; end if;
  select * into cr from public.course_runs where id = _run;
  select * into co from public.courses where id = cr.course_id;
  select coalesce(jsonb_agg(jsonb_build_object('term', cr.term, 'course_code', co.code, 'email', au.email,
      'full_name', p.full_name, 'total', o.total, 'grade', o.letter, 'version', o.version,
      'credits', co.credits, 'published_at', g.published_at) order by au.email), '[]'::jsonb), count(*)
  into rows, n
  from public.official_grades o left join auth.users au on au.id = o.user_id left join public.profiles p on p.id = o.user_id
  where o.run_id = _run and o.is_current;
  insert into public.grade_jobs(run_id, kind, status, target, total_rows, ok_rows, actor_id, finished_at)
  values (_run, _kind, case when _kind = 'export' then 'succeeded' else 'running' end, left(_target, 120), n,
          case when _kind = 'export' then n else 0 end, auth.uid(), case when _kind = 'export' then now() end)
  returning id into j;
  return jsonb_build_object('job_id', j, 'rows', rows);
end $$;

create or replace function public.gb_finish_job(_job uuid, _status text, _ok int, _errors jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.grade_jobs set status = _status, ok_rows = _ok, error_rows = greatest(total_rows - _ok, 0),
    errors = coalesce(_errors,'[]'), finished_at = now() where id = _job and status = 'running';
  if not found then raise exception 'invalid_transition'; end if;
end $$;

revoke all on function public.gb_finish_job(uuid, text, int, jsonb) from public, anon, authenticated;
grant execute on function public.gb_finish_job(uuid, text, int, jsonb) to service_role;
revoke all on function public.gb_compute(uuid) from public, anon, authenticated;
revoke all on function public.gb_apply_scores(uuid, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.gb_ensure(uuid) from public, anon, authenticated;
revoke all on function public.gb_editable(uuid) from public, anon, authenticated;

create policy "appeal evidence upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'appeal-evidence' and split_part(name,'/',2) = auth.uid()::text
    and exists (select 1 from public.official_grades o where o.run_id::text = split_part(name,'/',1) and o.user_id = auth.uid() and o.is_current));
create policy "appeal evidence read" on storage.objects for select to authenticated
  using (bucket_id = 'appeal-evidence' and (split_part(name,'/',2) = auth.uid()::text
    or public.gb_can_read(auth.uid(), nullif(split_part(name,'/',1),'')::uuid)));
