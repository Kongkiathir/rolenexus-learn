-- Module 10: learning events, active-time sessions, analytics KPIs, announcements, forum, chat,
-- notification preferences and scheduled reports.

-- ===== provinces (reference) + optional self-reported province =====
create table public.provinces (
  name_th text primary key,
  region text not null check (region in ('north','northeast','central','east','west','south'))
);
grant select on public.provinces to anon, authenticated;
grant all on public.provinces to service_role;
alter table public.provinces enable row level security;
create policy "provinces read" on public.provinces for select to anon, authenticated using (true);
insert into public.provinces(name_th, region) values
('เชียงราย','north'),('เชียงใหม่','north'),('น่าน','north'),('พะเยา','north'),('แพร่','north'),('แม่ฮ่องสอน','north'),('ลำปาง','north'),('ลำพูน','north'),('อุตรดิตถ์','north'),
('กาฬสินธุ์','northeast'),('ขอนแก่น','northeast'),('ชัยภูมิ','northeast'),('นครพนม','northeast'),('นครราชสีมา','northeast'),('บึงกาฬ','northeast'),('บุรีรัมย์','northeast'),('มหาสารคาม','northeast'),('มุกดาหาร','northeast'),('ยโสธร','northeast'),('ร้อยเอ็ด','northeast'),('เลย','northeast'),('สกลนคร','northeast'),('สุรินทร์','northeast'),('ศรีสะเกษ','northeast'),('หนองคาย','northeast'),('หนองบัวลำภู','northeast'),('อุดรธานี','northeast'),('อุบลราชธานี','northeast'),('อำนาจเจริญ','northeast'),
('กรุงเทพมหานคร','central'),('กำแพงเพชร','central'),('ชัยนาท','central'),('นครนายก','central'),('นครปฐม','central'),('นครสวรรค์','central'),('นนทบุรี','central'),('ปทุมธานี','central'),('พระนครศรีอยุธยา','central'),('พิจิตร','central'),('พิษณุโลก','central'),('เพชรบูรณ์','central'),('ลพบุรี','central'),('สมุทรปราการ','central'),('สมุทรสงคราม','central'),('สมุทรสาคร','central'),('สิงห์บุรี','central'),('สุโขทัย','central'),('สุพรรณบุรี','central'),('สระบุรี','central'),('อ่างทอง','central'),('อุทัยธานี','central'),
('จันทบุรี','east'),('ฉะเชิงเทรา','east'),('ชลบุรี','east'),('ตราด','east'),('ปราจีนบุรี','east'),('ระยอง','east'),('สระแก้ว','east'),
('กาญจนบุรี','west'),('ตาก','west'),('ประจวบคีรีขันธ์','west'),('เพชรบุรี','west'),('ราชบุรี','west'),
('กระบี่','south'),('ชุมพร','south'),('ตรัง','south'),('นครศรีธรรมราช','south'),('นราธิวาส','south'),('ปัตตานี','south'),('พังงา','south'),('พัทลุง','south'),('ภูเก็ต','south'),('ระนอง','south'),('สตูล','south'),('สงขลา','south'),('สุราษฎร์ธานี','south'),('ยะลา','south');

alter table public.profiles add column province text references public.provinces(name_th);

-- ===== learning events & activity =====
create table public.learning_events (
  user_id uuid not null,
  event_id uuid not null,
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  event_type text not null check (event_type in ('lesson_open','video_progress','video_complete','pdf_page','lesson_complete')),
  client_time timestamptz not null,
  server_time timestamptz not null default now(),
  detail jsonb not null default '{}'::jsonb,
  primary key (user_id, event_id)
);
create index on public.learning_events(course_id, server_time);

create table public.learning_sessions (
  id uuid primary key,
  user_id uuid not null,
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  started_at timestamptz not null default now(),
  last_beat_at timestamptz not null default now(),
  active_seconds int not null default 0,
  beats int not null default 0,
  credited_beats int not null default 0
);
create index on public.learning_sessions(user_id, course_id);

create table public.learning_activity_daily (
  user_id uuid not null,
  course_id uuid not null references public.courses(id) on delete cascade,
  day date not null,
  active_seconds int not null default 0,
  events int not null default 0,
  primary key (user_id, course_id, day)
);
create index on public.learning_activity_daily(course_id, day);

create table public.learner_course_activity (
  user_id uuid not null,
  course_id uuid not null references public.courses(id) on delete cascade,
  last_event_at timestamptz,
  last_active_at timestamptz,
  primary key (user_id, course_id)
);

grant select on public.learning_events, public.learning_sessions, public.learning_activity_daily, public.learner_course_activity to authenticated;
grant all on public.learning_events, public.learning_sessions, public.learning_activity_daily, public.learner_course_activity to service_role;
alter table public.learning_events enable row level security;
alter table public.learning_sessions enable row level security;
alter table public.learning_activity_daily enable row level security;
alter table public.learner_course_activity enable row level security;
create policy "le read" on public.learning_events for select to authenticated using (user_id = auth.uid() or public.can_teach_course(auth.uid(), course_id) or public.is_faculty_admin(auth.uid(), public.course_faculty(course_id)));
create policy "ls read" on public.learning_sessions for select to authenticated using (user_id = auth.uid() or public.can_teach_course(auth.uid(), course_id) or public.is_faculty_admin(auth.uid(), public.course_faculty(course_id)));
create policy "lad read" on public.learning_activity_daily for select to authenticated using (user_id = auth.uid() or public.can_teach_course(auth.uid(), course_id) or public.is_faculty_admin(auth.uid(), public.course_faculty(course_id)));
create policy "lca read" on public.learner_course_activity for select to authenticated using (user_id = auth.uid() or public.can_teach_course(auth.uid(), course_id) or public.is_faculty_admin(auth.uid(), public.course_faculty(course_id)));

create or replace function public.lesson_course(_lesson uuid) returns uuid
language sql stable security definer set search_path = public as $$ select course_id from public.lessons where id = _lesson $$;

-- Batch of client events. Idempotent per (user, event_id). Completion rules:
--   video: video_progress with detail.pct >= 90 or video_complete  -> completion (source video)
--   pdf:   pdf_page with detail.page >= detail.pages (last page)     -> completion (source manual)
--   text:  explicit lesson_complete                                   -> completion (source manual)
--   scorm/xapi/live: completion only from their runtimes, never from these events
create or replace function public.record_learning_events(_events jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e jsonb; uid uuid := auth.uid(); v_lesson uuid; v_course uuid; v_kind text; v_time timestamptz; v_id uuid;
  accepted int := 0; dup int := 0; rejected jsonb := '[]'; n int; i int := 0; complete boolean;
begin
  if not public.session_ok(uid) then raise exception 'not_authorized'; end if;
  if jsonb_typeof(_events) <> 'array' or jsonb_array_length(_events) > 100 then raise exception 'invalid_events'; end if;
  for e in select * from jsonb_array_elements(_events) loop
    i := i + 1;
    begin
      v_id := (e->>'event_id')::uuid;
      v_lesson := (e->>'lesson_id')::uuid;
      v_time := (e->>'client_time')::timestamptz;
    exception when others then rejected := rejected || jsonb_build_object('i', i, 'code', 'invalid_format'); continue;
    end;
    if v_id is null or v_lesson is null or v_time is null then rejected := rejected || jsonb_build_object('i', i, 'code', 'invalid_format'); continue; end if;
    if coalesce(e->>'event_type','') not in ('lesson_open','video_progress','video_complete','pdf_page','lesson_complete') then rejected := rejected || jsonb_build_object('i', i, 'code', 'invalid_type'); continue; end if;
    if v_time > now() + interval '5 minutes' or v_time < now() - interval '7 days' then rejected := rejected || jsonb_build_object('i', i, 'code', 'invalid_time'); continue; end if;
    if not public.can_view_lesson(uid, v_lesson) then rejected := rejected || jsonb_build_object('i', i, 'code', 'forbidden'); continue; end if;
    select course_id, kind into v_course, v_kind from public.lessons where id = v_lesson;
    if public.is_observer_only(uid) or public.has_course_role(uid, v_course, 'observer') then rejected := rejected || jsonb_build_object('i', i, 'code', 'observer'); continue; end if;
    insert into public.learning_events(user_id, event_id, course_id, lesson_id, event_type, client_time, detail)
    values (uid, v_id, v_course, v_lesson, e->>'event_type', v_time, coalesce(e->'detail','{}'::jsonb))
    on conflict do nothing;
    get diagnostics n = row_count;
    if n = 0 then dup := dup + 1; continue; end if;
    accepted := accepted + 1;
    insert into public.learning_activity_daily(user_id, course_id, day, events) values (uid, v_course, (now() at time zone 'Asia/Bangkok')::date, 1)
      on conflict (user_id, course_id, day) do update set events = learning_activity_daily.events + 1;
    insert into public.learner_course_activity(user_id, course_id, last_event_at) values (uid, v_course, now())
      on conflict (user_id, course_id) do update set last_event_at = now();
    complete := case
      when v_kind = 'video' then (e->>'event_type' = 'video_complete') or (e->>'event_type' = 'video_progress' and coalesce((e->'detail'->>'pct')::numeric, 0) >= 90)
      when v_kind = 'pdf' then e->>'event_type' = 'pdf_page' and (e->'detail'->>'pages') is not null and (e->'detail'->>'page')::int >= (e->'detail'->>'pages')::int and (e->'detail'->>'pages')::int > 0
      when v_kind = 'text' then e->>'event_type' = 'lesson_complete'
      else false end;
    if complete then
      insert into public.lesson_completions(user_id, lesson_id, source) values (uid, v_lesson, case when v_kind = 'video' then 'video' else 'manual' end) on conflict do nothing;
    end if;
  end loop;
  return jsonb_build_object('accepted', accepted, 'duplicates', dup, 'rejected', rejected);
end $$;

-- Heartbeat every ~30 s. Credit = elapsed since last beat, capped at 60 s, ONLY when the tab is visible,
-- the learner interacted (or media played) within the idle timeout (5 min, measured client-side),
-- and the previous beat is at most 90 s old. An open but idle/hidden tab earns nothing.
create or replace function public.learning_heartbeat(_session uuid, _lesson uuid, _visible boolean, _active boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); s public.learning_sessions; gap numeric; credit int := 0; v_course uuid;
begin
  if not public.session_ok(uid) then raise exception 'not_authorized'; end if;
  if not public.can_view_lesson(uid, _lesson) then raise exception 'forbidden'; end if;
  v_course := public.lesson_course(_lesson);
  if public.is_observer_only(uid) or public.has_course_role(uid, v_course, 'observer') then return jsonb_build_object('counted', 0, 'reason', 'observer'); end if;
  select * into s from public.learning_sessions where id = _session for update;
  if s.id is null then
    insert into public.learning_sessions(id, user_id, course_id, lesson_id) values (_session, uid, v_course, _lesson);
    return jsonb_build_object('counted', 0, 'active_seconds', 0, 'reason', 'started');
  end if;
  if s.user_id <> uid or s.course_id <> v_course then raise exception 'forbidden'; end if;
  gap := extract(epoch from now() - s.last_beat_at);
  if gap < 10 then return jsonb_build_object('counted', 0, 'active_seconds', s.active_seconds, 'reason', 'too_soon'); end if;
  if _visible and _active and gap <= 90 then credit := least(gap, 60)::int; end if;
  update public.learning_sessions set last_beat_at = now(), beats = beats + 1, lesson_id = _lesson,
    active_seconds = active_seconds + credit, credited_beats = credited_beats + (credit > 0)::int
  where id = _session returning * into s;
  if credit > 0 then
    insert into public.learning_activity_daily(user_id, course_id, day, active_seconds) values (uid, v_course, (now() at time zone 'Asia/Bangkok')::date, credit)
      on conflict (user_id, course_id, day) do update set active_seconds = learning_activity_daily.active_seconds + credit;
    insert into public.learner_course_activity(user_id, course_id, last_active_at) values (uid, v_course, now())
      on conflict (user_id, course_id) do update set last_active_at = now();
  end if;
  return jsonb_build_object('counted', credit, 'active_seconds', s.active_seconds,
    'reason', case when credit > 0 then 'active' when not _visible then 'hidden' when not _active then 'idle' else 'gap_too_long' end);
end $$;

-- progress = completed published lessons / published lessons
create or replace function public.course_progress_pct(_uid uuid, _course uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select case when count(*) = 0 then null else round(100.0 * count(c.lesson_id) / count(*), 1) end
  from public.lessons l left join public.lesson_completions c on c.lesson_id = l.id and c.user_id = _uid
  where l.course_id = _course and l.status = 'published'
$$;

create or replace function public.can_view_run_analytics(_uid uuid, _run uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_teach_course(_uid, public.run_course(_run)) or public.is_faculty_admin(_uid, public.course_faculty(public.run_course(_run)))
$$;

create or replace function public.inactive_learners(_run uuid, _days int default 7) returns table(user_id uuid, email text, full_name text, last_activity timestamptz, days_inactive int, never_active boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_course uuid := public.run_course(_run);
begin
  if not public.can_view_run_analytics(auth.uid(), _run) then raise exception 'not_authorized'; end if;
  if _days < 1 or _days > 365 then raise exception 'invalid_range'; end if;
  return query
  select e.user_id, p.email, p.full_name, greatest(a.last_event_at, a.last_active_at),
    floor(extract(epoch from now() - coalesce(greatest(a.last_event_at, a.last_active_at), e.created_at)) / 86400)::int,
    a.user_id is null or greatest(a.last_event_at, a.last_active_at) is null
  from public.run_enrollments e
  left join public.learner_course_activity a on a.user_id = e.user_id and a.course_id = v_course
  left join public.profiles p on p.id = e.user_id
  where e.run_id = _run and e.status = 'confirmed'
    and coalesce(greatest(a.last_event_at, a.last_active_at), e.created_at) < now() - make_interval(days => _days)
  order by 5 desc;
end $$;

create or replace function public.kpi(_value numeric, _num numeric, _den numeric, _formula text, _period text) returns jsonb
language sql immutable as $$
  select jsonb_build_object('value', _value, 'numerator', _num, 'denominator', _den, 'formula', _formula, 'period', _period, 'computed_at', now())
$$;

create or replace function public.teacher_dashboard(_run uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_course uuid := public.run_course(_run); n int; done int; nl int; act7 int; secs bigint; avgp numeric; inact int; lessons jsonb;
begin
  if not public.can_view_run_analytics(auth.uid(), _run) then raise exception 'not_authorized'; end if;
  select count(*) into nl from public.lessons where course_id = v_course and status = 'published';
  select count(*), count(*) filter (where nl > 0 and public.course_progress_pct(user_id, v_course) = 100), avg(public.course_progress_pct(user_id, v_course))
    into n, done, avgp from public.run_enrollments where run_id = _run and status = 'confirmed';
  select count(distinct d.user_id), coalesce(sum(d.active_seconds),0) into act7, secs
    from public.learning_activity_daily d join public.run_enrollments e on e.user_id = d.user_id and e.run_id = _run and e.status = 'confirmed'
    where d.course_id = v_course and d.day > (now() at time zone 'Asia/Bangkok')::date - 7;
  select count(*) into inact from public.inactive_learners(_run, 7);
  select coalesce(jsonb_agg(jsonb_build_object('lesson_id', l.id, 'title', l.title_th, 'kind', l.kind,
      'completed', (select count(*) from public.lesson_completions c join public.run_enrollments e on e.user_id = c.user_id and e.run_id = _run and e.status = 'confirmed' where c.lesson_id = l.id)) order by l.position), '[]')
    into lessons from public.lessons l where l.course_id = v_course and l.status = 'published';
  return jsonb_build_object(
    'enrolled', public.kpi(n, n, null, 'จำนวนผู้ลงทะเบียนสถานะ confirmed', 'ณ เวลาที่คำนวณ'),
    'completion_rate', public.kpi(case when n > 0 and nl > 0 then round(100.0 * done / n, 1) end, done, n,
        'ผู้เรียนที่ทำบทเรียนเผยแพร่ครบทุกบท ÷ ผู้ลงทะเบียน confirmed × 100', 'ณ เวลาที่คำนวณ'),
    'avg_progress', public.kpi(round(avgp, 1), null, n, 'ค่าเฉลี่ยของ (บทที่ผ่าน ÷ บทที่เผยแพร่ × 100) ต่อผู้เรียน', 'ณ เวลาที่คำนวณ'),
    'active_7d', public.kpi(case when n > 0 then round(100.0 * act7 / n, 1) end, act7, n, 'ผู้เรียนที่มีกิจกรรมหรือเวลาใช้งานจริงใน 7 วัน ÷ ผู้ลงทะเบียน × 100', '7 วันล่าสุด (Asia/Bangkok)'),
    'active_minutes_7d', public.kpi(round(secs / 60.0, 1), secs, null, 'ผลรวมเวลาใช้งานจริง (heartbeat ที่มองเห็นแท็บและมีการใช้งาน) ÷ 60', '7 วันล่าสุด'),
    'avg_active_minutes_7d', public.kpi(case when act7 > 0 then round(secs / 60.0 / act7, 1) end, round(secs / 60.0, 1), act7, 'นาทีใช้งานจริงรวม ÷ ผู้เรียนที่ active', '7 วันล่าสุด'),
    'inactive_7d', public.kpi(inact, inact, n, 'ผู้ลงทะเบียนที่ไม่มีกิจกรรมเกิน 7 วัน (ไม่เคยเข้าเรียนนับจากวันลงทะเบียน)', 'ณ เวลาที่คำนวณ'),
    'published_lessons', nl, 'lessons', lessons, 'computed_at', now());
end $$;

create or replace function public.exec_scope_ok(_faculty uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin(auth.uid()) or (_faculty is not null and public.is_faculty_admin(auth.uid(), _faculty))
$$;

create or replace function public.exec_dashboard(_faculty uuid, _from date, _to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare period text := to_char(_from,'YYYY-MM-DD') || ' ถึง ' || to_char(_to,'YYYY-MM-DD') || ' (Asia/Bangkok)';
  n int; done int; act int; popular jsonb; faculties jsonb; regions jsonb; unknown int; rev jsonb;
begin
  if not public.exec_scope_ok(_faculty) then raise exception 'not_authorized'; end if;
  if _to < _from or _to - _from > 731 then raise exception 'invalid_range'; end if;
  create temp table if not exists _ex (user_id uuid, course_id uuid, faculty_id uuid, pct numeric) on commit drop;
  delete from _ex where true;
  insert into _ex
  select e.user_id, r.course_id, c.faculty_id, public.course_progress_pct(e.user_id, r.course_id)
  from public.run_enrollments e join public.course_runs r on r.id = e.run_id join public.courses c on c.id = r.course_id
  where e.status = 'confirmed' and (e.created_at at time zone 'Asia/Bangkok')::date between _from and _to
    and (_faculty is null or c.faculty_id = _faculty) and not r.is_demo;
  select count(*), count(*) filter (where pct = 100) into n, done from _ex;
  select count(distinct d.user_id) into act from public.learning_activity_daily d join public.courses c on c.id = d.course_id
    where d.day between _from and _to and (_faculty is null or c.faculty_id = _faculty) and not c.is_demo;
  select coalesce(jsonb_agg(x order by x->>'enrollments' desc), '[]') into popular from (
    select jsonb_build_object('course_id', c.id, 'code', c.code, 'title', c.title_th, 'enrollments', count(*),
      'completion_rate', round(100.0 * count(*) filter (where pct = 100) / count(*), 1)) x
    from _ex join public.courses c on c.id = _ex.course_id group by c.id order by count(*) desc limit 10) t;
  select coalesce(jsonb_agg(jsonb_build_object('faculty_id', f.id, 'name', f.name_th, 'enrollments', t.n,
      'completion_rate', round(100.0 * t.done / nullif(t.n,0), 1))), '[]') into faculties
  from (select faculty_id, count(*) n, count(*) filter (where pct = 100) done from _ex group by faculty_id) t join public.faculties f on f.id = t.faculty_id;
  -- regions: distinct learners by self-reported province; groups under 5 are suppressed (null)
  select coalesce(jsonb_agg(jsonb_build_object('region', region, 'learners', case when n >= 5 then n end, 'suppressed', n < 5)), '[]') into regions
  from (select pr.region, count(distinct x.user_id) n from _ex x join public.profiles p on p.id = x.user_id join public.provinces pr on pr.name_th = p.province group by pr.region) t;
  select count(distinct x.user_id) into unknown from _ex x join public.profiles p on p.id = x.user_id where p.province is null;
  begin rev := public.revenue_report(_from, _to, 'month', _faculty, false); exception when others then rev := null; end;
  return jsonb_build_object(
    'enrollments', public.kpi(n, n, null, 'จำนวนการลงทะเบียน confirmed ที่สร้างในช่วงเวลา (ไม่รวม DEMO)', period),
    'completion_rate', public.kpi(case when n > 0 then round(100.0 * done / n, 1) end, done, n, 'การลงทะเบียนในช่วงเวลาที่เรียนครบทุกบทที่เผยแพร่ ÷ การลงทะเบียนในช่วงเวลา × 100 (สถานะ ณ เวลาที่คำนวณ)', period),
    'active_learners', public.kpi(act, act, null, 'ผู้เรียนไม่ซ้ำที่มีกิจกรรมหรือเวลาใช้งานจริงในช่วงเวลา', period),
    'revenue', rev, 'popular', popular, 'faculties', faculties,
    'regions', regions, 'region_unknown', unknown, 'region_note', 'จากจังหวัดที่ผู้ใช้กรอกเองในโปรไฟล์ กลุ่มที่น้อยกว่า 5 คนไม่แสดงตัวเลข',
    'period', period, 'computed_at', now());
end $$;

-- Cohorts by enrollment month; retention week k = % of cohort with activity in days [7(k-1), 7k) after enrolling.
-- Weeks not yet fully elapsed for every member are returned as null.
create or replace function public.cohort_analysis(_faculty uuid, _from date, _to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not public.exec_scope_ok(_faculty) then raise exception 'not_authorized'; end if;
  if _to < _from or _to - _from > 731 then raise exception 'invalid_range'; end if;
  with en as (
    select e.user_id, r.course_id, (e.created_at at time zone 'Asia/Bangkok')::date d0, date_trunc('month', e.created_at at time zone 'Asia/Bangkok')::date cohort
    from public.run_enrollments e join public.course_runs r on r.id = e.run_id join public.courses c on c.id = r.course_id
    where e.status = 'confirmed' and (e.created_at at time zone 'Asia/Bangkok')::date between _from and _to
      and (_faculty is null or c.faculty_id = _faculty) and not r.is_demo
  ), wk as (
    select en.cohort, k,
      count(*) size,
      case when max(en.d0) + 7 * k <= (now() at time zone 'Asia/Bangkok')::date then
        round(100.0 * count(*) filter (where exists (select 1 from public.learning_activity_daily a where a.user_id = en.user_id and a.course_id = en.course_id
           and a.day >= en.d0 + 7 * (k - 1) and a.day < en.d0 + 7 * k)) / count(*), 1) end pct
    from en cross join generate_series(1, 8) k group by en.cohort, k
  )
  select coalesce(jsonb_agg(jsonb_build_object('cohort', to_char(cohort, 'YYYY-MM'), 'size', size, 'weeks', weeks) order by cohort), '[]') into res
  from (select cohort, max(size) size, jsonb_agg(pct order by k) weeks from wk group by cohort) t;
  return jsonb_build_object('cohorts', res, 'formula', 'สัปดาห์ที่ k = ผู้เรียนใน cohort ที่มีกิจกรรมในวันที่ 7(k−1) ถึง 7k−1 หลังลงทะเบียน ÷ ขนาด cohort × 100',
    'period', to_char(_from,'YYYY-MM-DD') || ' ถึง ' || to_char(_to,'YYYY-MM-DD'), 'computed_at', now());
end $$;

-- ===== notification preferences =====
create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  channels jsonb not null default '{"announcement":{"in_app":true,"email":true,"web_push":false},"forum":{"in_app":true,"email":false,"web_push":false},"grades":{"in_app":true,"email":true,"web_push":false},"report":{"in_app":true,"email":false,"web_push":false}}'::jsonb,
  quiet_start time,
  quiet_end time,
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.notification_preferences to authenticated;
grant all on public.notification_preferences to service_role;
alter table public.notification_preferences enable row level security;
create policy "np own read" on public.notification_preferences for select to authenticated using (user_id = auth.uid());
create policy "np own insert" on public.notification_preferences for insert to authenticated with check (user_id = auth.uid() and public.session_ok(auth.uid()));
create policy "np own update" on public.notification_preferences for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.session_ok(auth.uid()));
create or replace function public.validate_notification_prefs() returns trigger language plpgsql as $$
declare k text; v jsonb;
begin
  if jsonb_typeof(new.channels) <> 'object' then raise exception 'invalid_preferences'; end if;
  for k, v in select * from jsonb_each(new.channels) loop
    if k not in ('announcement','forum','grades','report') or jsonb_typeof(v) <> 'object'
       or exists (select 1 from jsonb_each(v) c where c.key not in ('in_app','email','web_push') or jsonb_typeof(c.value) <> 'boolean') then
      raise exception 'invalid_preferences';
    end if;
  end loop;
  if (new.quiet_start is null) <> (new.quiet_end is null) or new.quiet_start = new.quiet_end then raise exception 'invalid_quiet_hours'; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger notification_prefs_validate before insert or update on public.notification_preferences for each row execute function public.validate_notification_prefs();

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
grant select, insert, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;
alter table public.push_subscriptions enable row level security;
create policy "ps own read" on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy "ps own insert" on public.push_subscriptions for insert to authenticated with check (user_id = auth.uid() and public.session_ok(auth.uid()));
create policy "ps own delete" on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());

alter table public.notification_jobs drop constraint notification_jobs_kind_check;
alter table public.notification_jobs add constraint notification_jobs_kind_check check (kind in ('close_3d','close_1d','quota_80','run_suspended','run_cancelled','run_reopened','waitlist_promoted','announcement','forum','grades','report'));
alter table public.notification_jobs drop constraint notification_jobs_channel_check;
alter table public.notification_jobs add constraint notification_jobs_channel_check check (channel in ('in_app','email','web_push'));
alter table public.notification_jobs add column ref_id uuid;

-- next moment outside quiet hours (Asia/Bangkok)
create or replace function public.after_quiet_hours(_uid uuid, _at timestamptz) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare p public.notification_preferences; t time; d date;
begin
  select * into p from public.notification_preferences where user_id = _uid;
  if p.quiet_start is null then return _at; end if;
  t := (_at at time zone 'Asia/Bangkok')::time; d := (_at at time zone 'Asia/Bangkok')::date;
  if p.quiet_start < p.quiet_end then
    if t >= p.quiet_start and t < p.quiet_end then return (d + p.quiet_end) at time zone 'Asia/Bangkok'; end if;
  else
    if t >= p.quiet_start then return (d + 1 + p.quiet_end) at time zone 'Asia/Bangkok'; end if;
    if t < p.quiet_end then return (d + p.quiet_end) at time zone 'Asia/Bangkok'; end if;
  end if;
  return _at;
end $$;

create or replace function public.pref_on(_uid uuid, _category text, _channel text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (channels->_category->>_channel)::boolean from public.notification_preferences where user_id = _uid),
    case when _channel = 'in_app' then true when _channel = 'email' then _category in ('announcement','grades') else false end)
$$;

-- In-app: delivered immediately (recorded as sent). Email / Web Push: honour preference + quiet hours,
-- recorded as skipped (channel_not_connected) until a provider is connected; never claimed as sent.
create or replace function public.notify_with_prefs(_users uuid[], _category text, _ref uuid, _th text, _en text) returns int
language plpgsql security definer set search_path = public as $$
declare u uuid; n int := 0; ch text;
begin
  foreach u in array coalesce(_users, '{}') loop
    if public.pref_on(u, _category, 'in_app') then
      insert into public.notifications(user_id, message_th, message_en) values (u, _th, _en);
      insert into public.notification_jobs(user_id, kind, channel, dedupe_key, status, sent_at, attempts, ref_id)
      values (u, _category, 'in_app', _category || ':' || coalesce(_ref::text, gen_random_uuid()::text) || ':' || u || ':in_app', 'sent', now(), 1, _ref)
      on conflict (dedupe_key) do nothing;
      n := n + 1;
    end if;
    foreach ch in array array['email','web_push'] loop
      if public.pref_on(u, _category, ch) then
        insert into public.notification_jobs(user_id, kind, channel, dedupe_key, status, due_at, last_error, ref_id)
        values (u, _category, ch, _category || ':' || coalesce(_ref::text, gen_random_uuid()::text) || ':' || u || ':' || ch, 'skipped',
                public.after_quiet_hours(u, now()), 'channel_not_connected', _ref)
        on conflict (dedupe_key) do nothing;
      end if;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.notify_with_prefs(uuid[], text, uuid, text, text) from public, anon, authenticated;

-- ===== announcements =====
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('course','run','faculty','all')),
  course_id uuid references public.courses(id) on delete cascade,
  run_id uuid references public.course_runs(id) on delete cascade,
  faculty_id uuid references public.faculties(id) on delete cascade,
  target_role text not null default 'all' check (target_role in ('all','learner','staff')),
  title text not null check (length(trim(title)) between 3 and 200),
  body text not null check (length(trim(body)) between 1 and 10000),
  publish_at timestamptz not null default now(),
  delivered_at timestamptz,
  created_by uuid not null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.announcements(publish_at) where delivered_at is null;
grant select on public.announcements to authenticated;
grant all on public.announcements to service_role;
alter table public.announcements enable row level security;

create or replace function public.announcement_recipients(_a uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  with a as (select * from public.announcements where id = _a),
  learners as (
    select e.user_id from a join public.course_runs r on (a.audience = 'run' and r.id = a.run_id) or (a.audience = 'course' and r.course_id = a.course_id)
      or (a.audience = 'faculty' and r.course_id in (select id from public.courses where faculty_id = a.faculty_id))
      join public.run_enrollments e on e.run_id = r.id and e.status = 'confirmed'
    union select p.id from a join public.profiles p on a.audience = 'all' and p.status = 'active'
  ),
  staff as (
    select ur.user_id from a join public.user_roles ur on
      (a.audience in ('course','run') and ur.course_id = coalesce(a.course_id, public.run_course(a.run_id)) and ur.role in ('instructor','faculty_admin','observer'))
      or (a.audience = 'faculty' and (ur.faculty_id = a.faculty_id or ur.course_id in (select id from public.courses where faculty_id = a.faculty_id)) and ur.role in ('instructor','faculty_admin','observer'))
      or (a.audience = 'all' and ur.role in ('instructor','faculty_admin','admin','observer'))
  )
  select user_id from learners where (select target_role from a) in ('all','learner')
  union select user_id from staff where (select target_role from a) in ('all','staff')
$$;

create or replace function public.can_manage_announcement(_uid uuid, _audience text, _course uuid, _run uuid, _faculty uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case _audience
    when 'course' then public.can_teach_course(_uid, _course)
    when 'run' then public.can_teach_course(_uid, public.run_course(_run))
    when 'faculty' then public.is_faculty_admin(_uid, _faculty)
    when 'all' then public.is_admin(_uid) else false end
$$;

create policy "ann read" on public.announcements for select to authenticated using (
  public.can_manage_announcement(auth.uid(), audience, course_id, run_id, faculty_id)
  or (publish_at <= now() and public.session_ok(auth.uid()) and auth.uid() in (select public.announcement_recipients(id))));

create or replace function public.deliver_announcement(_a uuid) returns int
language plpgsql security definer set search_path = public as $$
declare a public.announcements; n int;
begin
  select * into a from public.announcements where id = _a and delivered_at is null and publish_at <= now() for update skip locked;
  if a.id is null then return 0; end if;
  n := public.notify_with_prefs(array(select public.announcement_recipients(_a)), 'announcement', a.id, 'ประกาศ: ' || a.title, 'Announcement: ' || a.title);
  update public.announcements set delivered_at = now() where id = _a;
  return n;
end $$;
revoke all on function public.deliver_announcement(uuid) from public, anon, authenticated;

create or replace function public.post_announcement(_audience text, _course uuid, _run uuid, _faculty uuid, _role text, _title text, _body text, _publish_at timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.can_manage_announcement(auth.uid(), _audience, _course, _run, _faculty) then raise exception 'not_authorized'; end if;
  if _publish_at is not null and _publish_at > now() + interval '365 days' then raise exception 'invalid_range'; end if;
  insert into public.announcements(audience, course_id, run_id, faculty_id, target_role, title, body, publish_at, created_by)
  values (_audience, case when _audience = 'course' then _course end, case when _audience = 'run' then _run end,
          case when _audience = 'faculty' then _faculty end, coalesce(_role,'all'), trim(_title), trim(_body), greatest(coalesce(_publish_at, now()), now() - interval '1 minute'), auth.uid())
  returning id into v;
  perform public.deliver_announcement(v);
  return v;
end $$;

create trigger audit_announcements after insert or update or delete on public.announcements for each row execute function public.audit_row();

-- ===== Q&A forum =====
create table public.forum_threads (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  author_id uuid not null default auth.uid(),
  kind text not null default 'question' check (kind in ('question','discussion')),
  title text not null check (length(trim(title)) between 3 and 200),
  body text not null check (length(trim(body)) between 1 and 10000),
  accepted_post_id uuid,
  is_locked boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.forum_posts (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.forum_threads(id) on delete cascade,
  author_id uuid not null default auth.uid(),
  body text not null check (length(trim(body)) between 1 and 10000),
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index on public.forum_posts(thread_id, created_at);
grant select, insert on public.forum_threads, public.forum_posts to authenticated;
grant update (title, body) on public.forum_threads to authenticated;
grant update (body) on public.forum_posts to authenticated;
grant all on public.forum_threads, public.forum_posts to service_role;
alter table public.forum_threads enable row level security;
alter table public.forum_posts enable row level security;

create or replace function public.can_post_course(_uid uuid, _course uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_take_course(_uid, _course) or public.can_teach_course(_uid, _course)
$$;

create policy "ft read" on public.forum_threads for select to authenticated using (public.can_view_course(auth.uid(), course_id));
create policy "ft insert" on public.forum_threads for insert to authenticated with check (author_id = auth.uid() and accepted_post_id is null and not is_locked and not is_demo and public.can_post_course(auth.uid(), course_id));
create policy "ft update own" on public.forum_threads for update to authenticated using (author_id = auth.uid() and not is_locked and public.can_post_course(auth.uid(), course_id)) with check (author_id = auth.uid());
create policy "fp read" on public.forum_posts for select to authenticated using (exists (select 1 from public.forum_threads t where t.id = thread_id and public.can_view_course(auth.uid(), t.course_id)));
create policy "fp insert" on public.forum_posts for insert to authenticated with check (author_id = auth.uid() and deleted_at is null and
  exists (select 1 from public.forum_threads t where t.id = thread_id and not t.is_locked and public.can_post_course(auth.uid(), t.course_id)));
create policy "fp update own" on public.forum_posts for update to authenticated using (author_id = auth.uid() and deleted_at is null and
  exists (select 1 from public.forum_threads t where t.id = thread_id and not t.is_locked and public.can_post_course(auth.uid(), t.course_id))) with check (author_id = auth.uid());

create or replace function public.forum_touch() returns trigger language plpgsql security definer set search_path = public as $$
declare t public.forum_threads;
begin
  if tg_table_name = 'forum_posts' then
    if tg_op = 'UPDATE' then new.edited_at := now(); return new; end if;
    select * into t from public.forum_threads where id = new.thread_id;
    update public.forum_threads set updated_at = now() where id = new.thread_id;
    if t.author_id <> new.author_id then
      perform public.notify_with_prefs(array[t.author_id], 'forum', new.id, 'มีคำตอบใหม่ในกระทู้: ' || t.title, 'New reply: ' || t.title);
    end if;
  else
    new.updated_at := now();
  end if;
  return new;
end $$;
create trigger forum_posts_touch before insert or update on public.forum_posts for each row execute function public.forum_touch();
create trigger forum_threads_touch before update on public.forum_threads for each row execute function public.forum_touch();

create or replace function public.forum_moderate(_thread uuid, _post uuid, _action text) returns void
language plpgsql security definer set search_path = public as $$
declare t public.forum_threads;
begin
  select * into t from public.forum_threads where id = coalesce(_thread, (select thread_id from public.forum_posts where id = _post));
  if t.id is null then raise exception 'not_found'; end if;
  if _action = 'accept' then
    if not (t.author_id = auth.uid() and public.can_post_course(auth.uid(), t.course_id)) and not public.can_teach_course(auth.uid(), t.course_id) then raise exception 'not_authorized'; end if;
    if t.kind <> 'question' or not exists (select 1 from public.forum_posts where id = _post and thread_id = t.id and deleted_at is null) then raise exception 'invalid_transition'; end if;
    update public.forum_threads set accepted_post_id = _post where id = t.id;
  elsif _action in ('lock','unlock') then
    if not public.can_teach_course(auth.uid(), t.course_id) then raise exception 'not_authorized'; end if;
    update public.forum_threads set is_locked = (_action = 'lock') where id = t.id;
  elsif _action = 'delete_post' then
    if not public.can_teach_course(auth.uid(), t.course_id) and not exists (select 1 from public.forum_posts where id = _post and author_id = auth.uid()) then raise exception 'not_authorized'; end if;
    update public.forum_posts set deleted_at = now(), deleted_by = auth.uid() where id = _post and thread_id = t.id;
    update public.forum_threads set accepted_post_id = null where id = t.id and accepted_post_id = _post;
  else raise exception 'invalid_action'; end if;
end $$;

create trigger audit_forum_threads after update or delete on public.forum_threads for each row execute function public.audit_row();
create trigger audit_forum_posts after update or delete on public.forum_posts for each row execute function public.audit_row();

-- ===== chat =====
create table public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  kind text not null check (kind in ('group','direct')),
  name text not null check (length(trim(name)) between 1 and 120),
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create table public.chat_members (
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null,
  added_by uuid,
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  primary key (room_id, user_id)
);
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  sender_id uuid not null default auth.uid(),
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.chat_messages(room_id, created_at);
grant select on public.chat_rooms, public.chat_members to authenticated;
grant select, insert on public.chat_messages to authenticated;
grant all on public.chat_rooms, public.chat_members, public.chat_messages to service_role;
alter table public.chat_rooms enable row level security;
alter table public.chat_members enable row level security;
alter table public.chat_messages enable row level security;

-- membership is re-checked on every read/write: active member row AND still has access to the course AND session ok
create or replace function public.is_chat_member(_uid uuid, _room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_members m join public.chat_rooms r on r.id = m.room_id
    where m.room_id = _room and m.user_id = _uid and m.removed_at is null and public.can_view_course(_uid, r.course_id))
$$;
create or replace function public.can_chat_write(_uid uuid, _room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_chat_member(_uid, _room) and public.can_post_course(_uid, (select course_id from public.chat_rooms where id = _room))
$$;

create policy "cr read" on public.chat_rooms for select to authenticated using (public.is_chat_member(auth.uid(), id) or public.can_teach_course(auth.uid(), course_id));
create policy "cm read" on public.chat_members for select to authenticated using (public.is_chat_member(auth.uid(), room_id) or public.can_teach_course(auth.uid(), (select course_id from public.chat_rooms where id = room_id)));
create policy "msg read" on public.chat_messages for select to authenticated using (public.is_chat_member(auth.uid(), room_id));
create policy "msg insert" on public.chat_messages for insert to authenticated with check (sender_id = auth.uid() and deleted_at is null and public.can_chat_write(auth.uid(), room_id));

create or replace function public.chat_create_room(_course uuid, _name text, _members uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; u uuid;
begin
  if not public.can_teach_course(auth.uid(), _course) then raise exception 'not_authorized'; end if;
  insert into public.chat_rooms(course_id, kind, name, created_by) values (_course, 'group', trim(_name), auth.uid()) returning id into v;
  insert into public.chat_members(room_id, user_id, added_by) values (v, auth.uid(), auth.uid());
  foreach u in array coalesce(_members, '{}') loop
    if not public.can_view_course(u, _course) then raise exception 'member_no_access'; end if;
    insert into public.chat_members(room_id, user_id, added_by) values (v, u, auth.uid()) on conflict do nothing;
  end loop;
  return v;
end $$;

create or replace function public.chat_set_member(_room uuid, _user uuid, _add boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r public.chat_rooms;
begin
  select * into r from public.chat_rooms where id = _room;
  if r.id is null then raise exception 'not_found'; end if;
  if not public.can_teach_course(auth.uid(), r.course_id) or r.kind <> 'group' then raise exception 'not_authorized'; end if;
  if _add then
    if not public.can_view_course(_user, r.course_id) then raise exception 'member_no_access'; end if;
    insert into public.chat_members(room_id, user_id, added_by) values (_room, _user, auth.uid())
      on conflict (room_id, user_id) do update set removed_at = null, added_by = auth.uid(), joined_at = now();
  else
    update public.chat_members set removed_at = now() where room_id = _room and user_id = _user;
  end if;
end $$;

-- direct room between a learner and course staff (one side must teach the course)
create or replace function public.chat_open_direct(_course uuid, _other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; me uuid := auth.uid();
begin
  if me = _other or not public.can_post_course(me, _course) or not public.can_view_course(_other, _course) then raise exception 'not_authorized'; end if;
  if not (public.can_teach_course(me, _course) or public.can_teach_course(_other, _course)) then raise exception 'not_authorized'; end if;
  select r.id into v from public.chat_rooms r where r.course_id = _course and r.kind = 'direct'
    and exists (select 1 from public.chat_members where room_id = r.id and user_id = me)
    and exists (select 1 from public.chat_members where room_id = r.id and user_id = _other) limit 1;
  if v is not null then return v; end if;
  insert into public.chat_rooms(course_id, kind, name, created_by) values (_course, 'direct', 'direct', me) returning id into v;
  insert into public.chat_members(room_id, user_id, added_by) values (v, me, me), (v, _other, me);
  return v;
end $$;

create or replace function public.chat_room_people(_room uuid) returns table(user_id uuid, full_name text, email text)
language sql stable security definer set search_path = public as $$
  select m.user_id, p.full_name, p.email from public.chat_members m join public.profiles p on p.id = m.user_id
  where m.room_id = _room and m.removed_at is null and public.is_chat_member(auth.uid(), _room)
$$;

create trigger audit_chat_members after insert or update on public.chat_members for each row execute function public.audit_row();

alter publication supabase_realtime add table public.chat_messages;

-- ===== scheduled reports =====
create table public.report_schedules (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  name text not null check (length(trim(name)) between 1 and 120),
  report_type text not null check (report_type in ('teacher_run','inactive','exec_summary','cohort')),
  params jsonb not null default '{}'::jsonb,
  cadence text not null check (cadence in ('daily','weekly','monthly')),
  hour_local int not null default 7 check (hour_local between 0 and 23),
  formats text[] not null default array['csv'] check (formats <@ array['csv','xlsx','pdf'] and cardinality(formats) > 0),
  active boolean not null default true,
  next_run_at timestamptz not null,
  created_at timestamptz not null default now()
);
create table public.report_runs (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid references public.report_schedules(id) on delete set null,
  owner_id uuid not null,
  report_type text not null,
  params jsonb not null,
  formats text[] not null default array['csv'],
  status text not null default 'running' check (status in ('running','succeeded','failed')),
  row_count int,
  data jsonb,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
grant select, delete on public.report_schedules to authenticated;
grant select on public.report_runs to authenticated;
grant all on public.report_schedules, public.report_runs to service_role;
alter table public.report_schedules enable row level security;
alter table public.report_runs enable row level security;
create policy "rs own" on public.report_schedules for select to authenticated using (owner_id = auth.uid());
create policy "rs own delete" on public.report_schedules for delete to authenticated using (owner_id = auth.uid());
create policy "rr own" on public.report_runs for select to authenticated using (owner_id = auth.uid());

create or replace function public.next_report_time(_cadence text, _hour int, _after timestamptz) returns timestamptz
language plpgsql stable as $$
declare d date := (_after at time zone 'Asia/Bangkok')::date; t timestamptz;
begin
  t := (d + make_time(_hour, 0, 0)) at time zone 'Asia/Bangkok';
  if _cadence = 'daily' then if t <= _after then t := t + interval '1 day'; end if;
  elsif _cadence = 'weekly' then t := ((date_trunc('week', d) + interval '7 days')::date + make_time(_hour,0,0)) at time zone 'Asia/Bangkok';
  else t := ((date_trunc('month', d) + interval '1 month')::date + make_time(_hour,0,0)) at time zone 'Asia/Bangkok'; end if;
  return t;
end $$;

-- builds report data under the caller's identity (auth.uid()), so every permission check applies
create or replace function public.build_report(_type text, _params jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare run uuid; fac uuid; days int; d jsonb; rows jsonb;
begin
  if _type in ('teacher_run','inactive') then
    run := (_params->>'run_id')::uuid;
    days := coalesce((_params->>'days')::int, 7);
    select coalesce(jsonb_agg(to_jsonb(x)), '[]') into rows from public.inactive_learners(run, days) x;
    if _type = 'inactive' then
      return jsonb_build_object('title', 'ผู้ไม่เข้าเรียนเกิน ' || days || ' วัน', 'columns', jsonb_build_array('email','full_name','last_activity','days_inactive','never_active'), 'rows', rows, 'kpis', '{}'::jsonb, 'computed_at', now());
    end if;
    d := public.teacher_dashboard(run);
    return jsonb_build_object('title', 'สรุปรายวิชา (ผู้สอน)', 'kpis', d - 'lessons' - 'computed_at' - 'published_lessons',
      'columns', jsonb_build_array('title','kind','completed'), 'rows', d->'lessons', 'computed_at', now());
  elsif _type in ('exec_summary','cohort') then
    fac := nullif(_params->>'faculty_id','')::uuid;
    days := coalesce((_params->>'days')::int, 30);
    if _type = 'cohort' then
      d := public.cohort_analysis(fac, ((now() at time zone 'Asia/Bangkok')::date - days), (now() at time zone 'Asia/Bangkok')::date);
      return jsonb_build_object('title', 'Cohort Analysis', 'kpis', jsonb_build_object('formula', d->'formula', 'period', d->'period'),
        'columns', jsonb_build_array('cohort','size','weeks'), 'rows', d->'cohorts', 'computed_at', now());
    end if;
    d := public.exec_dashboard(fac, ((now() at time zone 'Asia/Bangkok')::date - days), (now() at time zone 'Asia/Bangkok')::date);
    return jsonb_build_object('title', 'สรุปผู้บริหาร', 'kpis', jsonb_build_object('enrollments', d->'enrollments', 'completion_rate', d->'completion_rate', 'active_learners', d->'active_learners'),
      'columns', jsonb_build_array('code','title','enrollments','completion_rate'), 'rows', d->'popular', 'revenue', d->'revenue', 'computed_at', now());
  end if;
  raise exception 'invalid_report_type';
end $$;
revoke all on function public.build_report(text, jsonb) from public, anon;

create or replace function public.execute_report_run(_run uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.report_runs; d jsonb;
begin
  select * into r from public.report_runs where id = _run;
  begin
    d := public.build_report(r.report_type, r.params);
    update public.report_runs set status = 'succeeded', data = d, row_count = jsonb_array_length(coalesce(d->'rows','[]')), finished_at = now() where id = _run;
    perform public.notify_with_prefs(array[r.owner_id], 'report', _run, 'รายงานพร้อมดาวน์โหลด: ' || coalesce(d->>'title', r.report_type), 'Report ready');
  exception when others then
    update public.report_runs set status = 'failed', error = left(sqlerrm, 500), finished_at = now() where id = _run;
  end;
end $$;
revoke all on function public.execute_report_run(uuid) from public, anon, authenticated;

create or replace function public.save_report_schedule(_name text, _type text, _params jsonb, _cadence text, _hour int, _formats text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.session_ok(auth.uid()) then raise exception 'not_authorized'; end if;
  perform public.build_report(_type, _params); -- authorisation + params check now
  insert into public.report_schedules(name, report_type, params, cadence, hour_local, formats, next_run_at)
  values (trim(_name), _type, _params, _cadence, _hour, _formats, public.next_report_time(_cadence, _hour, now())) returning id into v;
  return v;
end $$;

create or replace function public.run_report_now(_type text, _params jsonb, _formats text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.session_ok(auth.uid()) then raise exception 'not_authorized'; end if;
  insert into public.report_runs(owner_id, report_type, params, formats) values (auth.uid(), _type, _params, coalesce(_formats, array['csv'])) returning id into v;
  perform public.execute_report_run(v);
  return v;
end $$;

-- Hourly tick: scheduled reports run as their owner (synthetic claims; session_ok still checks the account is active).
create or replace function public.run_due_reports() returns int
language plpgsql security definer set search_path = public as $$
declare s public.report_schedules; v uuid; n int := 0;
begin
  for s in select * from public.report_schedules where active and next_run_at <= now() order by next_run_at limit 50 for update skip locked loop
    perform set_config('request.jwt.claims', json_build_object('sub', s.owner_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    insert into public.report_runs(schedule_id, owner_id, report_type, params, formats) values (s.id, s.owner_id, s.report_type, s.params, s.formats) returning id into v;
    perform public.execute_report_run(v);
    update public.report_schedules set next_run_at = public.next_report_time(s.cadence, s.hour_local, now()) where id = s.id;
    n := n + 1;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  return n;
end $$;
revoke all on function public.run_due_reports() from public, anon, authenticated;

create or replace function public.deliver_due_announcements() returns int
language plpgsql security definer set search_path = public as $$
declare a uuid; n int := 0;
begin
  for a in select id from public.announcements where delivered_at is null and publish_at <= now() order by publish_at limit 200 loop
    n := n + public.deliver_announcement(a);
  end loop;
  return n;
end $$;
revoke all on function public.deliver_due_announcements() from public, anon, authenticated;

create or replace function public.run_notification_tick()
 returns integer language plpgsql security definer set search_path to 'public' as $function$
declare r record;
begin
  for r in select distinct run_id from public.seat_reservations where status = 'active' and expires_at <= now()
  loop
    perform 1 from public.course_runs where id = r.run_id for update;
    perform public.expire_reservations(r.run_id);
    perform public.promote_waitlist(r.run_id);
  end loop;
  for r in select id, enroll_closes_at from public.course_runs
           where status = 'open' and enroll_closes_at > now() and enroll_closes_at <= now() + interval '3 days'
  loop
    perform public.enqueue_run_notification(r.id,
      array(select i.user_id from public.run_interests i where i.run_id = r.id
            and not exists (select 1 from public.run_enrollments e where e.run_id = r.id and e.user_id = i.user_id and e.status in ('confirmed','pending','waitlisted'))),
      case when r.enroll_closes_at <= now() + interval '1 day' then 'close_1d' else 'close_3d' end,
      extract(epoch from r.enroll_closes_at)::bigint::text, interval '1 hour');
  end loop;
  perform public.deliver_due_announcements();
  perform public.run_due_reports();
  return public.deliver_notification_jobs();
end $function$;
