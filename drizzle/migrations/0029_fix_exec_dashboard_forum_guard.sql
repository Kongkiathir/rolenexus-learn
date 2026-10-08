create or replace function public.forum_guard_fields() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated','anon') then
    if tg_table_name = 'forum_threads' then
      if new.accepted_post_id is distinct from old.accepted_post_id or new.is_locked <> old.is_locked
         or new.course_id <> old.course_id or new.author_id <> old.author_id or new.kind <> old.kind or new.is_demo <> old.is_demo then
        raise exception 'protected_field';
      end if;
    else
      if new.deleted_at is distinct from old.deleted_at or new.deleted_by is distinct from old.deleted_by
         or new.thread_id <> old.thread_id or new.author_id <> old.author_id then
        raise exception 'protected_field';
      end if;
    end if;
  end if;
  return new;
end $$;

create or replace function public.exec_dashboard(_faculty uuid, _from date, _to date) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare period text := to_char(_from,'YYYY-MM-DD') || ' ถึง ' || to_char(_to,'YYYY-MM-DD') || ' (Asia/Bangkok)';
  v_n int; v_done int; act int; popular jsonb; faculties jsonb; regions jsonb; unknown int; rev jsonb;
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
  select count(*), count(*) filter (where pct = 100) into v_n, v_done from _ex;
  select count(distinct d.user_id) into act from public.learning_activity_daily d join public.courses c on c.id = d.course_id
    where d.day between _from and _to and (_faculty is null or c.faculty_id = _faculty) and not c.is_demo;
  select coalesce(jsonb_agg(x order by x->>'enrollments' desc), '[]') into popular from (
    select jsonb_build_object('course_id', c.id, 'code', c.code, 'title', c.title_th, 'enrollments', count(*),
      'completion_rate', round(100.0 * count(*) filter (where pct = 100) / count(*), 1)) x
    from _ex join public.courses c on c.id = _ex.course_id group by c.id order by count(*) desc limit 10) t;
  select coalesce(jsonb_agg(jsonb_build_object('faculty_id', f.id, 'name', f.name_th, 'enrollments', t.cnt,
      'completion_rate', round(100.0 * t.done_cnt / nullif(t.cnt,0), 1))), '[]') into faculties
  from (select faculty_id, count(*) cnt, count(*) filter (where pct = 100) done_cnt from _ex group by faculty_id) t join public.faculties f on f.id = t.faculty_id;
  -- regions: distinct learners by self-reported province; groups under 5 are suppressed (null)
  select coalesce(jsonb_agg(jsonb_build_object('region', region, 'learners', case when cnt >= 5 then cnt end, 'suppressed', cnt < 5)), '[]') into regions
  from (select pr.region, count(distinct x.user_id) cnt from _ex x join public.profiles p on p.id = x.user_id join public.provinces pr on pr.name_th = p.province group by pr.region) t;
  select count(distinct x.user_id) into unknown from _ex x join public.profiles p on p.id = x.user_id where p.province is null;
  begin rev := public.revenue_report(_from, _to, 'month', _faculty, false); exception when others then rev := null; end;
  return jsonb_build_object(
    'enrollments', public.kpi(v_n, v_n, null, 'จำนวนการลงทะเบียน confirmed ที่สร้างในช่วงเวลา (ไม่รวม DEMO)', period),
    'completion_rate', public.kpi(case when v_n > 0 then round(100.0 * v_done / v_n, 1) end, v_done, v_n, 'การลงทะเบียนในช่วงเวลาที่เรียนครบทุกบทที่เผยแพร่ ÷ การลงทะเบียนในช่วงเวลา × 100 (สถานะ ณ เวลาที่คำนวณ)', period),
    'active_learners', public.kpi(act, act, null, 'ผู้เรียนไม่ซ้ำที่มีกิจกรรมหรือเวลาใช้งานจริงในช่วงเวลา', period),
    'revenue', rev, 'popular', popular, 'faculties', faculties,
    'regions', regions, 'region_unknown', unknown, 'region_note', 'จากจังหวัดที่ผู้ใช้กรอกเองในโปรไฟล์ กลุ่มที่น้อยกว่า 5 คนไม่แสดงตัวเลข',
    'period', period, 'computed_at', now());
end $$;