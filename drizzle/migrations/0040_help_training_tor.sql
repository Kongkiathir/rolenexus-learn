create table public.training_sessions (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('admin','instructor')),
  title text not null check (length(trim(title)) between 3 and 200),
  mode text not null check (mode in ('onsite','online')),
  location text,
  meeting_url text,
  trainer text not null check (length(trim(trainer)) > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'planned' check (status in ('planned','held','cancelled')),
  quiz_url text,
  evidence_note text,
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (mode <> 'onsite' or coalesce(trim(location),'') <> ''),
  check (mode <> 'online' or coalesce(trim(meeting_url),'') <> '')
);
grant select, insert, update, delete on public.training_sessions to authenticated;
grant all on public.training_sessions to service_role;
alter table public.training_sessions enable row level security;
create policy "admins manage training" on public.training_sessions for all to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create table public.training_attendees (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.training_sessions(id) on delete cascade,
  user_id uuid,
  full_name text not null check (length(trim(full_name)) > 0),
  email text,
  attended boolean,
  eval_score smallint check (eval_score between 1 and 5),
  eval_comment text,
  quiz_score numeric check (quiz_score >= 0),
  quiz_max numeric check (quiz_max > 0),
  created_at timestamptz not null default now(),
  check (quiz_score is null or (quiz_max is not null and quiz_score <= quiz_max))
);
grant select, insert, update, delete on public.training_attendees to authenticated;
grant all on public.training_attendees to service_role;
alter table public.training_attendees enable row level security;
create policy "admins manage attendees" on public.training_attendees for all to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- evidence (attendance, evaluation, quiz, held status) only once the session has really taken place
create or replace function public.guard_training_evidence() returns trigger language plpgsql set search_path = public as $$
declare s public.training_sessions;
begin
  if tg_table_name = 'training_sessions' then
    if new.status = 'held' and new.ends_at > now() then
      raise exception 'TRAINING_NOT_FINISHED: cannot mark a session held before it ends';
    end if;
    if new.status = 'held' and tg_op = 'UPDATE' and not exists (select 1 from public.training_attendees where session_id = new.id and attended) then
      raise exception 'TRAINING_NO_ATTENDANCE: record attendance before marking held';
    end if;
    if new.status = 'held' and tg_op = 'INSERT' then
      raise exception 'TRAINING_NO_ATTENDANCE: create the session, record attendance, then mark held';
    end if;
    return new;
  end if;
  select * into s from public.training_sessions where id = new.session_id;
  if (new.attended is not null or new.eval_score is not null or new.quiz_score is not null) then
    if s.starts_at > now() then raise exception 'TRAINING_NOT_STARTED: evidence can only be recorded after the session starts'; end if;
    if s.status = 'cancelled' then raise exception 'TRAINING_CANCELLED'; end if;
  end if;
  if (new.eval_score is not null or new.quiz_score is not null) and new.attended is distinct from true then
    raise exception 'TRAINING_NOT_ATTENDED: evaluation/quiz require attendance';
  end if;
  return new;
end $$;
create trigger guard_training_session before insert or update on public.training_sessions for each row execute function public.guard_training_evidence();
create trigger guard_training_attendee before insert or update on public.training_attendees for each row execute function public.guard_training_evidence();

create table public.training_videos (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('admin','instructor','learner','observer')),
  topic text not null check (length(trim(topic)) > 0),
  title text not null check (length(trim(title)) > 0),
  url text not null check (url ~ '^https://'),
  duration_seconds integer not null check (duration_seconds between 1 and 300),
  session_id uuid references public.training_sessions(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.training_videos to authenticated;
grant all on public.training_videos to service_role;
alter table public.training_videos enable row level security;
create policy "signed-in read videos" on public.training_videos for select to authenticated using (true);
create policy "admins write videos" on public.training_videos for insert to authenticated with check (public.is_admin(auth.uid()));
create policy "admins update videos" on public.training_videos for update to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy "admins delete videos" on public.training_videos for delete to authenticated using (public.is_admin(auth.uid()));

create table public.helpdesk_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  role_context text not null default 'learner' check (role_context in ('admin','instructor','learner','observer')),
  category text not null default 'general' check (category in ('general','account','course','payment','exam','certificate','technical')),
  subject text not null check (length(trim(subject)) between 3 and 200),
  body text not null check (length(trim(body)) between 10 and 5000),
  status text not null default 'open' check (status in ('open','answered','closed')),
  staff_reply text,
  replied_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.helpdesk_tickets to authenticated;
grant all on public.helpdesk_tickets to service_role;
alter table public.helpdesk_tickets enable row level security;
create policy "own or admin read tickets" on public.helpdesk_tickets for select to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid()));
create policy "create own ticket" on public.helpdesk_tickets for insert to authenticated with check (user_id = auth.uid() and status = 'open' and staff_reply is null);
create policy "admin reply" on public.helpdesk_tickets for update to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create or replace function public.helpdesk_touch() returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if new.staff_reply is distinct from old.staff_reply then new.replied_by := auth.uid(); end if;
  new.user_id := old.user_id; new.subject := old.subject; new.body := old.body;
  return new;
end $$;
create trigger helpdesk_touch before update on public.helpdesk_tickets for each row execute function public.helpdesk_touch();

create table public.tor_items (
  code text primary key,
  sort_order integer not null,
  section text not null,
  title text,
  requirement text,
  implementation text,
  test_ref text,
  evidence text,
  status text not null default 'not_started' check (status in ('not_started','in_progress','blocked','verified')),
  blocker text,
  verified_by uuid,
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);
grant select, update on public.tor_items to authenticated;
grant all on public.tor_items to service_role;
alter table public.tor_items enable row level security;
create policy "admins read tor" on public.tor_items for select to authenticated using (public.is_admin(auth.uid()) or public.is_observer_only(auth.uid()));
create policy "admins update tor" on public.tor_items for update to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create or replace function public.guard_tor_item() returns trigger language plpgsql set search_path = public as $$
begin
  new.code := old.code; new.sort_order := old.sort_order; new.section := old.section;
  new.updated_at := now();
  if new.status = 'verified' then
    if coalesce(trim(new.requirement),'') = '' or coalesce(trim(new.test_ref),'') = '' or coalesce(trim(new.evidence),'') = '' then
      raise exception 'TOR_VERIFY_NEEDS_EVIDENCE: requirement, test result and evidence are all required';
    end if;
    if old.status <> 'verified' or new.evidence is distinct from old.evidence or new.test_ref is distinct from old.test_ref then
      new.verified_by := auth.uid(); new.verified_at := now();
    end if;
  else
    new.verified_by := null; new.verified_at := null;
  end if;
  if new.status = 'blocked' and coalesce(trim(new.blocker),'') = '' then
    raise exception 'TOR_BLOCKED_NEEDS_REASON';
  end if;
  return new;
end $$;
create trigger guard_tor_item before update on public.tor_items for each row execute function public.guard_tor_item();

insert into public.tor_items(code, sort_order, section) values ('4', 0, '4');
insert into public.tor_items(code, sort_order, section) select '5.' || g, g, '5' from generate_series(1,29) g;
insert into public.tor_items(code, sort_order, section) values ('6', 100, '6');

create trigger audit_training_sessions after insert or update or delete on public.training_sessions for each row execute function public.audit_row();
create trigger audit_training_attendees after insert or update or delete on public.training_attendees for each row execute function public.audit_row();
create trigger audit_training_videos after insert or update or delete on public.training_videos for each row execute function public.audit_row();
create trigger audit_helpdesk after update on public.helpdesk_tickets for each row execute function public.audit_row();
create trigger audit_tor_items after update on public.tor_items for each row execute function public.audit_row();