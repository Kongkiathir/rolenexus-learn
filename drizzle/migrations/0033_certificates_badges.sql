-- Module 12: certificates & badges. Signature IMAGES are pictures only; no cryptographic (PAdES) signing exists yet.
insert into public.app_settings(key, value) values ('certificate_verify_base', '"https://rus-edx.site"'::jsonb) on conflict (key) do nothing;

create table public.certificate_templates (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('course_certificate','program_certificate','micro_badge')),
  faculty_id uuid not null references public.faculties(id) on delete cascade,
  course_id uuid references public.courses(id) on delete cascade,
  program_id uuid references public.programs(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  title_th text not null default 'ประกาศนียบัตร' check (char_length(title_th) between 1 and 200),
  title_en text not null default 'Certificate of Completion' check (char_length(title_en) <= 200),
  body_th text not null default 'ได้ผ่านการเรียนรายวิชา' check (char_length(body_th) <= 1000),
  logo_path text,
  primary_color text not null default '#1f4d3a' check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  accent_color text not null default '#b8912f' check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  number_prefix text not null default 'RUS' check (number_prefix ~ '^[A-Z0-9]{2,10}$'),
  signers jsonb not null default '[]'::jsonb,
  public_name_mode text not null default 'full' check (public_name_mode in ('full','initials')),
  active boolean not null default true,
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not (course_id is not null and program_id is not null)),
  check (kind <> 'course_certificate' or program_id is null),
  check (kind = 'course_certificate' or course_id is null)
);
create index cert_tpl_scope_idx on public.certificate_templates(kind, faculty_id, course_id, program_id) where active;

create or replace function public.cert_can_manage(_uid uuid, _faculty uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.session_ok(_uid) and (public.is_admin(_uid) or public.is_faculty_admin(_uid, _faculty))
$$;

create or replace function public.validate_cert_template() returns trigger language plpgsql set search_path = public as $$
declare s jsonb;
begin
  if new.course_id is not null and public.course_faculty(new.course_id) <> new.faculty_id then raise exception 'scope_mismatch'; end if;
  if new.program_id is not null and not exists (select 1 from public.programs where id = new.program_id and faculty_id = new.faculty_id) then raise exception 'scope_mismatch'; end if;
  if new.program_id is not null and (select kind from public.programs where id = new.program_id) = 'micro_module' and new.kind <> 'micro_badge' then raise exception 'micro_module_needs_badge'; end if;
  if jsonb_typeof(new.signers) <> 'array' or jsonb_array_length(new.signers) > 3 then raise exception 'invalid_signers'; end if;
  for s in select * from jsonb_array_elements(new.signers) loop
    if coalesce(btrim(s->>'name'),'') = '' or coalesce(btrim(s->>'position'),'') = '' or char_length(s->>'name') > 120 or char_length(s->>'position') > 160 then raise exception 'invalid_signers'; end if;
    if s->>'signature_path' is not null and s->>'signature_path' not like new.faculty_id::text || '/%' then raise exception 'invalid_signers'; end if;
  end loop;
  if new.logo_path is not null and new.logo_path not like new.faculty_id::text || '/%' then raise exception 'invalid_logo'; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger validate_cert_template before insert or update on public.certificate_templates for each row execute function public.validate_cert_template();

grant select, insert, update, delete on public.certificate_templates to authenticated;
grant all on public.certificate_templates to service_role;
alter table public.certificate_templates enable row level security;
create policy "cert tpl read" on public.certificate_templates for select to authenticated using (public.cert_can_manage(auth.uid(), faculty_id));
create policy "cert tpl ins" on public.certificate_templates for insert to authenticated with check (public.cert_can_manage(auth.uid(), faculty_id));
create policy "cert tpl upd" on public.certificate_templates for update to authenticated using (public.cert_can_manage(auth.uid(), faculty_id)) with check (public.cert_can_manage(auth.uid(), faculty_id));
create trigger audit_cert_templates after insert or update or delete on public.certificate_templates for each row execute function public.audit_row();

create table public.certificate_counters (prefix text not null, year int not null, n int not null default 0, primary key (prefix, year));
grant all on public.certificate_counters to service_role;
alter table public.certificate_counters enable row level security;

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  serial text not null unique,
  verify_code text not null unique,
  kind text not null check (kind in ('course_certificate','program_certificate','micro_badge')),
  template_id uuid not null references public.certificate_templates(id),
  user_id uuid not null,
  ref_id uuid not null,
  course_id uuid references public.courses(id),
  run_id uuid references public.course_runs(id),
  program_id uuid references public.programs(id),
  faculty_id uuid not null references public.faculties(id),
  recipient_name text not null,
  title_th text not null,
  title_en text not null,
  snapshot jsonb not null,
  issued_at timestamptz not null default now(),
  issued_by uuid not null,
  status text not null default 'valid' check (status in ('valid','revoked','superseded')),
  status_reason text,
  status_changed_at timestamptz,
  status_changed_by uuid,
  superseded_by uuid references public.certificates(id),
  replaces uuid references public.certificates(id),
  is_demo boolean not null default false
);
create unique index certificates_one_valid on public.certificates(user_id, kind, ref_id) where status = 'valid';
create index certificates_user_idx on public.certificates(user_id);
grant select on public.certificates to authenticated;
grant all on public.certificates to service_role;
alter table public.certificates enable row level security;
create policy "cert own read" on public.certificates for select to authenticated using (user_id = auth.uid() or public.cert_can_manage(auth.uid(), faculty_id));
create trigger audit_certificates after insert or update on public.certificates for each row execute function public.audit_row();

create policy "cert tpl del" on public.certificate_templates for delete to authenticated
  using (public.cert_can_manage(auth.uid(), faculty_id) and not exists (select 1 from public.certificates c where c.template_id = certificate_templates.id));

create table public.credential_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  slug text not null unique default replace(gen_random_uuid()::text, '-', ''),
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.credential_collections to authenticated;
grant all on public.credential_collections to service_role;
alter table public.credential_collections enable row level security;
create policy "coll own" on public.credential_collections for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.session_ok(auth.uid()));

create table public.collection_items (
  collection_id uuid not null references public.credential_collections(id) on delete cascade,
  certificate_id uuid not null references public.certificates(id) on delete cascade,
  position int not null default 0,
  primary key (collection_id, certificate_id)
);
grant select, insert, update, delete on public.collection_items to authenticated;
grant all on public.collection_items to service_role;
alter table public.collection_items enable row level security;
create policy "coll items own" on public.collection_items for all to authenticated
  using (exists (select 1 from public.credential_collections c where c.id = collection_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.credential_collections c where c.id = collection_id and c.user_id = auth.uid())
          and exists (select 1 from public.certificates x where x.id = certificate_id and x.user_id = auth.uid()));

create or replace function public.cert_course_pass(_uid uuid, _course uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select og.run_id from public.official_grades og
    join public.course_runs r on r.id = og.run_id and r.course_id = _course
    join public.gradebooks g on g.run_id = og.run_id and g.status = 'published'
   where og.user_id = _uid and og.is_current and og.letter is not null and og.letter not in ('F','U')
   order by og.created_at desc limit 1
$$;
revoke all on function public.cert_course_pass(uuid, uuid) from public, anon, authenticated;

create or replace function public.cert_program_pass(_uid uuid, _program uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare p public.programs; req_total int; req_pass int; el_total int; el_pass int;
begin
  select * into p from public.programs where id = _program;
  if not found then return false; end if;
  select count(*) filter (where pc.requirement = 'required'),
         count(*) filter (where pc.requirement = 'required' and public.cert_course_pass(_uid, pc.course_id) is not null),
         count(*) filter (where pc.requirement = 'elective'),
         count(*) filter (where pc.requirement = 'elective' and public.cert_course_pass(_uid, pc.course_id) is not null)
    into req_total, req_pass, el_total, el_pass
    from public.program_courses pc where pc.program_id = _program;
  if req_total + el_total = 0 then return false; end if;
  return req_pass = req_total and el_pass >= least(coalesce(p.min_electives, 0), el_total) and (req_total > 0 or el_pass > 0);
end $$;
revoke all on function public.cert_program_pass(uuid, uuid) from public, anon, authenticated;

create or replace function public.cert_pick_template(_kind text, _faculty uuid, _course uuid, _program uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.certificate_templates
   where active and kind = _kind and faculty_id = _faculty
     and ((_course is not null and course_id = _course) or (_program is not null and program_id = _program) or (course_id is null and program_id is null))
   order by (course_id is not null or program_id is not null) desc, updated_at desc limit 1
$$;

create or replace function public.cert_create(_user uuid, _kind text, _ref uuid, _actor uuid, _replaces uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare fac uuid; crs uuid; prg uuid; run uuid; t public.certificate_templates; rname text; yr int; n int; nid uuid; tth text; ten text; fname text; demo boolean := false;
begin
  if _kind = 'course_certificate' then
    crs := _ref; run := public.cert_course_pass(_user, _ref);
    if run is null then raise exception 'not_eligible'; end if;
    select faculty_id, title_th, coalesce(nullif(title_en,''), title_th), is_demo into fac, tth, ten, demo from public.courses where id = _ref;
  else
    prg := _ref;
    if (select kind from public.programs where id = _ref) = 'micro_module' then
      if _kind <> 'micro_badge' then raise exception 'micro_module_needs_badge'; end if;
    elsif _kind <> 'program_certificate' then raise exception 'not_eligible'; end if;
    if not public.cert_program_pass(_user, _ref) then raise exception 'not_eligible'; end if;
    select faculty_id, title_th, coalesce(nullif(title_en,''), title_th), is_demo into fac, tth, ten, demo from public.programs where id = _ref;
  end if;
  select * into t from public.certificate_templates where id = public.cert_pick_template(_kind, fac, crs, prg);
  if not found then raise exception 'no_template'; end if;
  select btrim(full_name) into rname from public.profiles where id = _user;
  if coalesce(rname, '') = '' then raise exception 'recipient_name_required'; end if;
  select name_th into fname from public.faculties where id = fac;
  yr := extract(year from now() at time zone 'Asia/Bangkok')::int;
  insert into public.certificate_counters as cc (prefix, year, n) values (t.number_prefix, yr, 1)
    on conflict (prefix, year) do update set n = cc.n + 1 returning cc.n into n;
  insert into public.certificates(serial, verify_code, kind, template_id, user_id, ref_id, course_id, run_id, program_id, faculty_id,
    recipient_name, title_th, title_en, snapshot, issued_by, replaces, is_demo)
  values (t.number_prefix || case when demo or t.is_demo then '-DEMO' else '' end || '-' || yr || '-' || lpad(n::text, 6, '0'),
    replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
    _kind, t.id, _user, _ref, crs, run, prg, fac, rname, tth, ten,
    jsonb_build_object('template', jsonb_build_object('title_th', t.title_th, 'title_en', t.title_en, 'body_th', t.body_th, 'primary_color', t.primary_color,
        'accent_color', t.accent_color, 'logo_path', t.logo_path, 'signers', t.signers, 'public_name_mode', t.public_name_mode),
      'faculty_name', fname, 'term', (select term from public.course_runs where id = run),
      'digital_signature', 'not_supported'),
    _actor, _replaces, demo or t.is_demo)
  returning id into nid;
  return nid;
end $$;
revoke all on function public.cert_create(uuid, text, uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.issue_certificate(_user uuid, _kind text, _ref uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); fac uuid; existing uuid; nid uuid;
begin
  if not public.session_ok(uid) then raise exception 'not_authorized'; end if;
  if _kind not in ('course_certificate','program_certificate','micro_badge') then raise exception 'invalid_kind'; end if;
  fac := case when _kind = 'course_certificate' then public.course_faculty(_ref) else (select faculty_id from public.programs where id = _ref) end;
  if fac is null then raise exception 'not_found'; end if;
  if _user <> uid and not public.cert_can_manage(uid, fac) then raise exception 'not_authorized'; end if;
  perform pg_advisory_xact_lock(hashtextextended(_user::text || _kind || _ref::text, 0));
  select c.id into existing from public.certificates c where c.user_id = _user and c.kind = _kind and c.ref_id = _ref and c.status = 'valid';
  if existing is not null then return jsonb_build_object('id', existing, 'duplicate', true); end if;
  nid := public.cert_create(_user, _kind, _ref, uid, null);
  return jsonb_build_object('id', nid, 'duplicate', false);
end $$;
revoke all on function public.issue_certificate(uuid, text, uuid) from public, anon;
grant execute on function public.issue_certificate(uuid, text, uuid) to authenticated;

create or replace function public.revoke_certificate(_id uuid, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.certificates;
begin
  select * into c from public.certificates where id = _id for update;
  if not found then raise exception 'not_found'; end if;
  if not public.cert_can_manage(auth.uid(), c.faculty_id) then raise exception 'not_authorized'; end if;
  if char_length(btrim(coalesce(_reason,''))) < 5 then raise exception 'reason_required'; end if;
  if c.status <> 'valid' then raise exception 'not_valid'; end if;
  update public.certificates set status = 'revoked', status_reason = btrim(_reason), status_changed_at = now(), status_changed_by = auth.uid() where id = _id;
end $$;
revoke all on function public.revoke_certificate(uuid, text) from public, anon;
grant execute on function public.revoke_certificate(uuid, text) to authenticated;

create or replace function public.reissue_certificate(_id uuid, _reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.certificates; nid uuid;
begin
  select * into c from public.certificates where id = _id for update;
  if not found then raise exception 'not_found'; end if;
  if not public.cert_can_manage(auth.uid(), c.faculty_id) then raise exception 'not_authorized'; end if;
  if char_length(btrim(coalesce(_reason,''))) < 5 then raise exception 'reason_required'; end if;
  if c.status <> 'valid' then raise exception 'not_valid'; end if;
  update public.certificates set status = 'superseded', status_reason = btrim(_reason), status_changed_at = now(), status_changed_by = auth.uid() where id = _id;
  nid := public.cert_create(c.user_id, c.kind, c.ref_id, auth.uid(), _id);
  update public.certificates set superseded_by = nid where id = _id;
  return nid;
end $$;
revoke all on function public.reissue_certificate(uuid, text) from public, anon;
grant execute on function public.reissue_certificate(uuid, text) to authenticated;

create or replace function public.my_certificate_eligibility() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if not public.session_ok(uid) then raise exception 'not_authorized'; end if;
  return jsonb_build_object(
    'courses', coalesce((select jsonb_agg(jsonb_build_object('ref', c.id, 'kind', 'course_certificate', 'title', c.title_th, 'code', c.code,
        'has_template', public.cert_pick_template('course_certificate', c.faculty_id, c.id, null) is not null,
        'issued', exists (select 1 from public.certificates x where x.user_id = uid and x.ref_id = c.id and x.status = 'valid')))
      from public.courses c where public.cert_course_pass(uid, c.id) is not null), '[]'::jsonb),
    'programs', coalesce((select jsonb_agg(jsonb_build_object('ref', p.id, 'kind', case when p.kind = 'micro_module' then 'micro_badge' else 'program_certificate' end,
        'title', p.title_th, 'code', p.code,
        'has_template', public.cert_pick_template(case when p.kind = 'micro_module' then 'micro_badge' else 'program_certificate' end, p.faculty_id, null, p.id) is not null,
        'issued', exists (select 1 from public.certificates x where x.user_id = uid and x.ref_id = p.id and x.status = 'valid')))
      from public.programs p where p.is_published and public.cert_program_pass(uid, p.id)), '[]'::jsonb));
end $$;
revoke all on function public.my_certificate_eligibility() from public, anon;
grant execute on function public.my_certificate_eligibility() to authenticated;

create or replace function public.cert_public_name(_name text, _mode text) returns text language sql immutable as $$
  select case when _mode = 'initials'
    then (select string_agg(left(w, 1) || '.', ' ') from unnest(regexp_split_to_array(btrim(_name), '\s+')) w)
    else _name end
$$;

create or replace function public.verify_certificate(_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.certificates; nxt text;
begin
  if _code is null or _code !~ '^[0-9a-f]{40}$' then return jsonb_build_object('found', false); end if;
  select * into c from public.certificates where verify_code = _code;
  if not found then return jsonb_build_object('found', false); end if;
  select verify_code into nxt from public.certificates where id = c.superseded_by;
  return jsonb_build_object('found', true, 'serial', c.serial, 'kind', c.kind, 'status', c.status,
    'recipient', public.cert_public_name(c.recipient_name, c.snapshot->'template'->>'public_name_mode'),
    'title_th', c.title_th, 'title_en', c.title_en, 'faculty', c.snapshot->>'faculty_name', 'term', c.snapshot->>'term',
    'issued_at', c.issued_at, 'status_changed_at', c.status_changed_at, 'superseded_by_code', nxt,
    'signers', (select coalesce(jsonb_agg(jsonb_build_object('name', s->>'name', 'position', s->>'position')), '[]'::jsonb) from jsonb_array_elements(c.snapshot->'template'->'signers') s),
    'digital_signature', 'not_supported', 'is_demo', c.is_demo);
end $$;
revoke all on function public.verify_certificate(text) from public;
grant execute on function public.verify_certificate(text) to anon, authenticated;

create or replace function public.public_collection(_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare col public.credential_collections;
begin
  select * into col from public.credential_collections where slug = _slug and is_public;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'title', col.title,
    'items', coalesce((select jsonb_agg(jsonb_build_object('code', c.verify_code, 'serial', c.serial, 'kind', c.kind, 'title_th', c.title_th,
        'faculty', c.snapshot->>'faculty_name', 'issued_at', c.issued_at, 'status', c.status, 'is_demo', c.is_demo,
        'recipient', public.cert_public_name(c.recipient_name, c.snapshot->'template'->>'public_name_mode')) order by i.position, c.issued_at)
      from public.collection_items i join public.certificates c on c.id = i.certificate_id
      where i.collection_id = col.id and c.status = 'valid'), '[]'::jsonb));
end $$;
revoke all on function public.public_collection(text) from public;
grant execute on function public.public_collection(text) to anon, authenticated;

create policy "cert assets read" on storage.objects for select to authenticated
  using (bucket_id = 'certificate-assets' and public.cert_can_manage(auth.uid(), ((storage.foldername(name))[1])::uuid));
create policy "cert assets ins" on storage.objects for insert to authenticated
  with check (bucket_id = 'certificate-assets' and public.cert_can_manage(auth.uid(), ((storage.foldername(name))[1])::uuid));
create policy "cert assets upd" on storage.objects for update to authenticated
  using (bucket_id = 'certificate-assets' and public.cert_can_manage(auth.uid(), ((storage.foldername(name))[1])::uuid));
create policy "cert assets del" on storage.objects for delete to authenticated
  using (bucket_id = 'certificate-assets' and public.cert_can_manage(auth.uid(), ((storage.foldername(name))[1])::uuid));