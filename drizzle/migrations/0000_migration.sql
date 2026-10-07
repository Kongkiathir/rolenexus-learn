-- ===== Enums =====
create type public.app_role as enum ('admin','instructor','learner','observer');
create type public.account_status as enum ('pending','active','suspended','deleted');
create type public.integration_status as enum ('demo','sandbox','connected','verified');

-- ===== Faculties & courses =====
create table public.faculties (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name_th text not null,
  name_en text not null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references public.faculties(id) on delete restrict,
  code text not null unique,
  title_th text not null,
  title_en text not null,
  is_public_preview boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title_th text not null,
  title_en text not null default '',
  body text not null default '',
  is_public boolean not null default false,
  position int not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ===== Profiles & roles =====
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default '',
  locale text not null default 'th' check (locale in ('th','en')),
  status public.account_status not null default 'pending',
  status_reason text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  faculty_id uuid references public.faculties(id) on delete cascade,
  course_id uuid references public.courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint user_roles_scope_one check (not (faculty_id is not null and course_id is not null)),
  constraint user_roles_unique unique nulls not distinct (user_id, role, faculty_id, course_id)
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null,
  content text not null check (char_length(content) between 1 and 5000),
  created_at timestamptz not null default now()
);

create table public.lesson_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  source text not null default 'account' check (source in ('account','guest')),
  viewed_at timestamptz not null default now()
);

-- ===== Guest preview (server-only access) =====
create table public.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  claimed_by uuid,
  claimed_at timestamptz
);
create table public.guest_views (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.guest_sessions(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (session_id, lesson_id)
);

-- ===== Settings, integrations, audit =====
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
create table public.integration_adapters (
  key text primary key,
  name_th text not null,
  name_en text not null,
  status public.integration_status not null default 'demo',
  notes text not null default '',
  updated_at timestamptz not null default now()
);
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  table_name text not null,
  record_id text,
  reason text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

-- ===== Grants =====
grant select on public.faculties, public.courses, public.lessons to authenticated;
grant insert, update, delete on public.faculties, public.courses, public.lessons to authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, locale) on public.profiles to authenticated;
grant select, insert, delete on public.user_roles to authenticated;
grant select, insert on public.submissions to authenticated;
grant select, insert on public.lesson_views to authenticated;
grant select on public.app_settings, public.integration_adapters to authenticated;
grant update on public.app_settings, public.integration_adapters to authenticated;
grant select on public.audit_logs to authenticated;
grant all on public.faculties, public.courses, public.lessons, public.profiles, public.user_roles,
  public.submissions, public.lesson_views, public.guest_sessions, public.guest_views,
  public.app_settings, public.integration_adapters, public.audit_logs to service_role;

alter table public.faculties enable row level security;
alter table public.courses enable row level security;
alter table public.lessons enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.submissions enable row level security;
alter table public.lesson_views enable row level security;
alter table public.guest_sessions enable row level security;
alter table public.guest_views enable row level security;
alter table public.app_settings enable row level security;
alter table public.integration_adapters enable row level security;
alter table public.audit_logs enable row level security;

-- ===== Authorization helpers =====
create or replace function public.session_ok(_uid uuid)
returns boolean language sql stable security definer set search_path = public, auth as $$
  select _uid is not null
    and exists (select 1 from public.profiles p where p.id = _uid and p.status = 'active')
    and (
      coalesce(auth.jwt()->>'aal','aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = _uid and f.status = 'verified')
    )
$$;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.is_admin(_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and public.has_role(_uid, 'admin')
$$;

-- role on a course, either directly or via the course's faculty
create or replace function public.has_course_role(_uid uuid, _course uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles r
    join public.courses c on c.id = _course
    where r.user_id = _uid and r.role = _role
      and (r.course_id = _course or r.faculty_id = c.faculty_id)
  )
$$;

create or replace function public.can_view_course(_uid uuid, _course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and (
    public.has_role(_uid,'admin')
    or public.has_course_role(_uid,_course,'instructor')
    or public.has_course_role(_uid,_course,'learner')
    or public.has_course_role(_uid,_course,'observer')
  )
$$;

create or replace function public.can_teach_course(_uid uuid, _course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and (
    public.has_role(_uid,'admin') or public.has_course_role(_uid,_course,'instructor')
  )
$$;

create or replace function public.can_submit_course(_uid uuid, _course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and public.has_course_role(_uid,_course,'learner')
$$;

-- ===== Policies =====
create policy "faculties read" on public.faculties for select to authenticated using (public.session_ok(auth.uid()));
create policy "faculties admin write" on public.faculties for all to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "courses read scoped" on public.courses for select to authenticated using (public.can_view_course(auth.uid(), id));
create policy "courses admin insert" on public.courses for insert to authenticated with check (public.is_admin(auth.uid()));
create policy "courses admin delete" on public.courses for delete to authenticated using (public.is_admin(auth.uid()));
create policy "courses teach update" on public.courses for update to authenticated
  using (public.can_teach_course(auth.uid(), id)) with check (public.can_teach_course(auth.uid(), id));

create policy "lessons read scoped" on public.lessons for select to authenticated using (public.can_view_course(auth.uid(), course_id));
create policy "lessons teach insert" on public.lessons for insert to authenticated with check (public.can_teach_course(auth.uid(), course_id));
create policy "lessons teach update" on public.lessons for update to authenticated
  using (public.can_teach_course(auth.uid(), course_id)) with check (public.can_teach_course(auth.uid(), course_id));
create policy "lessons teach delete" on public.lessons for delete to authenticated using (public.can_teach_course(auth.uid(), course_id));

create policy "profiles read own or admin" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin(auth.uid()));
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "roles read own or admin" on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));
create policy "roles admin insert" on public.user_roles for insert to authenticated with check (public.is_admin(auth.uid()));
create policy "roles admin delete" on public.user_roles for delete to authenticated using (public.is_admin(auth.uid()));

create policy "submissions read" on public.submissions for select to authenticated
  using ((user_id = auth.uid() and public.session_ok(auth.uid())) or public.can_teach_course(auth.uid(), course_id)
         or (public.session_ok(auth.uid()) and public.has_course_role(auth.uid(), course_id, 'observer')));
create policy "submissions learner insert" on public.submissions for insert to authenticated
  with check (user_id = auth.uid() and public.can_submit_course(auth.uid(), course_id));

create policy "views read own" on public.lesson_views for select to authenticated using (user_id = auth.uid());
create policy "views insert own" on public.lesson_views for insert to authenticated
  with check (user_id = auth.uid() and source = 'account'
    and public.can_view_course(auth.uid(), (select course_id from public.lessons l where l.id = lesson_id)));

create policy "settings read" on public.app_settings for select to authenticated using (public.session_ok(auth.uid()));
create policy "settings admin update" on public.app_settings for update to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "integrations read" on public.integration_adapters for select to authenticated using (public.session_ok(auth.uid()));
create policy "integrations admin update" on public.integration_adapters for update to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "audit admin read" on public.audit_logs for select to authenticated using (public.is_admin(auth.uid()));
-- guest_sessions / guest_views: no policies -> server-only via service role

-- ===== Audit trigger =====
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_reason text := null;
begin
  if tg_table_name = 'profiles' and tg_op = 'UPDATE' then
    v_reason := new.status_reason;
  end if;
  insert into public.audit_logs(actor_id, action, table_name, record_id, reason, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name,
          coalesce(v_new->>'id', v_old->>'id', v_new->>'key', v_old->>'key'),
          v_reason, v_old, v_new);
  return coalesce(new, old);
end $$;

create trigger audit_profiles after update on public.profiles for each row execute function public.audit_row();
create trigger audit_user_roles after insert or delete on public.user_roles for each row execute function public.audit_row();
create trigger audit_courses after insert or update or delete on public.courses for each row execute function public.audit_row();
create trigger audit_lessons after insert or update or delete on public.lessons for each row execute function public.audit_row();
create trigger audit_faculties after insert or update or delete on public.faculties for each row execute function public.audit_row();
create trigger audit_settings after update on public.app_settings for each row execute function public.audit_row();
create trigger audit_integrations after update on public.integration_adapters for each row execute function public.audit_row();

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
create trigger touch_profiles before update on public.profiles for each row execute function public.touch_updated_at();
create trigger touch_lessons before update on public.lessons for each row execute function public.touch_updated_at();

-- ===== Signup: create profile, approval mode, learner base role, first-user bootstrap admin =====
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_mode text;
  v_first boolean;
begin
  select value->>'mode' into v_mode from public.app_settings where key = 'signup_approval';
  select not exists (select 1 from public.user_roles where role = 'admin') into v_first;
  insert into public.profiles(id, email, full_name, status)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name',''),
          case when v_first or coalesce(v_mode,'review') = 'auto' then 'active'::public.account_status else 'pending'::public.account_status end);
  if v_first then
    insert into public.user_roles(user_id, role) values (new.id, 'admin');
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ===== Default settings & adapters (all DEMO until verified) =====
insert into public.app_settings(key, value) values
  ('signup_approval', '{"mode":"review"}'),
  ('captcha', '{"required":false}'),
  ('guest_preview', '{"enabled":true,"session_minutes":30,"max_lessons":3}');

insert into public.integration_adapters(key, name_th, name_en, notes) values
  ('openedx','Open edX','Open edX','รอ URL และ OAuth client ของ Open edX'),
  ('registrar','ระบบทะเบียน','Registrar','รอ API และสิทธิ์จากสำนักส่งเสริมวิชาการ'),
  ('payment','ระบบชำระเงิน','Payment','รอบัญชีผู้ให้บริการชำระเงิน'),
  ('email','อีเมล','Email','ใช้อีเมลยืนยันตัวตนของระบบเท่านั้น'),
  ('line','LINE','LINE','รอ Channel access token'),
  ('ai','AI','AI','ยังไม่เปิดใช้'),
  ('thaid','ThaID','ThaID','รอการอนุมัติจากกรมการปกครองและ credentials'),
  ('captcha','CAPTCHA','CAPTCHA','รอ site key/secret key');

-- ===== DEMO seed data (flagged is_demo) =====
insert into public.faculties(id, code, name_th, name_en, is_demo) values
  ('11111111-0000-0000-0000-000000000001','DEMO-ENG','คณะวิศวกรรมศาสตร์ (DEMO)','Faculty of Engineering (DEMO)', true),
  ('11111111-0000-0000-0000-000000000002','DEMO-BUS','คณะบริหารธุรกิจ (DEMO)','Faculty of Business (DEMO)', true);
insert into public.courses(id, faculty_id, code, title_th, title_en, is_public_preview, is_demo) values
  ('22222222-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','DEMO-ENG101','พื้นฐานวิศวกรรม (DEMO)','Intro to Engineering (DEMO)', true, true),
  ('22222222-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','DEMO-ENG202','วงจรไฟฟ้า (DEMO)','Electric Circuits (DEMO)', false, true),
  ('22222222-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000002','DEMO-BUS101','หลักการตลาด (DEMO)','Principles of Marketing (DEMO)', true, true);
insert into public.lessons(course_id, title_th, title_en, body, is_public, position, is_demo) values
  ('22222222-0000-0000-0000-000000000001','บทที่ 1 แนะนำวิชา (DEMO)','Lesson 1 Overview (DEMO)','เนื้อหาตัวอย่างสำหรับทดสอบระบบ (DEMO)', true, 1, true),
  ('22222222-0000-0000-0000-000000000001','บทที่ 2 ความปลอดภัย (DEMO)','Lesson 2 Safety (DEMO)','เนื้อหาตัวอย่างสำหรับทดสอบระบบ (DEMO)', true, 2, true),
  ('22222222-0000-0000-0000-000000000001','บทที่ 3 เฉพาะสมาชิก (DEMO)','Lesson 3 Members (DEMO)','เนื้อหาเฉพาะสมาชิก (DEMO)', false, 3, true),
  ('22222222-0000-0000-0000-000000000002','บทที่ 1 กฎของโอห์ม (DEMO)','Lesson 1 Ohm''s law (DEMO)','เนื้อหาตัวอย่าง (DEMO)', false, 1, true),
  ('22222222-0000-0000-0000-000000000003','บทที่ 1 ส่วนประสมการตลาด (DEMO)','Lesson 1 Marketing mix (DEMO)','เนื้อหาตัวอย่าง (DEMO)', true, 1, true),
  ('22222222-0000-0000-0000-000000000003','บทที่ 2 ลูกค้าเป้าหมาย (DEMO)','Lesson 2 Target customers (DEMO)','เนื้อหาตัวอย่าง (DEMO)', true, 2, true);