-- text[] || 'literal' is parsed as array concat; use array_append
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
  if wsum <> 100 then errs := array_append(errs, 'weights_not_100'); end if;
  if ncomp = 0 then errs := array_append(errs, 'no_components'); end if;

  create temp table if not exists _gb_t (user_id uuid, total numeric, missing int, missing_names text[]) on commit drop;
  delete from _gb_t where true;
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
  if exists (select 1 from _gb_t where missing > 0) then errs := array_append(errs, 'missing_scores'); end if;
  if n = 0 then errs := array_append(errs, 'no_enrollments'); end if;
  if g.mode = 'curve' and g.scale_type = 'letter' and (n < g.curve_min_n or coalesce(sd,0) = 0) then errs := array_append(errs, 'curve_insufficient'); end if;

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
