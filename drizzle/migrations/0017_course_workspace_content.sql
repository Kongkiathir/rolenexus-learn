alter table public.courses
  add column external_course_key text unique check (external_course_key is null or external_course_key ~ '^course-v1:[A-Za-z0-9_.-]+\+[A-Za-z0-9_.-]+\+[A-Za-z0-9_.-]+$'),
  add column content_source text not null default 'demo' check (content_source in ('demo','openedx')),
  add column last_synced_at timestamptz,
  add column sync_error text;
comment on column public.courses.content_source is 'demo = portal-authored DEMO content adapter; openedx = Studio is the single owner of structure/content (one-way Studio -> portal)';

alter table public.course_runs add column access_days int check (access_days is null or access_days between 1 and 3650);
alter table public.run_enrollments add column access_expires_at timestamptz;

create or replace function public.set_access_expiry()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_days int;
begin
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status is distinct from 'confirmed') then
    select access_days into v_days from public.course_runs where id = new.run_id;
    new.access_expires_at := case when v_days is null then null else now() + make_interval(days => v_days) end;
  end if;
  return new;
end $$;
create trigger set_access_expiry before insert or update on public.run_enrollments for each row execute function public.set_access_expiry();

create table public.course_chapters (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title_th text not null check (char_length(btrim(title_th)) between 1 and 300),
  title_en text not null default '',
  position int not null default 0,
  status text not null default 'draft' check (status in ('draft','published')),
  block_id text,
  source text not null default 'portal' check (source in ('portal','openedx')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, block_id)
);
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  kind text not null check (kind in ('video','pdf','scorm')),
  storage_path text not null unique,
  original_name text not null,
  mime text not null,
  size_bytes bigint not null check (size_bytes > 0),
  status text not null default 'ready' check (status in ('uploaded','queued','processing','ready','failed')),
  stream_path text,
  error text,
  uploaded_by uuid,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.lessons
  add column chapter_id uuid references public.course_chapters(id) on delete set null,
  add column status text not null default 'published' check (status in ('draft','published')),
  add column release_at timestamptz,
  add column prerequisite_lesson_id uuid references public.lessons(id) on delete set null,
  add column block_id text,
  add column source text not null default 'portal' check (source in ('portal','openedx')),
  add column kind text not null default 'text' check (kind in ('text','video','pdf','scorm','xapi','live')),
  add column video_url text check (video_url is null or video_url ~ '^https://'),
  add column asset_id uuid references public.media_assets(id) on delete set null;
create unique index lessons_course_block on public.lessons(course_id, block_id) where block_id is not null;

create or replace function public.course_access_active(_uid uuid, _course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.run_enrollments e join public.course_runs r on r.id = e.run_id
                     where e.user_id = _uid and r.course_id = _course and e.status = 'confirmed')
      or exists (select 1 from public.run_enrollments e join public.course_runs r on r.id = e.run_id
                 where e.user_id = _uid and r.course_id = _course and e.status = 'confirmed'
                   and (e.access_expires_at is null or e.access_expires_at > now()))
$$;

create table public.lesson_completions (
  user_id uuid not null,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  completed_at timestamptz not null default now(),
  source text not null default 'manual' check (source in ('manual','video','scorm','xapi')),
  primary key (user_id, lesson_id)
);

create or replace function public.lesson_lock_reason(_uid uuid, _lesson uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare l public.lessons; ch public.course_chapters;
begin
  select * into l from public.lessons where id = _lesson;
  if l.id is null then return 'not_found'; end if;
  if public.can_teach_course(_uid, l.course_id) then return null; end if;
  if not public.can_view_course(_uid, l.course_id) then return 'no_access'; end if;
  if l.status <> 'published' then return 'draft'; end if;
  if l.chapter_id is not null then
    select * into ch from public.course_chapters where id = l.chapter_id;
    if ch.status <> 'published' then return 'draft'; end if;
  end if;
  if public.has_course_role(_uid, l.course_id, 'observer') and not public.has_course_role(_uid, l.course_id, 'learner') then return null; end if;
  if not public.course_access_active(_uid, l.course_id) then return 'access_expired'; end if;
  if l.release_at is not null and l.release_at > now() then return 'not_released'; end if;
  if l.prerequisite_lesson_id is not null and not exists (select 1 from public.lesson_completions c where c.user_id = _uid and c.lesson_id = l.prerequisite_lesson_id) then
    return 'prerequisite'; end if;
  return null;
end $$;
create or replace function public.can_view_lesson(_uid uuid, _lesson uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.lesson_lock_reason(_uid, _lesson) is null
$$;

drop policy "lessons read scoped" on public.lessons;
create policy "lessons read unlocked" on public.lessons for select to authenticated using (public.can_view_lesson(auth.uid(), id));

grant select, insert, update, delete on public.course_chapters to authenticated;
grant all on public.course_chapters to service_role;
alter table public.course_chapters enable row level security;
create policy "chapters read" on public.course_chapters for select to authenticated
  using (public.can_teach_course(auth.uid(), course_id) or (status = 'published' and public.can_view_course(auth.uid(), course_id)));
create policy "chapters teach insert" on public.course_chapters for insert to authenticated with check (public.can_teach_course(auth.uid(), course_id));
create policy "chapters teach update" on public.course_chapters for update to authenticated using (public.can_teach_course(auth.uid(), course_id)) with check (public.can_teach_course(auth.uid(), course_id));
create policy "chapters teach delete" on public.course_chapters for delete to authenticated using (public.can_teach_course(auth.uid(), course_id));
create trigger audit_chapters after insert or update or delete on public.course_chapters for each row execute function public.audit_row();
create trigger touch_chapters before update on public.course_chapters for each row execute function public.touch_updated_at();

create or replace function public.guard_studio_owned()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_course uuid; v_src text;
begin
  if tg_op = 'DELETE' then v_course := old.course_id; else v_course := new.course_id; end if;
  if current_user in ('authenticated','anon') then
    select content_source into v_src from public.courses where id = v_course;
    if v_src = 'openedx' or (tg_op <> 'INSERT' and old.source = 'openedx') or (tg_op <> 'DELETE' and new.source = 'openedx') then
      raise exception 'owned_by_studio' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.block_id is null then new.block_id := 'portal:' || new.id; end if;
  return new;
end $$;
create trigger guard_studio_chapters before insert or update or delete on public.course_chapters for each row execute function public.guard_studio_owned();
create trigger guard_studio_lessons before insert or update or delete on public.lessons for each row execute function public.guard_studio_owned();

create or replace function public.validate_lesson()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.chapter_id is not null and not exists (select 1 from public.course_chapters where id = new.chapter_id and course_id = new.course_id) then
    raise exception 'chapter_other_course' using errcode = '22023'; end if;
  if new.prerequisite_lesson_id is not null then
    if new.prerequisite_lesson_id = new.id then raise exception 'prerequisite_self' using errcode = '22023'; end if;
    if not exists (select 1 from public.lessons where id = new.prerequisite_lesson_id and course_id = new.course_id) then
      raise exception 'prerequisite_other_course' using errcode = '22023'; end if;
    if exists (with recursive c(lid) as (select new.prerequisite_lesson_id union select l.prerequisite_lesson_id from public.lessons l join c on l.id = c.lid where l.prerequisite_lesson_id is not null)
               select 1 from c where lid = new.id) then raise exception 'prerequisite_cycle' using errcode = '22023'; end if;
  end if;
  if new.asset_id is not null and not exists (select 1 from public.media_assets where id = new.asset_id and course_id = new.course_id) then
    raise exception 'asset_other_course' using errcode = '22023'; end if;
  return new;
end $$;
create trigger validate_lesson before insert or update on public.lessons for each row execute function public.validate_lesson();

create or replace function public.course_outline(_course uuid)
returns table(lesson_id uuid, chapter uuid, t_th text, t_en text, sort_order int, lesson_kind text, lesson_status text, release_time timestamptz,
              prereq uuid, block text, origin text, lock_reason text, completed boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_view_course(auth.uid(), _course) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select l.id, l.chapter_id, l.title_th, l.title_en, l.position, l.kind, l.status, l.release_at, l.prerequisite_lesson_id, l.block_id, l.source,
    public.lesson_lock_reason(auth.uid(), l.id),
    exists (select 1 from public.lesson_completions c where c.user_id = auth.uid() and c.lesson_id = l.id)
  from public.lessons l left join public.course_chapters ch on ch.id = l.chapter_id
  where l.course_id = _course and (public.can_teach_course(auth.uid(), _course) or (l.status = 'published' and coalesce(ch.status,'published') = 'published'))
  order by coalesce(ch.position, 0), l.position;
end $$;
create or replace function public.my_course_access(_course uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('active', public.course_access_active(auth.uid(), _course),
    'expires_at', (select max(e.access_expires_at) from public.run_enrollments e join public.course_runs r on r.id = e.run_id
                   where e.user_id = auth.uid() and r.course_id = _course and e.status = 'confirmed'))
$$;

grant select on public.lesson_completions to authenticated;
grant all on public.lesson_completions to service_role;
alter table public.lesson_completions enable row level security;
create policy "completions own or staff" on public.lesson_completions for select to authenticated
  using (user_id = auth.uid() or public.can_teach_course(auth.uid(), (select course_id from public.lessons where id = lesson_id)));

create or replace function public.complete_lesson(_lesson uuid, _source text default 'manual')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_view_lesson(auth.uid(), _lesson) then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_observer_only(auth.uid()) then raise exception 'observer_read_only' using errcode = '42501'; end if;
  if _source not in ('manual','video') then raise exception 'invalid_source' using errcode = '22023'; end if;
  insert into public.lesson_completions(user_id, lesson_id, source) values (auth.uid(), _lesson, _source) on conflict do nothing;
end $$;

grant select, insert on public.media_assets to authenticated;
grant all on public.media_assets to service_role;
alter table public.media_assets enable row level security;
create policy "media read" on public.media_assets for select to authenticated
  using (public.can_teach_course(auth.uid(), course_id)
    or exists (select 1 from public.lessons l where l.asset_id = media_assets.id and public.can_view_lesson(auth.uid(), l.id)));
create policy "media teach insert" on public.media_assets for insert to authenticated
  with check (public.can_teach_course(auth.uid(), course_id) and uploaded_by = auth.uid() and storage_path like course_id::text || '/%');
create trigger audit_media after insert or update on public.media_assets for each row execute function public.audit_row();
create trigger touch_media before update on public.media_assets for each row execute function public.touch_updated_at();

create table public.transcode_jobs (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null unique references public.media_assets(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','processing','ready','failed')),
  provider text,
  external_id text,
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.transcode_jobs to authenticated;
grant all on public.transcode_jobs to service_role;
alter table public.transcode_jobs enable row level security;
create policy "transcode read teach" on public.transcode_jobs for select to authenticated
  using (public.can_teach_course(auth.uid(), (select course_id from public.media_assets where id = asset_id)));
create trigger touch_transcode before update on public.transcode_jobs for each row execute function public.touch_updated_at();

create or replace function public.enqueue_transcode()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'video' then
    update public.media_assets set status = 'queued' where id = new.id;
    insert into public.transcode_jobs(asset_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger enqueue_transcode after insert on public.media_assets for each row execute function public.enqueue_transcode();

create or replace function public.transcode_record(_job uuid, _status text, _provider text, _external text, _stream text, _error text, _actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare j public.transcode_jobs;
begin
  if _status not in ('processing','ready','failed') then raise exception 'invalid_status' using errcode = '22023'; end if;
  select * into j from public.transcode_jobs where id = _job for update;
  if j.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if j.status = 'ready' then raise exception 'already_ready' using errcode = '22023'; end if;
  if _status = 'ready' and nullif(_stream,'') is null then raise exception 'stream_required' using errcode = '22023'; end if;
  update public.transcode_jobs set status = _status, provider = coalesce(_provider, provider), external_id = coalesce(nullif(_external,''), external_id),
    attempts = attempts + case when _status = 'processing' then 1 else 0 end, last_error = nullif(_error,'') where id = _job;
  update public.media_assets set status = _status, stream_path = case when _status = 'ready' then _stream else stream_path end, error = nullif(_error,'') where id = j.asset_id;
  insert into public.audit_logs(actor_id, action, table_name, record_id, new_data)
  values (_actor, 'TRANSCODE_' || upper(_status), 'transcode_jobs', _job::text, jsonb_build_object('provider', _provider, 'error', _error));
end $$;

create table public.video_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  t_seconds numeric(9,2) not null check (t_seconds >= 0),
  label text not null default '' check (char_length(label) <= 200),
  created_at timestamptz not null default now()
);
create table public.lesson_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  t_seconds numeric(9,2) check (t_seconds is null or t_seconds >= 0),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.pdf_annotations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  page int not null check (page >= 1),
  x numeric(6,4) not null check (x between 0 and 1),
  y numeric(6,4) not null check (y between 0 and 1),
  color text not null default 'yellow' check (color in ('yellow','green','red','blue')),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['video_bookmarks','lesson_notes','pdf_annotations'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own read" on public.%I for select to authenticated using (user_id = auth.uid())', t);
    execute format('create policy "own insert" on public.%I for insert to authenticated with check (user_id = auth.uid() and not public.is_observer_only(auth.uid()) and public.can_view_lesson(auth.uid(), lesson_id))', t);
    execute format('create policy "own update" on public.%I for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and not public.is_observer_only(auth.uid()))', t);
    execute format('create policy "own delete" on public.%I for delete to authenticated using (user_id = auth.uid())', t);
    execute format('create index on public.%I(user_id, lesson_id)', t);
  end loop;
end $$;
create trigger touch_notes before update on public.lesson_notes for each row execute function public.touch_updated_at();

create table public.scorm_packages (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null unique references public.media_assets(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  version text not null check (version in ('1.2','2004')),
  title text not null,
  launch_path text not null check (launch_path !~ '\.\.' and launch_path !~ '^/'),
  file_count int not null,
  created_at timestamptz not null default now()
);
grant select on public.scorm_packages to authenticated;
grant all on public.scorm_packages to service_role;
alter table public.scorm_packages enable row level security;
create policy "scorm pkg read" on public.scorm_packages for select to authenticated
  using (public.can_teach_course(auth.uid(), course_id)
    or exists (select 1 from public.lessons l where l.asset_id = scorm_packages.asset_id and public.can_view_lesson(auth.uid(), l.id)));

create table public.scorm_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  package_id uuid not null references public.scorm_packages(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  cmi jsonb not null default '{}'::jsonb,
  lesson_status text,
  completion_status text,
  success_status text,
  score_raw numeric,
  score_scaled numeric,
  location text,
  suspend_data text,
  commits int not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, package_id)
);
grant select on public.scorm_attempts to authenticated;
grant all on public.scorm_attempts to service_role;
alter table public.scorm_attempts enable row level security;
create policy "scorm attempts own or staff" on public.scorm_attempts for select to authenticated
  using (user_id = auth.uid() or public.can_teach_course(auth.uid(), (select course_id from public.lessons where id = lesson_id)));

create or replace function public.scorm_get_attempt(_lesson uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l public.lessons; p public.scorm_packages; a public.scorm_attempts;
begin
  if not public.can_view_lesson(auth.uid(), _lesson) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into l from public.lessons where id = _lesson;
  select * into p from public.scorm_packages where asset_id = l.asset_id;
  if p.id is null then raise exception 'scorm_not_ready' using errcode = 'P0002'; end if;
  select * into a from public.scorm_attempts where user_id = auth.uid() and package_id = p.id;
  return jsonb_build_object('package_id', p.id, 'version', p.version, 'launch_path', p.launch_path, 'title', p.title,
    'cmi', coalesce(a.cmi, '{}'::jsonb), 'resumed', a.id is not null);
end $$;

create or replace function public.scorm_commit(_lesson uuid, _cmi jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l public.lessons; p public.scorm_packages; v jsonb := '{}'::jsonb; k text; val jsonb; v_ls text; v_cs text; v_ss text; v_raw numeric; v_scaled numeric; v_done boolean;
begin
  if not public.can_view_lesson(auth.uid(), _lesson) then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_observer_only(auth.uid()) then raise exception 'observer_read_only' using errcode = '42501'; end if;
  if jsonb_typeof(_cmi) <> 'object' or octet_length(_cmi::text) > 200000 then raise exception 'invalid_cmi' using errcode = '22023'; end if;
  select * into l from public.lessons where id = _lesson;
  select * into p from public.scorm_packages where asset_id = l.asset_id;
  if p.id is null then raise exception 'scorm_not_ready' using errcode = 'P0002'; end if;
  for k, val in select * from jsonb_each(_cmi) loop
    if k !~ '^cmi\.[A-Za-z0-9_.]+$' or jsonb_typeof(val) <> 'string' then raise exception 'invalid_cmi' using errcode = '22023'; end if;
    v := v || jsonb_build_object(k, left(val #>> '{}', case when k like '%suspend_data' then 64000 else 4096 end));
  end loop;
  v_ls := v->>'cmi.core.lesson_status';
  v_cs := v->>'cmi.completion_status';
  v_ss := v->>'cmi.success_status';
  v_raw := case when coalesce(v->>'cmi.core.score.raw', v->>'cmi.score.raw') ~ '^-?[0-9]+(\.[0-9]+)?$' then coalesce(v->>'cmi.core.score.raw', v->>'cmi.score.raw')::numeric end;
  v_scaled := case when (v->>'cmi.score.scaled') ~ '^-?[0-9]+(\.[0-9]+)?$' then (v->>'cmi.score.scaled')::numeric end;
  if v_scaled is not null and (v_scaled < -1 or v_scaled > 1) then raise exception 'invalid_cmi' using errcode = '22023'; end if;
  insert into public.scorm_attempts(user_id, package_id, lesson_id, cmi, lesson_status, completion_status, success_status, score_raw, score_scaled, location, suspend_data, commits)
  values (auth.uid(), p.id, _lesson, v, v_ls, v_cs, v_ss, v_raw, v_scaled, coalesce(v->>'cmi.core.lesson_location', v->>'cmi.location'), coalesce(v->>'cmi.suspend_data', ''), 1)
  on conflict (user_id, package_id) do update set cmi = public.scorm_attempts.cmi || excluded.cmi,
    lesson_status = coalesce(excluded.lesson_status, public.scorm_attempts.lesson_status),
    completion_status = coalesce(excluded.completion_status, public.scorm_attempts.completion_status),
    success_status = coalesce(excluded.success_status, public.scorm_attempts.success_status),
    score_raw = coalesce(excluded.score_raw, public.scorm_attempts.score_raw),
    score_scaled = coalesce(excluded.score_scaled, public.scorm_attempts.score_scaled),
    location = coalesce(excluded.location, public.scorm_attempts.location),
    suspend_data = case when excluded.cmi ? 'cmi.suspend_data' then excluded.suspend_data else public.scorm_attempts.suspend_data end,
    commits = public.scorm_attempts.commits + 1, updated_at = now();
  select a.lesson_status in ('completed','passed') or a.completion_status = 'completed' into v_done
    from public.scorm_attempts a where a.user_id = auth.uid() and a.package_id = p.id;
  if v_done then insert into public.lesson_completions(user_id, lesson_id, source) values (auth.uid(), _lesson, 'scorm') on conflict do nothing; end if;
  return jsonb_build_object('ok', true, 'completed', coalesce(v_done, false));
end $$;

create table public.xapi_statements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  lesson_id uuid references public.lessons(id) on delete set null,
  verb text not null check (verb in ('experienced','completed','passed','failed','answered','progressed')),
  statement jsonb not null,
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  attempts int not null default 0,
  last_error text,
  lrs_endpoint text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
grant select on public.xapi_statements to authenticated;
grant all on public.xapi_statements to service_role;
alter table public.xapi_statements enable row level security;
create policy "xapi own or admin" on public.xapi_statements for select to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid()));

create or replace function public.xapi_record(_lesson uuid, _verb text, _result jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare l public.lessons; v_id uuid := gen_random_uuid(); v_stmt jsonb;
begin
  if not public.can_view_lesson(auth.uid(), _lesson) then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_observer_only(auth.uid()) then raise exception 'observer_read_only' using errcode = '42501'; end if;
  if _verb not in ('experienced','completed','passed','failed','answered','progressed') then raise exception 'invalid_verb' using errcode = '22023'; end if;
  select * into l from public.lessons where id = _lesson;
  v_stmt := jsonb_build_object('id', v_id, 'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'actor', jsonb_build_object('objectType', 'Agent', 'account', jsonb_build_object('homePage', 'https://rus-edx.site', 'name', auth.uid()::text)),
    'verb', jsonb_build_object('id', 'http://adlnet.gov/expapi/verbs/' || _verb, 'display', jsonb_build_object('en-US', _verb)),
    'object', jsonb_build_object('objectType', 'Activity', 'id', 'https://rus-edx.site/xapi/activities/' || coalesce(l.block_id, l.id::text),
       'definition', jsonb_build_object('name', jsonb_build_object('th-TH', l.title_th, 'en-US', coalesce(nullif(l.title_en,''), l.title_th)))));
  if _result is not null and jsonb_typeof(_result) = 'object' then v_stmt := v_stmt || jsonb_build_object('result', _result); end if;
  insert into public.xapi_statements(id, user_id, lesson_id, verb, statement) values (v_id, auth.uid(), _lesson, _verb, v_stmt);
  return v_id;
end $$;

create table public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  provider text not null check (provider in ('zoom','gmeet')),
  title text not null check (char_length(btrim(title)) between 2 and 300),
  starts_at timestamptz not null,
  duration_minutes int not null default 60 check (duration_minutes between 5 and 600),
  join_url text check (join_url is null or join_url ~ '^https://'),
  external_meeting_id text,
  recording_status text not null default 'adapter_not_connected'
    check (recording_status in ('adapter_not_connected','not_recorded','processing','available','restricted')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.live_sessions to authenticated;
grant all on public.live_sessions to service_role;
alter table public.live_sessions enable row level security;
create policy "live read" on public.live_sessions for select to authenticated using (public.can_view_course(auth.uid(), course_id));
create policy "live teach insert" on public.live_sessions for insert to authenticated with check (public.can_teach_course(auth.uid(), course_id) and recording_status = 'adapter_not_connected');
create policy "live teach update" on public.live_sessions for update to authenticated using (public.can_teach_course(auth.uid(), course_id)) with check (public.can_teach_course(auth.uid(), course_id) and recording_status = 'adapter_not_connected');
create policy "live teach delete" on public.live_sessions for delete to authenticated using (public.can_teach_course(auth.uid(), course_id));
create trigger audit_live after insert or update or delete on public.live_sessions for each row execute function public.audit_row();

insert into public.integration_adapters(key, name_th, name_en, notes) values
  ('transcoder','ระบบแปลงวิดีโอ','Video transcoder','รอผู้ให้บริการแปลงวิดีโอ (HLS) และ credentials'),
  ('xapi_lrs','xAPI LRS','xAPI LRS','รอ endpoint และ credentials ของ LRS'),
  ('zoom','Zoom','Zoom','รอ Server-to-Server OAuth app'),
  ('gmeet','Google Meet','Google Meet','รอ Google Workspace OAuth')
on conflict (key) do nothing;

revoke execute on function public.transcode_record(uuid, text, text, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.course_outline(uuid), public.my_course_access(uuid), public.complete_lesson(uuid, text),
  public.scorm_get_attempt(uuid), public.scorm_commit(uuid, jsonb), public.xapi_record(uuid, text, jsonb),
  public.lesson_lock_reason(uuid, uuid), public.can_view_lesson(uuid, uuid), public.course_access_active(uuid, uuid) from public, anon;
grant execute on function public.course_outline(uuid), public.my_course_access(uuid), public.complete_lesson(uuid, text),
  public.scorm_get_attempt(uuid), public.scorm_commit(uuid, jsonb), public.xapi_record(uuid, text, jsonb),
  public.lesson_lock_reason(uuid, uuid), public.can_view_lesson(uuid, uuid), public.course_access_active(uuid, uuid) to authenticated;
grant execute on function public.transcode_record(uuid, text, text, text, text, text, uuid) to service_role;