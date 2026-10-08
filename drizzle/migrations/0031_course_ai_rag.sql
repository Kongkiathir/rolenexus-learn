-- Module 11: Course AI assistant (RAG = retrieval-augmented generation; NOT fine-tuning)
create extension if not exists vector with schema extensions;

create table public.ai_course_settings (
  course_id uuid primary key references public.courses(id) on delete cascade,
  enabled boolean not null default true,
  monthly_token_budget integer not null default 500000 check (monthly_token_budget between 0 and 100000000),
  user_hourly_limit integer not null default 20 check (user_hourly_limit between 1 and 1000),
  retention_days integer not null default 180 check (retention_days between 1 and 1825),
  min_similarity numeric not null default 0.55 check (min_similarity between 0 and 1),
  price_in_per_m numeric check (price_in_per_m >= 0),
  price_out_per_m numeric check (price_out_per_m >= 0),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.ai_course_settings to authenticated;
grant all on public.ai_course_settings to service_role;
alter table public.ai_course_settings enable row level security;
create policy "ai settings teach read" on public.ai_course_settings for select to authenticated using (public.can_teach_course(auth.uid(), course_id));
create policy "ai settings teach ins" on public.ai_course_settings for insert to authenticated with check (public.can_teach_course(auth.uid(), course_id) and public.session_ok(auth.uid()));
create policy "ai settings teach upd" on public.ai_course_settings for update to authenticated using (public.can_teach_course(auth.uid(), course_id)) with check (public.can_teach_course(auth.uid(), course_id) and public.session_ok(auth.uid()));

create table public.ai_sources (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  kind text not null check (kind in ('lesson','pdf','text')),
  lesson_id uuid references public.lessons(id) on delete cascade,
  asset_id uuid references public.media_assets(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  body text check (body is null or char_length(body) <= 200000),
  status text not null default 'queued' check (status in ('queued','processing','ready','failed','withdrawn')),
  error text,
  chunk_count integer not null default 0,
  page_count integer,
  approved_by uuid default auth.uid(),
  approved_at timestamptz not null default now(),
  ingested_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_sources_course_idx on public.ai_sources(course_id);
grant select, insert, update, delete on public.ai_sources to authenticated;
grant all on public.ai_sources to service_role;
alter table public.ai_sources enable row level security;
create policy "ai src teach read" on public.ai_sources for select to authenticated using (public.can_teach_course(auth.uid(), course_id));
create policy "ai src teach ins" on public.ai_sources for insert to authenticated with check (public.can_teach_course(auth.uid(), course_id) and public.session_ok(auth.uid()) and status = 'queued' and approved_by = auth.uid());
create policy "ai src teach upd" on public.ai_sources for update to authenticated using (public.can_teach_course(auth.uid(), course_id)) with check (public.can_teach_course(auth.uid(), course_id) and public.session_ok(auth.uid()));
create policy "ai src teach del" on public.ai_sources for delete to authenticated using (public.can_teach_course(auth.uid(), course_id) and public.session_ok(auth.uid()));

-- clients may only edit content fields; status changes come from the server ingestion path (service role)
create or replace function public.guard_ai_source() returns trigger language plpgsql set search_path = public as $$
begin
  if current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role' then
    new.updated_at := now(); return new;
  end if;
  if tg_op = 'INSERT' then
    if new.kind = 'lesson' and (new.lesson_id is null or not exists (select 1 from public.lessons where id = new.lesson_id and course_id = new.course_id)) then raise exception 'invalid_lesson'; end if;
    if new.kind = 'pdf' and (new.asset_id is null or not exists (select 1 from public.media_assets where id = new.asset_id and course_id = new.course_id and kind = 'pdf')) then raise exception 'invalid_asset'; end if;
    if new.kind = 'text' and coalesce(btrim(new.body),'') = '' then raise exception 'body_required'; end if;
    new.chunk_count := 0; new.error := null; new.ingested_at := null;
    return new;
  end if;
  if new.course_id <> old.course_id or new.kind <> old.kind or new.lesson_id is distinct from old.lesson_id or new.asset_id is distinct from old.asset_id
     or new.chunk_count <> old.chunk_count or new.ingested_at is distinct from old.ingested_at or new.error is distinct from old.error then
    raise exception 'protected_fields';
  end if;
  -- teachers may withdraw, or re-queue after editing (re-approval)
  if new.status <> old.status and new.status not in ('withdrawn','queued') then raise exception 'protected_fields'; end if;
  if new.status = 'queued' and (new.title <> old.title or new.body is distinct from old.body or old.status <> 'queued') then
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger guard_ai_source before insert or update on public.ai_sources for each row execute function public.guard_ai_source();

create table public.ai_chunks (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.ai_sources(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  page integer,
  ord integer not null,
  content text not null,
  embedding extensions.vector(3072) not null,
  created_at timestamptz not null default now()
);
create index ai_chunks_course_idx on public.ai_chunks(course_id);
create index ai_chunks_source_idx on public.ai_chunks(source_id);
create index ai_chunks_hnsw on public.ai_chunks using hnsw ((embedding::extensions.halfvec(3072)) extensions.halfvec_cosine_ops);
grant all on public.ai_chunks to service_role;
alter table public.ai_chunks enable row level security;
-- no client policies: chunks are reachable only through ai_match (permission-checked) and server code

create or replace function public.ai_source_withdrawn() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'withdrawn' and old.status <> 'withdrawn' then
    delete from public.ai_chunks where source_id = new.id;
    update public.ai_sources set chunk_count = 0 where id = new.id and chunk_count <> 0;
  elsif new.status = 'queued' and old.status <> 'queued' then
    delete from public.ai_chunks where source_id = new.id;
  end if;
  return new;
end $$;
create trigger ai_source_withdrawn after update of status on public.ai_sources for each row execute function public.ai_source_withdrawn();

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null,
  mode text not null check (mode in ('normal','chat')),
  title text not null default '',
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create index ai_conv_user_idx on public.ai_conversations(user_id, course_id, last_at desc);
grant select, delete on public.ai_conversations to authenticated;
grant all on public.ai_conversations to service_role;
alter table public.ai_conversations enable row level security;
create policy "ai conv own read" on public.ai_conversations for select to authenticated using (user_id = auth.uid());
create policy "ai conv own del" on public.ai_conversations for delete to authenticated using (user_id = auth.uid());

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  citations jsonb not null default '[]'::jsonb,
  refused boolean not null default false,
  refusal_reason text,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  created_at timestamptz not null default now()
);
create index ai_msg_conv_idx on public.ai_messages(conversation_id, created_at);
grant select on public.ai_messages to authenticated;
grant all on public.ai_messages to service_role;
alter table public.ai_messages enable row level security;
create policy "ai msg own read" on public.ai_messages for select to authenticated
  using (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = auth.uid()));

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid,
  kind text not null check (kind in ('ask','embed_query','ingest','faq','draft')),
  model text not null,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  created_at timestamptz not null default now()
);
create index ai_usage_course_idx on public.ai_usage(course_id, created_at);
create index ai_usage_user_idx on public.ai_usage(user_id, course_id, created_at);
grant select on public.ai_usage to authenticated;
grant all on public.ai_usage to service_role;
alter table public.ai_usage enable row level security;
create policy "ai usage teach read" on public.ai_usage for select to authenticated using (public.can_teach_course(auth.uid(), course_id));

create table public.ai_drafts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  kind text not null check (kind in ('explanation','question')),
  topic text not null,
  payload jsonb not null,
  citations jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft','approved','rejected')),
  created_by uuid not null,
  decided_by uuid,
  decided_at timestamptz,
  note text,
  published_ref uuid,
  created_at timestamptz not null default now()
);
create index ai_drafts_course_idx on public.ai_drafts(course_id, status);
grant select on public.ai_drafts to authenticated;
grant all on public.ai_drafts to service_role;
alter table public.ai_drafts enable row level security;
create policy "ai drafts teach read" on public.ai_drafts for select to authenticated using (public.can_teach_course(auth.uid(), course_id));

create table public.ai_faq_reports (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  period_days integer not null,
  sample_size integer not null,
  data jsonb not null,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
grant select on public.ai_faq_reports to authenticated;
grant all on public.ai_faq_reports to service_role;
alter table public.ai_faq_reports enable row level security;
create policy "ai faq teach read" on public.ai_faq_reports for select to authenticated using (public.can_teach_course(auth.uid(), course_id));

create trigger audit_ai_sources after insert or update or delete on public.ai_sources for each row execute function public.audit_row();
create trigger audit_ai_settings after insert or update on public.ai_course_settings for each row execute function public.audit_row();
create trigger audit_ai_drafts after update on public.ai_drafts for each row execute function public.audit_row();

-- ===== gate: permission + enabled + rate limit + monthly token budget (called as the end user) =====
create or replace function public.ai_gate(_course uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); s public.ai_course_settings; used bigint; recent int;
begin
  if not public.session_ok(uid) or not public.can_view_course(uid, _course) then raise exception 'not_authorized'; end if;
  select * into s from public.ai_course_settings where course_id = _course;
  if not found then s := row(_course, true, 500000, 20, 180, 0.55, null, null, null, now())::public.ai_course_settings; end if;
  if not s.enabled then raise exception 'ai_disabled'; end if;
  select count(*) into recent from public.ai_usage where user_id = uid and course_id = _course and kind = 'ask' and created_at > now() - interval '1 hour';
  if recent >= s.user_hourly_limit then raise exception 'ai_rate_limited'; end if;
  select coalesce(sum(tokens_in + tokens_out), 0) into used from public.ai_usage
   where course_id = _course and created_at >= date_trunc('month', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok';
  if used >= s.monthly_token_budget then raise exception 'ai_budget_exhausted'; end if;
  return jsonb_build_object('min_similarity', s.min_similarity, 'remaining_tokens', s.monthly_token_budget - used, 'hourly_left', s.user_hourly_limit - recent);
end $$;
revoke all on function public.ai_gate(uuid) from public, anon;
grant execute on function public.ai_gate(uuid) to authenticated;

-- ===== retrieval: always scoped to ONE course and re-checks permission + per-lesson visibility =====
create or replace function public.ai_match(_course uuid, _embedding text, _k integer default 8)
returns table(chunk_id uuid, source_id uuid, lesson_id uuid, source_title text, lesson_title text, page integer, content text, similarity double precision)
language plpgsql stable security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); q extensions.halfvec(3072);
begin
  if not public.session_ok(uid) or not public.can_view_course(uid, _course) then raise exception 'not_authorized'; end if;
  q := _embedding::extensions.vector(3072)::extensions.halfvec(3072);
  return query
    select c.id, c.source_id, c.lesson_id, s.title, l.title_th, c.page, c.content,
           1 - (c.embedding::extensions.halfvec(3072) <=> q)
      from public.ai_chunks c
      join public.ai_sources s on s.id = c.source_id and s.status = 'ready'
      left join public.lessons l on l.id = c.lesson_id
     where c.course_id = _course
       and (c.lesson_id is null or public.can_view_lesson(uid, c.lesson_id))
     order by c.embedding::extensions.halfvec(3072) <=> q
     limit least(greatest(coalesce(_k, 8), 1), 20);
end $$;
revoke all on function public.ai_match(uuid, text, integer) from public, anon;
grant execute on function public.ai_match(uuid, text, integer) to authenticated;

-- questions asked in a course (no user ids) for the FAQ report; teachers only
create or replace function public.ai_course_questions(_course uuid, _days integer)
returns table(content text, refused boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.session_ok(auth.uid()) or not public.can_teach_course(auth.uid(), _course) then raise exception 'not_authorized'; end if;
  return query
    select u.content, coalesce(a.refused, false), u.created_at
      from public.ai_messages u
      join public.ai_conversations c on c.id = u.conversation_id and c.course_id = _course
      left join lateral (select m.refused from public.ai_messages m where m.conversation_id = u.conversation_id and m.role = 'assistant' and m.created_at >= u.created_at order by m.created_at limit 1) a on true
     where u.role = 'user' and u.created_at > now() - make_interval(days => least(greatest(_days, 1), 365))
     order by u.created_at desc limit 400;
end $$;
revoke all on function public.ai_course_questions(uuid, integer) from public, anon;
grant execute on function public.ai_course_questions(uuid, integer) to authenticated;

-- usage + cost per course (cost only when the course has prices set; otherwise null = not configured)
create or replace function public.ai_usage_summary(_course uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.ai_course_settings; m_start timestamptz := date_trunc('month', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok'; r jsonb;
begin
  if not public.session_ok(auth.uid()) or not public.can_teach_course(auth.uid(), _course) then raise exception 'not_authorized'; end if;
  select * into s from public.ai_course_settings where course_id = _course;
  select jsonb_build_object(
    'month_start', m_start, 'computed_at', now(),
    'tokens_in', coalesce(sum(tokens_in),0), 'tokens_out', coalesce(sum(tokens_out),0),
    'requests', count(*) filter (where kind = 'ask'),
    'by_kind', coalesce((select jsonb_object_agg(kind, t) from (select kind, sum(tokens_in+tokens_out) t from public.ai_usage where course_id = _course and created_at >= m_start group by kind) x), '{}'::jsonb),
    'budget', coalesce(s.monthly_token_budget, 500000),
    'cost', case when s.price_in_per_m is null or s.price_out_per_m is null then null
                 else round((coalesce(sum(tokens_in),0) * s.price_in_per_m + coalesce(sum(tokens_out),0) * s.price_out_per_m) / 1000000.0, 4) end,
    'cost_formula', 'tokens_in × price_in/1M + tokens_out × price_out/1M (ราคาที่ผู้ดูแลกำหนด)')
  into r from public.ai_usage where course_id = _course and created_at >= m_start;
  return r;
end $$;
revoke all on function public.ai_usage_summary(uuid) from public, anon;
grant execute on function public.ai_usage_summary(uuid) to authenticated;

-- teacher decides an AI draft. Approval copies it into the question bank / a DRAFT text lesson; nothing is published automatically.
create or replace function public.ai_decide_draft(_draft uuid, _approve boolean, _note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare d public.ai_drafts; ref uuid; p jsonb;
begin
  select * into d from public.ai_drafts where id = _draft for update;
  if not found then raise exception 'not_found'; end if;
  if not public.session_ok(auth.uid()) or not public.can_teach_course(auth.uid(), d.course_id) then raise exception 'not_authorized'; end if;
  if d.status <> 'draft' then raise exception 'already_decided'; end if;
  p := d.payload;
  if _approve then
    if d.kind = 'question' then
      insert into public.questions(course_id, kind, prompt, content, answer_key, explanation, difficulty, is_active, created_by)
      values (d.course_id, 'mcq', p->>'prompt', jsonb_build_object('choices', p->'choices'), jsonb_build_object('correct', p->'correct'),
              coalesce(p->>'explanation',''), coalesce(p->>'difficulty','medium'), true, auth.uid()) returning id into ref;
    else
      insert into public.lessons(course_id, kind, status, title_th, title_en, body, position)
      values (d.course_id, 'text', 'draft', left(p->>'title', 200), left(p->>'title', 200), p->>'body',
              coalesce((select max(position)+1 from public.lessons where course_id = d.course_id), 1)) returning id into ref;
    end if;
  end if;
  update public.ai_drafts set status = case when _approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(),
    note = nullif(btrim(coalesce(_note,'')), ''), published_ref = ref where id = _draft;
  return ref;
end $$;
revoke all on function public.ai_decide_draft(uuid, boolean, text) from public, anon;
grant execute on function public.ai_decide_draft(uuid, boolean, text) to authenticated;

-- retention purge (daily)
create or replace function public.ai_purge_expired() returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.ai_conversations c
   using public.courses co left join public.ai_course_settings s on s.course_id = co.id
   where co.id = c.course_id and c.last_at < now() - make_interval(days => coalesce(s.retention_days, 180));
  get diagnostics n = row_count;
  delete from public.ai_usage where created_at < now() - interval '2 years';
  return n;
end $$;
revoke all on function public.ai_purge_expired() from public, anon, authenticated;
select cron.schedule('ai-purge-expired', '15 3 * * *', $$select public.ai_purge_expired();$$);