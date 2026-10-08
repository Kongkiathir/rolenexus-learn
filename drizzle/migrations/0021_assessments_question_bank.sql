-- Module 8: question bank, quizzes (versioned, random by proportion), server-timed attempts, assignments + rubric.
-- Expired attempts are finalized on the next read/write by anyone (learner, teacher results); late answers are always rejected.

create table public.question_categories (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (course_id, name)
);
create table public.learning_outcomes (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  code text not null check (length(btrim(code)) between 1 and 30),
  description text not null check (length(btrim(description)) between 1 and 500),
  created_at timestamptz not null default now(),
  unique (course_id, code)
);
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  category_id uuid references public.question_categories(id) on delete set null,
  outcome_id uuid references public.learning_outcomes(id) on delete set null,
  difficulty text not null default 'medium' check (difficulty in ('easy','medium','hard')),
  kind text not null check (kind in ('mcq','tf','short','fill','matching')),
  prompt text not null check (length(btrim(prompt)) between 1 and 5000),
  content jsonb not null default '{}'::jsonb,
  answer_key jsonb not null,
  explanation text not null default '' check (length(explanation) <= 5000),
  points numeric not null default 1 check (points > 0 and points <= 100),
  partial_credit boolean not null default true,
  revision integer not null default 1,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index questions_course_idx on public.questions(course_id, is_active);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null default '' check (length(description) <= 5000),
  time_limit_minutes integer not null default 30 check (time_limit_minutes between 1 and 600),
  max_attempts integer not null default 1 check (max_attempts between 1 and 20),
  opens_at timestamptz,
  closes_at timestamptz,
  score_release text not null default 'after_submit' check (score_release in ('after_submit','after_close','manual')),
  key_release text not null default 'after_close' check (key_release in ('never','after_submit','after_close','manual')),
  released_at timestamptz,
  shuffle_questions boolean not null default true,
  shuffle_choices boolean not null default true,
  status text not null default 'draft' check (status in ('draft','published','closed')),
  current_version integer,
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (opens_at is null or closes_at is null or closes_at > opens_at),
  check (not (key_release = 'after_submit' and score_release <> 'after_submit'))
);
create table public.quiz_versions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  version integer not null,
  blueprint jsonb not null,
  total_questions integer not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (quiz_id, version)
);
create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  version_id uuid not null references public.quiz_versions(id),
  user_id uuid not null,
  attempt_no integer not null,
  status text not null default 'in_progress' check (status in ('in_progress','submitted','auto_submitted')),
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  submitted_at timestamptz,
  last_saved_at timestamptz,
  snapshot jsonb not null,
  answers jsonb not null default '{}'::jsonb,
  graded jsonb,
  score numeric,
  max_score numeric not null,
  unique (quiz_id, user_id, attempt_no)
);
create unique index quiz_attempts_one_open on public.quiz_attempts(quiz_id, user_id) where status = 'in_progress';
create index quiz_attempts_deadline on public.quiz_attempts(quiz_id, deadline_at) where status = 'in_progress';
create table public.attempt_events (
  id bigint generated always as identity primary key,
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  user_id uuid not null,
  kind text not null check (kind in ('hidden','visible','blur','focus','reconnect','warning_5','warning_1','autosave_failed')),
  client_at timestamptz,
  detail text check (length(detail) <= 300),
  occurred_at timestamptz not null default now()
);
create index attempt_events_attempt on public.attempt_events(attempt_id);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  instructions text not null default '' check (length(instructions) <= 10000),
  opens_at timestamptz,
  due_at timestamptz not null,
  allow_late boolean not null default false,
  late_until timestamptz,
  max_files integer not null default 3 check (max_files between 0 and 10),
  rubric jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft','published','closed')),
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (late_until is null or late_until > due_at),
  check (opens_at is null or due_at > opens_at)
);
create table public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  user_id uuid not null,
  body text not null default '' check (length(body) <= 20000),
  files jsonb not null default '[]'::jsonb,
  submitted_at timestamptz not null default now(),
  is_late boolean not null default false,
  status text not null default 'submitted' check (status in ('submitted','graded')),
  rubric_scores jsonb,
  score numeric,
  feedback text check (length(feedback) <= 10000),
  graded_by uuid,
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, user_id)
);

grant select, insert, update, delete on public.question_categories, public.learning_outcomes, public.questions, public.quizzes, public.assignments to authenticated;
grant select on public.quiz_versions, public.quiz_attempts, public.attempt_events, public.assignment_submissions to authenticated;
grant all on public.question_categories, public.learning_outcomes, public.questions, public.quizzes, public.quiz_versions,
  public.quiz_attempts, public.attempt_events, public.assignments, public.assignment_submissions to service_role;

alter table public.question_categories enable row level security;
alter table public.learning_outcomes enable row level security;
alter table public.questions enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_versions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.attempt_events enable row level security;
alter table public.assignments enable row level security;
alter table public.assignment_submissions enable row level security;

create or replace function public.quiz_course(_quiz uuid) returns uuid language sql stable security definer set search_path = public as $$
  select course_id from public.quizzes where id = _quiz $$;
create or replace function public.assignment_course(_a uuid) returns uuid language sql stable security definer set search_path = public as $$
  select course_id from public.assignments where id = _a $$;

create policy "qcat teach" on public.question_categories for all to authenticated
  using (public.can_teach_course(auth.uid(), course_id)) with check (public.can_teach_course(auth.uid(), course_id));
create policy "outcome teach" on public.learning_outcomes for all to authenticated
  using (public.can_teach_course(auth.uid(), course_id)) with check (public.can_teach_course(auth.uid(), course_id));
create policy "question teach" on public.questions for all to authenticated
  using (public.can_teach_course(auth.uid(), course_id)) with check (public.can_teach_course(auth.uid(), course_id));

create policy "quiz read" on public.quizzes for select to authenticated
  using (public.can_teach_course(auth.uid(), course_id) or (status <> 'draft' and public.can_view_course(auth.uid(), course_id)));
create policy "quiz teach insert" on public.quizzes for insert to authenticated with check (public.can_teach_course(auth.uid(), course_id));
create policy "quiz teach update" on public.quizzes for update to authenticated
  using (public.can_teach_course(auth.uid(), course_id)) with check (public.can_teach_course(auth.uid(), course_id));
create policy "quiz teach delete" on public.quizzes for delete to authenticated
  using (public.can_teach_course(auth.uid(), course_id) and not exists (select 1 from public.quiz_attempts a where a.quiz_id = quizzes.id));
create policy "quiz version teach read" on public.quiz_versions for select to authenticated
  using (public.can_teach_course(auth.uid(), public.quiz_course(quiz_id)));
create policy "attempt teach read" on public.quiz_attempts for select to authenticated
  using (public.can_teach_course(auth.uid(), public.quiz_course(quiz_id)));
create policy "attempt event teach read" on public.attempt_events for select to authenticated
  using (exists (select 1 from public.quiz_attempts a where a.id = attempt_id and public.can_teach_course(auth.uid(), public.quiz_course(a.quiz_id))));

create policy "assignment read" on public.assignments for select to authenticated
  using (public.can_teach_course(auth.uid(), course_id) or (status <> 'draft' and public.can_view_course(auth.uid(), course_id)));
create policy "assignment teach insert" on public.assignments for insert to authenticated with check (public.can_teach_course(auth.uid(), course_id));
create policy "assignment teach update" on public.assignments for update to authenticated
  using (public.can_teach_course(auth.uid(), course_id)) with check (public.can_teach_course(auth.uid(), course_id));
create policy "assignment teach delete" on public.assignments for delete to authenticated
  using (public.can_teach_course(auth.uid(), course_id) and not exists (select 1 from public.assignment_submissions s where s.assignment_id = assignments.id));
create policy "submission read" on public.assignment_submissions for select to authenticated
  using (user_id = auth.uid() or public.can_teach_course(auth.uid(), public.assignment_course(assignment_id)));

create or replace function public.validate_question() returns trigger language plpgsql set search_path = public as $$
declare v_ids text[]; v_n int; v_l text[]; v_r text[]; k text;
begin
  if new.category_id is not null and not exists (select 1 from public.question_categories where id = new.category_id and course_id = new.course_id) then raise exception 'invalid_category'; end if;
  if new.outcome_id is not null and not exists (select 1 from public.learning_outcomes where id = new.outcome_id and course_id = new.course_id) then raise exception 'invalid_outcome'; end if;
  if new.kind = 'mcq' then
    if jsonb_typeof(new.content->'choices') is distinct from 'array' or jsonb_array_length(new.content->'choices') not between 2 and 10 then raise exception 'invalid_choices'; end if;
    select array_agg(c->>'id') into v_ids from jsonb_array_elements(new.content->'choices') c where coalesce(btrim(c->>'text'),'') <> '' and coalesce(c->>'id','') <> '';
    if coalesce(array_length(v_ids,1),0) <> jsonb_array_length(new.content->'choices') or (select count(distinct x) from unnest(v_ids) x) <> array_length(v_ids,1) then raise exception 'invalid_choices'; end if;
    if jsonb_typeof(new.answer_key->'correct') is distinct from 'array' or jsonb_array_length(new.answer_key->'correct') < 1
       or exists (select 1 from jsonb_array_elements_text(new.answer_key->'correct') x where not (x = any(v_ids))) then raise exception 'invalid_answer_key'; end if;
  elsif new.kind = 'tf' then
    if jsonb_typeof(new.answer_key->'value') is distinct from 'boolean' then raise exception 'invalid_answer_key'; end if;
    new.content := '{}'::jsonb;
  elsif new.kind = 'short' then
    if jsonb_typeof(new.answer_key->'accepted') is distinct from 'array' or jsonb_array_length(new.answer_key->'accepted') not between 1 and 20
       or exists (select 1 from jsonb_array_elements_text(new.answer_key->'accepted') x where btrim(x) = '') then raise exception 'invalid_answer_key'; end if;
    new.content := '{}'::jsonb;
  elsif new.kind = 'fill' then
    v_n := (length(new.prompt) - length(replace(new.prompt, '[___]', ''))) / 5;
    if v_n < 1 or jsonb_typeof(new.answer_key->'blanks') is distinct from 'array' or jsonb_array_length(new.answer_key->'blanks') <> v_n then raise exception 'invalid_blanks'; end if;
    if exists (select 1 from jsonb_array_elements(new.answer_key->'blanks') b where jsonb_typeof(b) <> 'array' or jsonb_array_length(b) < 1
               or exists (select 1 from jsonb_array_elements_text(b) x where btrim(x) = '')) then raise exception 'invalid_blanks'; end if;
    new.content := '{}'::jsonb;
  elsif new.kind = 'matching' then
    if jsonb_typeof(new.content->'left') is distinct from 'array' or jsonb_typeof(new.content->'right') is distinct from 'array' then raise exception 'invalid_matching'; end if;
    select array_agg(c->>'id') into v_l from jsonb_array_elements(new.content->'left') c where coalesce(btrim(c->>'text'),'') <> '' and coalesce(c->>'id','') <> '';
    select array_agg(c->>'id') into v_r from jsonb_array_elements(new.content->'right') c where coalesce(btrim(c->>'text'),'') <> '' and coalesce(c->>'id','') <> '';
    if coalesce(array_length(v_l,1),0) not between 2 and 10 or coalesce(array_length(v_r,1),0) < array_length(v_l,1)
       or array_length(v_l,1) <> jsonb_array_length(new.content->'left') or array_length(v_r,1) <> jsonb_array_length(new.content->'right') then raise exception 'invalid_matching'; end if;
    if jsonb_typeof(new.answer_key->'pairs') is distinct from 'object' then raise exception 'invalid_answer_key'; end if;
    foreach k in array v_l loop
      if (new.answer_key->'pairs'->>k) is null or not ((new.answer_key->'pairs'->>k) = any(v_r)) then raise exception 'invalid_answer_key'; end if;
    end loop;
  end if;
  if tg_op = 'UPDATE' then
    if new.course_id <> old.course_id then raise exception 'immutable_course'; end if;
    if (new.prompt, new.content, new.answer_key, new.points, new.kind, new.partial_credit) is distinct from (old.prompt, old.content, old.answer_key, old.points, old.kind, old.partial_credit) then
      new.revision := old.revision + 1;
    else new.revision := old.revision; end if;
  else new.revision := 1; end if;
  return new;
end $$;
create trigger validate_question before insert or update on public.questions for each row execute function public.validate_question();

create or replace function public.validate_assignment() returns trigger language plpgsql set search_path = public as $$
begin
  if jsonb_typeof(new.rubric) <> 'array' or jsonb_array_length(new.rubric) > 20 then raise exception 'invalid_rubric'; end if;
  if exists (select 1 from jsonb_array_elements(new.rubric) r where coalesce(btrim(r->>'id'),'') = '' or coalesce(btrim(r->>'criterion'),'') = ''
             or jsonb_typeof(r->'max_points') is distinct from 'number' or (r->>'max_points')::numeric <= 0 or (r->>'max_points')::numeric > 1000) then raise exception 'invalid_rubric'; end if;
  if (select count(distinct r->>'id') from jsonb_array_elements(new.rubric) r) <> jsonb_array_length(new.rubric) then raise exception 'invalid_rubric'; end if;
  if tg_op = 'UPDATE' and new.course_id <> old.course_id then raise exception 'immutable_course'; end if;
  if tg_op = 'UPDATE' and new.rubric is distinct from old.rubric and exists (select 1 from public.assignment_submissions s where s.assignment_id = new.id and s.status = 'graded') then
    raise exception 'rubric_locked_after_grading'; end if;
  return new;
end $$;
create trigger validate_assignment before insert or update on public.assignments for each row execute function public.validate_assignment();

create or replace function public.guard_quiz() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.course_id <> old.course_id then raise exception 'immutable_course'; end if;
  if new.status = 'published' and new.current_version is null then raise exception 'publish_version_first'; end if;
  if tg_op = 'UPDATE' and new.current_version is distinct from old.current_version
     and not exists (select 1 from public.quiz_versions v where v.quiz_id = new.id and v.version = new.current_version) then raise exception 'invalid_version'; end if;
  return new;
end $$;
create trigger guard_quiz before insert or update on public.quizzes for each row execute function public.guard_quiz();

create trigger touch_questions before update on public.questions for each row execute function public.touch_updated_at();
create trigger touch_quizzes before update on public.quizzes for each row execute function public.touch_updated_at();
create trigger touch_assignments before update on public.assignments for each row execute function public.touch_updated_at();
create trigger touch_submissions before update on public.assignment_submissions for each row execute function public.touch_updated_at();
create trigger audit_questions after insert or update or delete on public.questions for each row execute function public.audit_row();
create trigger audit_quizzes after insert or update or delete on public.quizzes for each row execute function public.audit_row();
create trigger audit_quiz_versions after insert on public.quiz_versions for each row execute function public.audit_row();
create trigger audit_assignments after insert or update or delete on public.assignments for each row execute function public.audit_row();
create trigger audit_submissions after insert or update on public.assignment_submissions for each row execute function public.audit_row();

create or replace function public.can_take_course(_uid uuid, _course uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and public.has_course_role(_uid, _course, 'learner')
     and not public.has_course_role(_uid, _course, 'observer') and not public.is_observer_only(_uid)
     and public.course_access_active(_uid, _course)
$$;

create or replace function public.blueprint_pick(_course uuid, _blueprint jsonb) returns uuid[] language plpgsql volatile security definer set search_path = public as $$
declare r jsonb; v_pick uuid[] := '{}'; v_got uuid[]; v_cnt int;
begin
  for r in select x from jsonb_array_elements(_blueprint) x
           order by ((x->>'category_id') is not null)::int + ((x->>'difficulty') is not null)::int + ((x->>'outcome_id') is not null)::int desc loop
    v_cnt := (r->>'count')::int;
    select coalesce(array_agg(id), '{}') into v_got from (
      select q.id from public.questions q
      where q.course_id = _course and q.is_active and not (q.id = any(v_pick))
        and (r->>'category_id' is null or q.category_id = (r->>'category_id')::uuid)
        and (r->>'difficulty' is null or q.difficulty = r->>'difficulty')
        and (r->>'outcome_id' is null or q.outcome_id = (r->>'outcome_id')::uuid)
      order by random() limit v_cnt) s;
    if coalesce(array_length(v_got,1),0) < v_cnt then raise exception 'pool_exhausted'; end if;
    v_pick := v_pick || v_got;
  end loop;
  return v_pick;
end $$;
revoke execute on function public.blueprint_pick(uuid, jsonb) from public, anon, authenticated;

create or replace function public.publish_quiz_version(_quiz uuid, _blueprint jsonb) returns integer language plpgsql security definer set search_path = public as $$
declare qz public.quizzes; v_total int; v_ver int; r jsonb; i int;
begin
  select * into qz from public.quizzes where id = _quiz for update;
  if qz.id is null or not public.can_teach_course(auth.uid(), qz.course_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(_blueprint) is distinct from 'array' or jsonb_array_length(_blueprint) not between 1 and 30 then raise exception 'invalid_blueprint'; end if;
  for r in select x from jsonb_array_elements(_blueprint) x loop
    if jsonb_typeof(r->'count') is distinct from 'number' or (r->>'count')::int < 1 then raise exception 'invalid_blueprint'; end if;
    if r->>'difficulty' is not null and r->>'difficulty' not in ('easy','medium','hard') then raise exception 'invalid_blueprint'; end if;
    if r->>'category_id' is not null and not exists (select 1 from public.question_categories where id = (r->>'category_id')::uuid and course_id = qz.course_id) then raise exception 'invalid_blueprint'; end if;
    if r->>'outcome_id' is not null and not exists (select 1 from public.learning_outcomes where id = (r->>'outcome_id')::uuid and course_id = qz.course_id) then raise exception 'invalid_blueprint'; end if;
  end loop;
  select sum((x->>'count')::int) into v_total from jsonb_array_elements(_blueprint) x;
  if v_total > 200 then raise exception 'invalid_blueprint'; end if;
  for i in 1..5 loop perform public.blueprint_pick(qz.course_id, _blueprint); end loop;
  select coalesce(max(version), 0) + 1 into v_ver from public.quiz_versions where quiz_id = _quiz;
  insert into public.quiz_versions(quiz_id, version, blueprint, total_questions) values (_quiz, v_ver, _blueprint, v_total);
  update public.quizzes set current_version = v_ver where id = _quiz;
  return v_ver;
end $$;

create or replace function public.grade_question(q jsonb, a jsonb) returns numeric language plpgsql immutable set search_path = public as $$
declare pts numeric := (q->>'points')::numeric; partial boolean := coalesce((q->>'partial')::boolean, true);
  n int; ok int := 0; i int; norm text; k text;
begin
  if a is null or a = 'null'::jsonb then return 0; end if;
  case q->>'kind'
  when 'mcq' then
    if jsonb_typeof(a->'choice') is distinct from 'array' then return 0; end if;
    if (select coalesce(array_agg(x order by x), '{}') from jsonb_array_elements_text(a->'choice') x)
       = (select array_agg(x order by x) from jsonb_array_elements_text(q->'key'->'correct') x) then return pts; end if;
    return 0;
  when 'tf' then
    return case when jsonb_typeof(a->'value') = 'boolean' and (a->'value') = (q->'key'->'value') then pts else 0 end;
  when 'short' then
    norm := lower(btrim(regexp_replace(coalesce(a->>'text',''), '\s+', ' ', 'g')));
    if norm <> '' and exists (select 1 from jsonb_array_elements_text(q->'key'->'accepted') x where lower(btrim(regexp_replace(x, '\s+', ' ', 'g'))) = norm) then return pts; end if;
    return 0;
  when 'fill' then
    n := jsonb_array_length(q->'key'->'blanks');
    for i in 0..n-1 loop
      norm := lower(btrim(regexp_replace(coalesce(a->'blanks'->>i,''), '\s+', ' ', 'g')));
      if norm <> '' and exists (select 1 from jsonb_array_elements_text(q->'key'->'blanks'->i) x where lower(btrim(regexp_replace(x, '\s+', ' ', 'g'))) = norm) then ok := ok + 1; end if;
    end loop;
    if partial then return round(pts * ok / n, 4); end if;
    return case when ok = n then pts else 0 end;
  when 'matching' then
    n := 0;
    for k in select jsonb_object_keys(q->'key'->'pairs') loop
      n := n + 1;
      if (a->'pairs'->>k) is not null and (a->'pairs'->>k) = (q->'key'->'pairs'->>k) then ok := ok + 1; end if;
    end loop;
    if partial then return round(pts * ok / n, 4); end if;
    return case when ok = n then pts else 0 end;
  else return 0;
  end case;
end $$;

create or replace function public.finalize_attempt(_attempt uuid, _auto boolean) returns void language plpgsql security definer set search_path = public as $$
declare at public.quiz_attempts; v_graded jsonb := '{}'::jsonb; v_score numeric := 0; q jsonb; g numeric;
begin
  select * into at from public.quiz_attempts where id = _attempt for update;
  if at.status <> 'in_progress' then return; end if;
  for q in select x from jsonb_array_elements(at.snapshot->'questions') x loop
    g := public.grade_question(q, at.answers->(q->>'qid'));
    v_graded := v_graded || jsonb_build_object(q->>'qid', g);
    v_score := v_score + g;
  end loop;
  update public.quiz_attempts set status = case when _auto then 'auto_submitted' else 'submitted' end,
    submitted_at = case when _auto then least(now(), deadline_at) else now() end, graded = v_graded, score = v_score
  where id = _attempt;
end $$;
revoke execute on function public.finalize_attempt(uuid, boolean) from public, anon, authenticated;

create or replace function public.finalize_expired_quiz(_quiz uuid) returns integer language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from public.quiz_attempts where quiz_id = _quiz and status = 'in_progress' and deadline_at + interval '30 seconds' < now() loop
    perform public.finalize_attempt(r.id, true); n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.finalize_expired_quiz(uuid) from public, anon, authenticated;

create or replace function public.quiz_released(qz public.quizzes, _what text) returns boolean language sql stable set search_path = public as $$
  select case (case when _what = 'score' then qz.score_release else qz.key_release end)
    when 'after_submit' then true
    when 'after_close' then qz.closes_at is not null and now() > qz.closes_at
    when 'manual' then qz.released_at is not null and qz.released_at <= now()
    else false end
$$;

create or replace function public.start_attempt(_quiz uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); qz public.quizzes; ver public.quiz_versions; v_open public.quiz_attempts; v_n int; v_ids uuid[];
  v_qs jsonb := '[]'::jsonb; v_max numeric := 0; q public.questions; v_content jsonb; v_order jsonb; v_id uuid;
begin
  select * into qz from public.quizzes where id = _quiz for update;
  if qz.id is null or qz.status = 'draft' then raise exception 'not_found'; end if;
  if not public.can_take_course(uid, qz.course_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_open from public.quiz_attempts where quiz_id = _quiz and user_id = uid and status = 'in_progress';
  if v_open.id is not null then
    if now() <= v_open.deadline_at + interval '30 seconds' then return v_open.id; end if;
    perform public.finalize_attempt(v_open.id, true);
  end if;
  if qz.status <> 'published' then raise exception 'quiz_closed'; end if;
  if qz.opens_at is not null and now() < qz.opens_at then raise exception 'quiz_not_open'; end if;
  if qz.closes_at is not null and now() >= qz.closes_at then raise exception 'quiz_closed'; end if;
  select count(*) into v_n from public.quiz_attempts where quiz_id = _quiz and user_id = uid;
  if v_n >= qz.max_attempts then raise exception 'attempt_limit'; end if;
  select * into ver from public.quiz_versions where quiz_id = _quiz and version = qz.current_version;
  v_ids := public.blueprint_pick(qz.course_id, ver.blueprint);
  for q in select * from public.questions where id = any(v_ids)
           order by case when qz.shuffle_questions then random() else array_position(v_ids, id)::double precision end loop
    v_content := q.content; v_order := null;
    if q.kind = 'mcq' then
      select jsonb_agg(c order by case when qz.shuffle_choices then random() else o::double precision end) into v_content
        from jsonb_array_elements(q.content->'choices') with ordinality t(c, o);
      v_content := jsonb_build_object('choices', v_content);
      select jsonb_agg(c->>'id') into v_order from jsonb_array_elements(v_content->'choices') c;
    elsif q.kind = 'matching' then
      select jsonb_agg(c order by random()) into v_order from jsonb_array_elements(q.content->'right') c;
      v_content := jsonb_build_object('left', q.content->'left', 'right', v_order);
      select jsonb_agg(c->>'id') into v_order from jsonb_array_elements(v_content->'right') c;
    end if;
    v_qs := v_qs || jsonb_build_array(jsonb_build_object(
      'qid', q.id, 'rev', q.revision, 'kind', q.kind, 'prompt', q.prompt, 'content', v_content, 'choice_order', v_order,
      'key', q.answer_key, 'explanation', q.explanation, 'points', q.points, 'partial', q.partial_credit,
      'rule', case when q.kind in ('fill','matching') and q.partial_credit then 'partial_per_part' when q.kind = 'mcq' then 'exact_set' when q.kind = 'short' then 'normalized_text' else 'exact' end,
      'category_id', q.category_id, 'outcome_id', q.outcome_id, 'difficulty', q.difficulty));
    v_max := v_max + q.points;
  end loop;
  insert into public.quiz_attempts(quiz_id, version_id, user_id, attempt_no, deadline_at, snapshot, max_score)
  values (_quiz, ver.id, uid, v_n + 1,
          least(now() + make_interval(mins => qz.time_limit_minutes), coalesce(qz.closes_at, 'infinity'::timestamptz)),
          jsonb_build_object('version', ver.version, 'questions', v_qs), v_max)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.attempt_state(_attempt uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare at public.quiz_attempts; qz public.quizzes; v_score boolean; v_key boolean; v_qs jsonb;
begin
  select * into at from public.quiz_attempts where id = _attempt;
  if at.id is null or at.user_id <> auth.uid() then raise exception 'not_found'; end if;
  if at.status = 'in_progress' and now() > at.deadline_at + interval '30 seconds' then
    perform public.finalize_attempt(at.id, true);
    select * into at from public.quiz_attempts where id = _attempt;
  end if;
  select * into qz from public.quizzes where id = at.quiz_id;
  v_score := at.status <> 'in_progress' and public.quiz_released(qz, 'score');
  v_key := at.status <> 'in_progress' and v_score and public.quiz_released(qz, 'key');
  select jsonb_agg(jsonb_build_object('qid', x->>'qid', 'kind', x->>'kind', 'prompt', x->>'prompt', 'content', x->'content', 'points', (x->>'points')::numeric)
    || case when v_score then jsonb_build_object('earned', at.graded->(x->>'qid')) else '{}'::jsonb end
    || case when v_key then jsonb_build_object('key', x->'key', 'explanation', x->>'explanation') else '{}'::jsonb end
    order by o) into v_qs
  from jsonb_array_elements(at.snapshot->'questions') with ordinality t(x, o);
  return jsonb_build_object('id', at.id, 'quiz_id', at.quiz_id, 'title', qz.title, 'status', at.status, 'attempt_no', at.attempt_no,
    'started_at', at.started_at, 'deadline_at', at.deadline_at, 'submitted_at', at.submitted_at, 'server_now', now(),
    'last_saved_at', at.last_saved_at, 'answers', at.answers, 'questions', coalesce(v_qs, '[]'::jsonb),
    'score', case when v_score then at.score end, 'max_score', at.max_score, 'score_released', v_score, 'key_released', v_key);
end $$;

create or replace function public.save_answers(_attempt uuid, _answers jsonb, _final boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare at public.quiz_attempts; k text;
begin
  select * into at from public.quiz_attempts where id = _attempt for update;
  if at.id is null or at.user_id <> auth.uid() then raise exception 'not_found'; end if;
  if at.status <> 'in_progress' then raise exception 'attempt_closed'; end if;
  if now() > at.deadline_at + interval '30 seconds' then
    perform public.finalize_attempt(at.id, true);
    return jsonb_build_object('status', 'auto_submitted', 'server_now', now());
  end if;
  if jsonb_typeof(_answers) is distinct from 'object' or length(_answers::text) > 200000 then raise exception 'invalid_answers'; end if;
  for k in select jsonb_object_keys(_answers) loop
    if not exists (select 1 from jsonb_array_elements(at.snapshot->'questions') x where x->>'qid' = k) then raise exception 'invalid_answers'; end if;
  end loop;
  update public.quiz_attempts set answers = _answers, last_saved_at = now() where id = _attempt;
  if _final then perform public.finalize_attempt(_attempt, false); end if;
  return jsonb_build_object('status', case when _final then 'submitted' else 'in_progress' end, 'saved_at', now(), 'server_now', now(), 'deadline_at', at.deadline_at);
end $$;

create or replace function public.log_attempt_event(_attempt uuid, _kind text, _client_at timestamptz, _detail text) returns void language plpgsql security definer set search_path = public as $$
declare at public.quiz_attempts;
begin
  select * into at from public.quiz_attempts where id = _attempt;
  if at.id is null or at.user_id <> auth.uid() then raise exception 'not_found'; end if;
  if (select count(*) from public.attempt_events where attempt_id = _attempt) >= 500 then return; end if;
  insert into public.attempt_events(attempt_id, user_id, kind, client_at, detail) values (_attempt, auth.uid(), _kind, _client_at, left(_detail, 300));
end $$;

create or replace function public.my_quiz_attempts(_quiz uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare qz public.quizzes;
begin
  select * into qz from public.quizzes where id = _quiz;
  if qz.id is null or not public.can_view_course(auth.uid(), qz.course_id) then raise exception 'not_found'; end if;
  perform public.finalize_attempt(a.id, true) from public.quiz_attempts a
    where a.quiz_id = _quiz and a.user_id = auth.uid() and a.status = 'in_progress' and now() > a.deadline_at + interval '30 seconds';
  return jsonb_build_object('can_take', public.can_take_course(auth.uid(), qz.course_id), 'server_now', now(),
    'attempts', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'attempt_no', a.attempt_no, 'status', a.status, 'started_at', a.started_at,
       'deadline_at', a.deadline_at, 'submitted_at', a.submitted_at, 'max_score', a.max_score,
       'score', case when a.status <> 'in_progress' and public.quiz_released(qz, 'score') then a.score end) order by a.attempt_no)
     from public.quiz_attempts a where a.quiz_id = _quiz and a.user_id = auth.uid()), '[]'::jsonb));
end $$;

create or replace function public.quiz_results(_quiz uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare qz public.quizzes;
begin
  select * into qz from public.quizzes where id = _quiz;
  if qz.id is null or not public.can_teach_course(auth.uid(), qz.course_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.finalize_expired_quiz(_quiz);
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'email', p.email, 'full_name', p.full_name,
     'attempt_no', a.attempt_no, 'status', a.status, 'score', a.score, 'max_score', a.max_score, 'started_at', a.started_at, 'submitted_at', a.submitted_at,
     'version', a.snapshot->'version',
     'hidden_count', (select count(*) from public.attempt_events e where e.attempt_id = a.id and e.kind = 'hidden'),
     'event_count', (select count(*) from public.attempt_events e where e.attempt_id = a.id)) order by a.started_at desc)
   from public.quiz_attempts a left join public.profiles p on p.id = a.user_id where a.quiz_id = _quiz), '[]'::jsonb);
end $$;

create or replace function public.item_analysis(_quiz uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare qz public.quizzes;
begin
  select * into qz from public.quizzes where id = _quiz;
  if qz.id is null or not public.can_teach_course(auth.uid(), qz.course_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.finalize_expired_quiz(_quiz);
  return jsonb_build_object(
    'formula', jsonb_build_object('difficulty', 'p = Σ(earned_i / points_i) / n', 'discrimination', 'D = p_upper − p_lower (upper/lower 27% by total score %)',
                                  'sample', 'first finalized attempt per learner', 'min_n_difficulty', 10, 'min_n_discrimination', 20),
    'items', coalesce((
    with scored as (
      select x->>'qid' as qid, (x->>'rev')::int as rev, left(x->>'prompt', 120) as prompt, x->>'kind' as kind,
             (a.graded->>(x->>'qid'))::numeric / (x->>'points')::numeric as frac, a.score / nullif(a.max_score, 0) as total_pct
      from public.quiz_attempts a cross join lateral jsonb_array_elements(a.snapshot->'questions') x
      where a.quiz_id = _quiz and a.attempt_no = 1 and a.status <> 'in_progress' and a.graded is not null
    ), ranked as (
      select *, count(*) over (partition by qid, rev) as n,
             row_number() over (partition by qid, rev order by total_pct desc, random()) as rk_hi,
             row_number() over (partition by qid, rev order by total_pct asc, random()) as rk_lo
      from scored
    ), agg as (
      select qid, rev, min(prompt) as prompt, min(kind) as kind, max(n)::int as n, floor(max(n) * 0.27)::int as g, avg(frac) as p,
             avg(frac) filter (where rk_hi <= floor(n * 0.27)) as p_hi, avg(frac) filter (where rk_lo <= floor(n * 0.27)) as p_lo
      from ranked group by qid, rev
    )
    select jsonb_agg(jsonb_build_object('qid', qid, 'revision', rev, 'prompt', prompt, 'kind', kind, 'n', n, 'group_size', g,
      'difficulty', case when n >= 10 then round(p, 3) end, 'difficulty_status', case when n >= 10 then 'ok' else 'insufficient' end,
      'discrimination', case when n >= 20 then round(p_hi - p_lo, 3) end, 'discrimination_status', case when n >= 20 then 'ok' else 'insufficient' end)
      order by prompt) from agg), '[]'::jsonb));
end $$;

create or replace function public.submit_assignment(_assignment uuid, _body text, _files jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); asg public.assignments; v_late boolean; v_id uuid; f jsonb; v_existing public.assignment_submissions;
begin
  select * into asg from public.assignments where id = _assignment;
  if asg.id is null or asg.status = 'draft' then raise exception 'not_found'; end if;
  if not public.can_take_course(uid, asg.course_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if asg.status = 'closed' then raise exception 'assignment_closed'; end if;
  if asg.opens_at is not null and now() < asg.opens_at then raise exception 'assignment_not_open'; end if;
  v_late := now() > asg.due_at;
  if v_late and (not asg.allow_late or (asg.late_until is not null and now() > asg.late_until)) then raise exception 'deadline_passed'; end if;
  if jsonb_typeof(_files) is distinct from 'array' or jsonb_array_length(_files) > asg.max_files then raise exception 'too_many_files'; end if;
  if coalesce(btrim(_body), '') = '' and jsonb_array_length(_files) = 0 then raise exception 'empty_submission'; end if;
  for f in select x from jsonb_array_elements(_files) x loop
    if (f->>'path') not like _assignment::text || '/' || uid::text || '/%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'assignment-files' and o.name = f->>'path') then raise exception 'invalid_file'; end if;
  end loop;
  select * into v_existing from public.assignment_submissions where assignment_id = _assignment and user_id = uid for update;
  if v_existing.status = 'graded' then raise exception 'already_graded'; end if;
  insert into public.assignment_submissions(assignment_id, user_id, body, files, submitted_at, is_late)
  values (_assignment, uid, coalesce(_body, ''), _files, now(), v_late)
  on conflict (assignment_id, user_id) do update set body = excluded.body, files = excluded.files, submitted_at = now(), is_late = excluded.is_late
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.grade_submission(_submission uuid, _scores jsonb, _feedback text) returns numeric language plpgsql security definer set search_path = public as $$
declare s public.assignment_submissions; asg public.assignments; r jsonb; v numeric; v_total numeric := 0;
begin
  select * into s from public.assignment_submissions where id = _submission for update;
  if s.id is null then raise exception 'not_found'; end if;
  select * into asg from public.assignments where id = s.assignment_id;
  if not public.can_teach_course(auth.uid(), asg.course_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if s.user_id = auth.uid() then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(_scores) is distinct from 'object' or jsonb_array_length(asg.rubric) = 0 then raise exception 'invalid_scores'; end if;
  for r in select x from jsonb_array_elements(asg.rubric) x loop
    if jsonb_typeof(_scores->(r->>'id')) is distinct from 'number' then raise exception 'invalid_scores'; end if;
    v := (_scores->>(r->>'id'))::numeric;
    if v < 0 or v > (r->>'max_points')::numeric then raise exception 'invalid_scores'; end if;
    v_total := v_total + v;
  end loop;
  update public.assignment_submissions set status = 'graded', rubric_scores = _scores, score = v_total, feedback = left(coalesce(_feedback, ''), 10000),
    graded_by = auth.uid(), graded_at = now() where id = _submission;
  return v_total;
end $$;

create or replace function public.can_access_assignment_file(_uid uuid, _path text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.assignments a
    where a.id::text = split_part(_path, '/', 1)
      and (public.can_teach_course(_uid, a.course_id) or (split_part(_path, '/', 2) = _uid::text)))
$$;
create policy "assignment files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'assignment-files' and split_part(name, '/', 2) = auth.uid()::text
    and exists (select 1 from public.assignments a where a.id::text = split_part(name, '/', 1) and a.status = 'published' and public.can_take_course(auth.uid(), a.course_id)));
create policy "assignment files read" on storage.objects for select to authenticated
  using (bucket_id = 'assignment-files' and public.can_access_assignment_file(auth.uid(), name));

revoke execute on function public.start_attempt(uuid), public.attempt_state(uuid), public.save_answers(uuid, jsonb, boolean),
  public.log_attempt_event(uuid, text, timestamptz, text), public.my_quiz_attempts(uuid), public.quiz_results(uuid), public.item_analysis(uuid),
  public.publish_quiz_version(uuid, jsonb), public.submit_assignment(uuid, text, jsonb), public.grade_submission(uuid, jsonb, text) from public, anon;
grant execute on function public.start_attempt(uuid), public.attempt_state(uuid), public.save_answers(uuid, jsonb, boolean),
  public.log_attempt_event(uuid, text, timestamptz, text), public.my_quiz_attempts(uuid), public.quiz_results(uuid), public.item_analysis(uuid),
  public.publish_quiz_version(uuid, jsonb), public.submit_assignment(uuid, text, jsonb), public.grade_submission(uuid, jsonb, text) to authenticated;

insert into public.question_categories(id, course_id, name) values
  ('33333333-8000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 'DEMO พื้นฐานวงจร');
insert into public.learning_outcomes(id, course_id, code, description) values
  ('33333333-8100-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 'LO1', 'DEMO อธิบายกฎของโอห์มได้');
insert into public.questions(course_id, category_id, outcome_id, difficulty, kind, prompt, content, answer_key, explanation, is_demo) values
  ('22222222-0000-0000-0000-000000000001','33333333-8000-0000-0000-000000000001','33333333-8100-0000-0000-000000000001','easy','mcq',
   'DEMO: กฎของโอห์มคือข้อใด', '{"choices":[{"id":"a","text":"V = IR"},{"id":"b","text":"P = IV²"},{"id":"c","text":"I = VR"}]}', '{"correct":["a"]}', 'แรงดัน = กระแส × ความต้านทาน', true),
  ('22222222-0000-0000-0000-000000000001','33333333-8000-0000-0000-000000000001','33333333-8100-0000-0000-000000000001','easy','tf',
   'DEMO: หน่วยของความต้านทานคือโอห์ม', '{}', '{"value":true}', '', true),
  ('22222222-0000-0000-0000-000000000001','33333333-8000-0000-0000-000000000001','33333333-8100-0000-0000-000000000001','medium','short',
   'DEMO: สัญลักษณ์ของหน่วยกระแสไฟฟ้าคือ', '{}', '{"accepted":["A","แอมแปร์","ampere"]}', '', true),
  ('22222222-0000-0000-0000-000000000001','33333333-8000-0000-0000-000000000001','33333333-8100-0000-0000-000000000001','medium','fill',
   'DEMO: กำลังไฟฟ้า P = [___] × [___]', '{}', '{"blanks":[["I","V"],["V","I"]]}', '', true),
  ('22222222-0000-0000-0000-000000000001','33333333-8000-0000-0000-000000000001','33333333-8100-0000-0000-000000000001','hard','matching',
   'DEMO: จับคู่ปริมาณกับหน่วย', '{"left":[{"id":"l1","text":"แรงดัน"},{"id":"l2","text":"กระแส"}],"right":[{"id":"r1","text":"โวลต์"},{"id":"r2","text":"แอมแปร์"},{"id":"r3","text":"วัตต์"}]}',
   '{"pairs":{"l1":"r1","l2":"r2"}}', '', true);
insert into public.quizzes(id, course_id, title, description, time_limit_minutes, max_attempts, is_demo)
values ('33333333-8200-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 'DEMO แบบทดสอบท้ายบทที่ 1', 'ข้อมูลตัวอย่าง', 15, 2, true);
insert into public.quiz_versions(quiz_id, version, blueprint, total_questions)
values ('33333333-8200-0000-0000-000000000001', 1, '[{"category_id":null,"difficulty":"easy","outcome_id":null,"count":2},{"category_id":null,"difficulty":null,"outcome_id":null,"count":2}]', 4);
update public.quizzes set current_version = 1, status = 'published' where id = '33333333-8200-0000-0000-000000000001';
insert into public.assignments(course_id, title, instructions, due_at, allow_late, rubric, status, is_demo)
values ('22222222-0000-0000-0000-000000000001', 'DEMO รายงานการทดลองกฎของโอห์ม', 'ส่งรายงาน PDF', now() + interval '30 days', true,
 '[{"id":"c1","criterion":"ความถูกต้อง","description":"ผลการคำนวณ","max_points":6},{"id":"c2","criterion":"การนำเสนอ","description":"กราฟและตาราง","max_points":4}]', 'published', true);