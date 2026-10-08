-- ===== settings (editable by admins; defaults to be confirmed by the university) =====
insert into public.app_settings(key, value) values
 ('tax_settings', '{"vat_rate":0.07,"prices_include_vat":true}'),
 ('seller_info', '{"name_th":"มหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ","name_en":"Rajamangala University of Technology Suvarnabhumi","tax_id":"","branch":"สำนักงานใหญ่","address":""}'),
 ('payment_fees', '{"promptpay":{"pct":1.65,"fixed":0},"card":{"pct":3.65,"fixed":0},"mobile_banking":{"pct":1.65,"fixed":0}}'),
 ('refund_policy', '{"full_days_before_start":7,"partial_pct":50,"partial_days_before_start":1}'),
 ('order_settings', '{"max_items":10}')
on conflict (key) do nothing;

alter table public.notification_jobs drop constraint notification_jobs_kind_check;
alter table public.notification_jobs add constraint notification_jobs_kind_check
  check (kind in ('close_3d','close_1d','quota_80','run_suspended','run_cancelled','run_reopened','waitlist_promoted','receipt_issued','refund_update'));

-- ===== coupons, bundles, allocation rules =====
create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{3,32}$'),
  kind text not null check (kind in ('percent','fixed')),
  value numeric(12,2) not null check (value > 0),
  max_uses int check (max_uses is null or max_uses > 0),
  per_user_limit int not null default 1 check (per_user_limit > 0),
  min_subtotal numeric(12,2) not null default 0 check (min_subtotal >= 0),
  faculty_id uuid references public.faculties(id) on delete restrict,
  run_id uuid references public.course_runs(id) on delete restrict,
  valid_from timestamptz,
  valid_until timestamptz,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100),
  check (valid_until is null or valid_from is null or valid_until > valid_from)
);
grant select, insert, update on public.coupons to authenticated;
grant all on public.coupons to service_role;
alter table public.coupons enable row level security;
create policy "coupons staff read" on public.coupons for select to authenticated
  using (public.is_admin(auth.uid()) or (faculty_id is not null and public.is_faculty_admin(auth.uid(), faculty_id)));
create policy "coupons staff insert" on public.coupons for insert to authenticated
  with check (public.is_admin(auth.uid()) or (faculty_id is not null and public.is_faculty_admin(auth.uid(), faculty_id)));
create policy "coupons staff update" on public.coupons for update to authenticated
  using (public.is_admin(auth.uid()) or (faculty_id is not null and public.is_faculty_admin(auth.uid(), faculty_id)))
  with check (public.is_admin(auth.uid()) or (faculty_id is not null and public.is_faculty_admin(auth.uid(), faculty_id)));

create or replace function public.normalize_coupon()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.code := upper(btrim(new.code));
  if new.run_id is not null then new.faculty_id := public.course_faculty(public.run_course(new.run_id)); end if;
  if tg_op = 'INSERT' then new.created_by := auth.uid(); end if;
  return new;
end $$;
create trigger normalize_coupon before insert or update on public.coupons for each row execute function public.normalize_coupon();
create trigger audit_coupons after insert or update on public.coupons for each row execute function public.audit_row();

create table public.bundle_rules (
  id uuid primary key default gen_random_uuid(),
  name_th text not null check (char_length(btrim(name_th)) between 2 and 200),
  name_en text not null default '',
  min_items int not null check (min_items >= 2),
  discount_pct numeric(5,2) not null check (discount_pct > 0 and discount_pct <= 50),
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
grant select on public.bundle_rules to authenticated;
grant insert, update on public.bundle_rules to authenticated;
grant all on public.bundle_rules to service_role;
alter table public.bundle_rules enable row level security;
create policy "bundles read" on public.bundle_rules for select to authenticated using (public.session_ok(auth.uid()));
create policy "bundles admin insert" on public.bundle_rules for insert to authenticated with check (public.is_admin(auth.uid()));
create policy "bundles admin update" on public.bundle_rules for update to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create trigger audit_bundle_rules after insert or update on public.bundle_rules for each row execute function public.audit_row();

create table public.revenue_allocation_rules (
  course_id uuid primary key references public.courses(id) on delete cascade,
  faculty_pct numeric(5,2) not null check (faculty_pct >= 0 and faculty_pct <= 100),
  note text,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.revenue_allocation_rules to authenticated;
grant all on public.revenue_allocation_rules to service_role;
alter table public.revenue_allocation_rules enable row level security;
create policy "alloc read" on public.revenue_allocation_rules for select to authenticated
  using (public.is_faculty_admin(auth.uid(), public.course_faculty(course_id)));
create policy "alloc admin insert" on public.revenue_allocation_rules for insert to authenticated with check (public.is_admin(auth.uid()));
create policy "alloc admin update" on public.revenue_allocation_rules for update to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create or replace function public.stamp_alloc()
returns trigger language plpgsql security definer set search_path = public as $$
begin new.updated_by := auth.uid(); new.updated_at := now(); return new; end $$;
create trigger stamp_alloc before insert or update on public.revenue_allocation_rules for each row execute function public.stamp_alloc();
create or replace function public.audit_alloc()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs(actor_id, action, table_name, record_id, reason, old_data, new_data)
  values (auth.uid(), tg_op, 'revenue_allocation_rules', new.course_id::text, new.note,
          case when tg_op = 'UPDATE' then to_jsonb(old) end, to_jsonb(new));
  return new;
end $$;
create trigger audit_alloc after insert or update on public.revenue_allocation_rules for each row execute function public.audit_alloc();

-- ===== orders =====
create sequence public.order_no_seq;
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  user_id uuid not null,
  status text not null default 'pending_payment' check (status in ('pending_payment','paid','expired','cancelled','partially_refunded','refunded')),
  channel text not null check (channel in ('promptpay','card','mobile_banking')),
  currency text not null default 'THB',
  subtotal numeric(12,2) not null check (subtotal > 0),
  bundle_discount numeric(12,2) not null default 0 check (bundle_discount >= 0),
  coupon_discount numeric(12,2) not null default 0 check (coupon_discount >= 0),
  total numeric(12,2) not null check (total > 0),
  vat_rate numeric(6,4) not null default 0,
  vat_amount numeric(12,2) not null default 0,
  fee_estimate numeric(12,2) not null default 0,
  coupon_id uuid references public.coupons(id) on delete restrict,
  bundle_rule_id uuid references public.bundle_rules(id) on delete restrict,
  buyer jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null,
  paid_at timestamptz,
  refunded_amount numeric(12,2) not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.orders(user_id, created_at desc);
create index on public.orders(status, expires_at);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  run_id uuid not null references public.course_runs(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete restrict,
  faculty_id uuid not null references public.faculties(id) on delete restrict,
  enrollment_id uuid not null references public.run_enrollments(id) on delete restrict,
  reservation_id uuid not null references public.seat_reservations(id) on delete restrict,
  unit_price numeric(12,2) not null check (unit_price > 0),
  bundle_discount numeric(12,2) not null default 0,
  coupon_discount numeric(12,2) not null default 0,
  net_amount numeric(12,2) not null check (net_amount > 0),
  vat_amount numeric(12,2) not null default 0,
  refunded_amount numeric(12,2) not null default 0,
  outcome text,
  created_at timestamptz not null default now(),
  unique (order_id, run_id)
);
create index on public.order_items(enrollment_id);
create index on public.order_items(faculty_id);

create or replace function public.order_staff_visible(_uid uuid, _order uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin(_uid) or exists (select 1 from public.order_items i where i.order_id = _order and public.is_faculty_admin(_uid, i.faculty_id))
$$;
create or replace function public.order_owner(_order uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select user_id from public.orders where id = _order
$$;

grant select on public.orders, public.order_items to authenticated;
grant all on public.orders, public.order_items to service_role;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
create policy "orders own or staff" on public.orders for select to authenticated
  using ((user_id = auth.uid() and public.session_ok(auth.uid())) or public.order_staff_visible(auth.uid(), id));
create policy "order items own or staff" on public.order_items for select to authenticated
  using ((public.order_owner(order_id) = auth.uid() and public.session_ok(auth.uid())) or public.is_faculty_admin(auth.uid(), faculty_id));
create trigger audit_orders after insert or update on public.orders for each row execute function public.audit_row();
create trigger touch_orders before update on public.orders for each row execute function public.touch_updated_at();

-- ===== payments & webhook idempotency =====
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete restrict,
  gateway text not null,
  environment text not null check (environment in ('demo','sandbox','live')),
  gateway_ref text not null,
  channel text,
  amount numeric(12,2) not null,
  currency text not null,
  fee numeric(12,2) not null default 0,
  status text not null check (status in ('succeeded','amount_mismatch','duplicate_charge','unknown_order')),
  raw jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  received_at timestamptz not null default now(),
  unique (gateway, gateway_ref)
);
grant select on public.payments to authenticated;
grant all on public.payments to service_role;
alter table public.payments enable row level security;
create policy "payments own or admin" on public.payments for select to authenticated
  using (public.is_admin(auth.uid()) or (order_id is not null and public.order_owner(order_id) = auth.uid() and public.session_ok(auth.uid())));
create trigger audit_payments after insert on public.payments for each row execute function public.audit_row();

create table public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  gateway text not null,
  event_id text not null,
  event_type text not null,
  signature_valid boolean not null,
  result jsonb,
  received_at timestamptz not null default now(),
  unique (gateway, event_id)
);
grant select on public.payment_webhook_events to authenticated;
grant all on public.payment_webhook_events to service_role;
alter table public.payment_webhook_events enable row level security;
create policy "webhook events admin" on public.payment_webhook_events for select to authenticated using (public.is_admin(auth.uid()));

-- ===== receipts (tax invoice / receipt) =====
create table public.receipt_counters (
  series text not null,
  fiscal_year int not null,
  last int not null default 0,
  primary key (series, fiscal_year)
);
grant all on public.receipt_counters to service_role;
alter table public.receipt_counters enable row level security;

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique,
  order_id uuid not null unique references public.orders(id) on delete restrict,
  series text not null,
  fiscal_year int not null,
  seq int not null,
  seller jsonb not null,
  buyer jsonb not null,
  lines jsonb not null,
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null,
  amount_before_vat numeric(12,2) not null,
  vat_rate numeric(6,4) not null,
  vat_amount numeric(12,2) not null,
  total numeric(12,2) not null,
  channel text,
  is_demo boolean not null default false,
  issued_at timestamptz not null default now(),
  unique (series, fiscal_year, seq)
);
grant select on public.receipts to authenticated;
grant all on public.receipts to service_role;
alter table public.receipts enable row level security;
create policy "receipts own or staff" on public.receipts for select to authenticated
  using ((public.order_owner(order_id) = auth.uid() and public.session_ok(auth.uid())) or public.order_staff_visible(auth.uid(), order_id));
create trigger audit_receipts after insert on public.receipts for each row execute function public.audit_row();

-- ===== financial ledger (double entry, append-only) =====
create table public.ledger_entries (
  id bigserial primary key,
  entry_group uuid not null,
  entry_type text not null check (entry_type in ('payment','fee','refund','suspense')),
  account text not null check (account in ('gateway_clearing','revenue_faculty','revenue_central','vat_payable','fee_expense','refund_payable','suspense')),
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  order_id uuid references public.orders(id) on delete restrict,
  order_item_id uuid references public.order_items(id) on delete restrict,
  payment_id uuid references public.payments(id) on delete restrict,
  refund_job_id uuid references public.refund_jobs(id) on delete restrict,
  faculty_id uuid references public.faculties(id) on delete restrict,
  course_id uuid references public.courses(id) on delete restrict,
  run_id uuid references public.course_runs(id) on delete restrict,
  channel text,
  gateway text,
  is_demo boolean not null default false,
  memo text,
  occurred_at timestamptz not null default now(),
  check ((debit = 0) <> (credit = 0))
);
create index on public.ledger_entries(occurred_at);
create index on public.ledger_entries(entry_group);
create index on public.ledger_entries(order_item_id);
grant select on public.ledger_entries to authenticated;
grant all on public.ledger_entries to service_role;
grant usage on sequence public.ledger_entries_id_seq to service_role;
alter table public.ledger_entries enable row level security;
create policy "ledger staff read" on public.ledger_entries for select to authenticated
  using (public.is_admin(auth.uid()) or (faculty_id is not null and public.is_faculty_admin(auth.uid(), faculty_id)));
create or replace function public.block_ledger_change()
returns trigger language plpgsql as $$
begin raise exception 'ledger_immutable' using errcode = '42501'; end $$;
create trigger block_ledger_change before update or delete on public.ledger_entries for each row execute function public.block_ledger_change();

create or replace function public.ledger_add(_group uuid, _type text, _account text, _debit numeric, _credit numeric,
  _order uuid, _item uuid, _payment uuid, _refund uuid, _faculty uuid, _course uuid, _run uuid, _channel text, _gateway text, _demo boolean, _memo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(_debit,0) = 0 and coalesce(_credit,0) = 0 then return; end if;
  insert into public.ledger_entries(entry_group, entry_type, account, debit, credit, order_id, order_item_id, payment_id, refund_job_id,
    faculty_id, course_id, run_id, channel, gateway, is_demo, memo)
  values (_group, _type, _account, coalesce(_debit,0), coalesce(_credit,0), _order, _item, _payment, _refund,
    _faculty, _course, _run, _channel, _gateway, coalesce(_demo,false), _memo);
end $$;

create or replace function public.ledger_assert_balanced(_group uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d numeric; c numeric;
begin
  select coalesce(sum(debit),0), coalesce(sum(credit),0) into d, c from public.ledger_entries where entry_group = _group;
  if d <> c then raise exception 'ledger_unbalanced %/%', d, c using errcode = 'P0001'; end if;
end $$;

-- ===== refunds =====
alter table public.refund_jobs
  add column order_item_id uuid references public.order_items(id) on delete restrict,
  add column refund_request_id uuid;

create table public.refund_requests (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  user_id uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  policy jsonb not null,
  status text not null default 'requested' check (status in ('requested','approved','rejected','processing','succeeded','failed','cancelled')),
  reviewer_id uuid,
  review_note text,
  refund_job_id uuid references public.refund_jobs(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index refund_requests_one_open on public.refund_requests(order_item_id) where status in ('requested','approved','processing');
grant select on public.refund_requests to authenticated;
grant all on public.refund_requests to service_role;
alter table public.refund_requests enable row level security;
create policy "refund requests own or staff" on public.refund_requests for select to authenticated
  using ((user_id = auth.uid() and public.session_ok(auth.uid()))
    or public.is_faculty_admin(auth.uid(), (select i.faculty_id from public.order_items i where i.id = order_item_id)));
create trigger audit_refund_requests after insert or update on public.refund_requests for each row execute function public.audit_row();
create trigger touch_refund_requests before update on public.refund_requests for each row execute function public.touch_updated_at();

-- ===== reconciliation =====
create table public.reconciliation_runs (
  id uuid primary key default gen_random_uuid(),
  gateway text not null,
  environment text not null check (environment in ('demo','sandbox','live')),
  settle_date date not null,
  statement_total numeric(14,2) not null,
  statement_count int not null,
  statement_fee numeric(14,2) not null default 0,
  ledger_total numeric(14,2) not null,
  ledger_count int not null,
  ledger_fee numeric(14,2) not null,
  difference numeric(14,2) not null,
  status text not null check (status in ('matched','mismatch')),
  note text,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
grant select on public.reconciliation_runs to authenticated;
grant all on public.reconciliation_runs to service_role;
alter table public.reconciliation_runs enable row level security;
create policy "recon admin" on public.reconciliation_runs for select to authenticated using (public.is_admin(auth.uid()));
create trigger audit_recon after insert on public.reconciliation_runs for each row execute function public.audit_row();

-- ===== pricing (single server-side source of truth) =====
-- _items: [{run_id, unit_price}]
create or replace function public.compute_pricing(_uid uuid, _items jsonb, _coupon text, _channel text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_rate numeric; v_incl boolean; v_fees jsonb; n int; v_sub numeric := 0; b public.bundle_rules; c public.coupons;
  v_bdisc numeric := 0; v_cdisc numeric := 0; v_base numeric := 0; v_total numeric; v_vat numeric := 0; v_fee numeric;
  it jsonb; i int; v_unit numeric; v_bs numeric; v_cs numeric; v_net numeric; v_ivat numeric; v_fac uuid;
  v_b_left numeric; v_c_left numeric; v_last_elig int := -1; v_out jsonb := '[]'::jsonb; v_elig boolean[] := '{}'; v_after numeric[] := '{}';
  v_used int; v_mine int;
begin
  if _channel not in ('promptpay','card','mobile_banking') then raise exception 'invalid_channel' using errcode = '22023'; end if;
  n := jsonb_array_length(_items);
  if n = 0 then raise exception 'empty_order' using errcode = '22023'; end if;
  select coalesce((value->>'vat_rate')::numeric, 0), coalesce((value->>'prices_include_vat')::boolean, true) into v_rate, v_incl
    from public.app_settings where key = 'tax_settings';
  v_rate := coalesce(v_rate, 0); v_incl := coalesce(v_incl, true);
  for i in 0..n-1 loop v_sub := v_sub + (_items->i->>'unit_price')::numeric; end loop;

  select * into b from public.bundle_rules where is_active and min_items <= n order by discount_pct desc, min_items desc limit 1;
  if b.id is not null then v_bdisc := round(v_sub * b.discount_pct / 100, 2); end if;

  -- bundle share per item
  v_b_left := v_bdisc;
  for i in 0..n-1 loop
    v_unit := (_items->i->>'unit_price')::numeric;
    v_bs := case when i = n-1 then v_b_left else round(v_bdisc * v_unit / v_sub, 2) end;
    v_b_left := v_b_left - v_bs;
    v_after := v_after || (v_unit - v_bs);
  end loop;

  if nullif(btrim(coalesce(_coupon,'')), '') is not null then
    select * into c from public.coupons where code = upper(btrim(_coupon)) and is_active;
    if c.id is null then raise exception 'coupon_invalid' using errcode = '22023'; end if;
    if c.valid_from is not null and now() < c.valid_from then raise exception 'coupon_not_started' using errcode = '22023'; end if;
    if c.valid_until is not null and now() >= c.valid_until then raise exception 'coupon_expired' using errcode = '22023'; end if;
    select count(*) into v_used from public.orders o where o.coupon_id = c.id
      and (o.status in ('paid','partially_refunded','refunded') or (o.status = 'pending_payment' and o.expires_at > now()));
    if c.max_uses is not null and v_used >= c.max_uses then raise exception 'coupon_used_up' using errcode = '22023'; end if;
    select count(*) into v_mine from public.orders o where o.coupon_id = c.id and o.user_id = _uid
      and (o.status in ('paid','partially_refunded','refunded') or (o.status = 'pending_payment' and o.expires_at > now()));
    if v_mine >= c.per_user_limit then raise exception 'coupon_user_limit' using errcode = '22023'; end if;
    if v_sub - v_bdisc < c.min_subtotal then raise exception 'coupon_min_subtotal' using errcode = '22023'; end if;
    for i in 0..n-1 loop
      v_fac := public.course_faculty(public.run_course((_items->i->>'run_id')::uuid));
      v_elig := v_elig || ((c.run_id is null or c.run_id = (_items->i->>'run_id')::uuid) and (c.faculty_id is null or c.faculty_id = v_fac));
      if v_elig[i+1] then v_base := v_base + v_after[i+1]; v_last_elig := i; end if;
    end loop;
    if v_base = 0 then raise exception 'coupon_not_applicable' using errcode = '22023'; end if;
    v_cdisc := case when c.kind = 'percent' then round(v_base * c.value / 100, 2) else least(c.value, v_base) end;
  else
    for i in 0..n-1 loop v_elig := v_elig || false; end loop;
  end if;

  v_b_left := v_bdisc; v_c_left := v_cdisc;
  for i in 0..n-1 loop
    v_unit := (_items->i->>'unit_price')::numeric;
    v_bs := v_unit - v_after[i+1];
    v_cs := 0;
    if v_elig[i+1] then
      v_cs := case when i = v_last_elig then v_c_left else round(v_cdisc * v_after[i+1] / v_base, 2) end;
      v_c_left := v_c_left - v_cs;
    end if;
    v_net := v_unit - v_bs - v_cs;
    if v_net <= 0 then raise exception 'order_total_must_be_positive' using errcode = '22023'; end if;
    v_ivat := case when v_incl then round(v_net * v_rate / (1 + v_rate), 2) else round(v_net * v_rate, 2) end;
    if not v_incl then v_net := v_net + v_ivat; end if;
    v_vat := v_vat + v_ivat;
    v_out := v_out || jsonb_build_object('run_id', _items->i->>'run_id', 'unit_price', v_unit, 'bundle_discount', v_bs,
                                         'coupon_discount', v_cs, 'net_amount', v_net, 'vat_amount', v_ivat);
  end loop;
  v_total := v_sub - v_bdisc - v_cdisc + case when v_incl then 0 else v_vat end;
  select value into v_fees from public.app_settings where key = 'payment_fees';
  v_fee := round(v_total * coalesce((v_fees->_channel->>'pct')::numeric, 0) / 100 + coalesce((v_fees->_channel->>'fixed')::numeric, 0), 2);
  return jsonb_build_object('items', v_out, 'subtotal', v_sub, 'bundle_discount', v_bdisc, 'bundle_rule_id', b.id,
    'bundle_name', b.name_th, 'coupon_discount', v_cdisc, 'coupon_id', c.id, 'total', v_total, 'vat_rate', v_rate,
    'vat_amount', v_vat, 'prices_include_vat', v_incl, 'fee_estimate', v_fee, 'channel', _channel);
end $$;

create or replace function public.preview_order(_run_ids uuid[], _coupon text, _channel text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_items jsonb := '[]'::jsonb; r record; v jsonb; v_max int;
begin
  if not public.session_ok(auth.uid()) then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce((value->>'max_items')::int, 10) into v_max from public.app_settings where key = 'order_settings';
  if coalesce(array_length(_run_ids,1),0) = 0 or array_length(_run_ids,1) > coalesce(v_max,10) then raise exception 'invalid_item_count' using errcode = '22023'; end if;
  for r in select distinct u as id from unnest(_run_ids) u loop
    if not exists (select 1 from public.course_runs where id = r.id and access = 'paid' and status = 'open') or public.run_effective_price(r.id) <= 0 then
      raise exception 'run_not_paid' using errcode = '22023'; end if;
    v_items := v_items || jsonb_build_object('run_id', r.id, 'unit_price', public.run_effective_price(r.id));
  end loop;
  begin
    v := public.compute_pricing(auth.uid(), v_items, _coupon, _channel);
  exception when sqlstate '22023' then
    if nullif(btrim(coalesce(_coupon,'')),'') is null then raise; end if;
    v := public.compute_pricing(auth.uid(), v_items, null, _channel) || jsonb_build_object('coupon_error', sqlerrm);
  end;
  return v;
end $$;

create or replace function public.expire_orders()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.orders set status = 'expired' where status = 'pending_payment' and expires_at <= now();
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.create_order(_run_ids uuid[], _coupon text, _channel text, _buyer jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_max int; r record; v_state jsonb; s public.seat_reservations; v_items jsonb := '[]'::jsonb;
  v_meta jsonb := '{}'::jsonb; v_exp timestamptz; v_p jsonb; v_order uuid; v_no text; it jsonb; v_m jsonb; v_name text; v_tax text; v_demo boolean := false;
begin
  if not public.session_ok(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if _channel not in ('promptpay','card','mobile_banking') then raise exception 'invalid_channel' using errcode = '22023'; end if;
  select coalesce((value->>'max_items')::int, 10) into v_max from public.app_settings where key = 'order_settings';
  if coalesce(array_length(_run_ids,1),0) = 0 or array_length(_run_ids,1) > coalesce(v_max,10) then raise exception 'invalid_item_count' using errcode = '22023'; end if;
  v_name := btrim(coalesce(_buyer->>'name',''));
  v_tax := nullif(btrim(coalesce(_buyer->>'tax_id','')),'');
  if char_length(v_name) < 2 or char_length(v_name) > 200 then raise exception 'buyer_name_required' using errcode = '22023'; end if;
  if v_tax is not null and v_tax !~ '^[0-9]{13}$' then raise exception 'invalid_tax_id' using errcode = '22023'; end if;
  if char_length(coalesce(_buyer->>'address','')) > 500 then raise exception 'address_too_long' using errcode = '22023'; end if;
  perform public.expire_orders();

  for r in select distinct u as id from unnest(_run_ids) u order by 1 loop   -- fixed lock order
    if not exists (select 1 from public.course_runs where id = r.id and access = 'paid') or public.run_effective_price(r.id) <= 0 then
      raise exception 'run_not_paid' using errcode = '22023'; end if;
    v_state := public.enroll_in_run(r.id);
    if v_state->>'status' <> 'pending' then
      raise exception 'seat_not_available' using errcode = '22023', detail = coalesce(v_state->>'status','') || ':' || coalesce(v_state->>'reason','');
    end if;
    select * into s from public.seat_reservations where enrollment_id = (v_state->>'enrollment_id')::uuid and status = 'active' and expires_at > now();
    if s.id is null then raise exception 'seat_not_available' using errcode = '22023'; end if;
    if exists (select 1 from public.order_items oi join public.orders o on o.id = oi.order_id
               where oi.reservation_id = s.id and o.status = 'pending_payment' and o.expires_at > now()) then
      raise exception 'already_in_pending_order' using errcode = '22023'; end if;
    v_items := v_items || jsonb_build_object('run_id', r.id, 'unit_price', s.amount_due);
    v_meta := v_meta || jsonb_build_object(r.id::text, jsonb_build_object('enrollment_id', s.enrollment_id, 'reservation_id', s.id));
    v_exp := least(coalesce(v_exp, s.expires_at), s.expires_at);
    if exists (select 1 from public.course_runs where id = r.id and is_demo) then v_demo := true; end if;
  end loop;

  if nullif(btrim(coalesce(_coupon,'')),'') is not null then
    perform 1 from public.coupons where code = upper(btrim(_coupon)) for update;  -- serialise usage-limit checks
  end if;
  v_p := public.compute_pricing(v_uid, v_items, _coupon, _channel);

  v_no := 'ORD' || to_char(now() at time zone 'Asia/Bangkok', 'YYMMDD') || lpad(nextval('public.order_no_seq')::text, 6, '0');
  insert into public.orders(order_no, user_id, channel, subtotal, bundle_discount, coupon_discount, total, vat_rate, vat_amount,
    fee_estimate, coupon_id, bundle_rule_id, buyer, expires_at, is_demo)
  values (v_no, v_uid, _channel, (v_p->>'subtotal')::numeric, (v_p->>'bundle_discount')::numeric, (v_p->>'coupon_discount')::numeric,
    (v_p->>'total')::numeric, (v_p->>'vat_rate')::numeric, (v_p->>'vat_amount')::numeric, (v_p->>'fee_estimate')::numeric,
    nullif(v_p->>'coupon_id','')::uuid, nullif(v_p->>'bundle_rule_id','')::uuid,
    jsonb_build_object('name', v_name, 'tax_id', v_tax, 'address', nullif(btrim(coalesce(_buyer->>'address','')),''),
                       'email', (select email from public.profiles where id = v_uid)),
    v_exp, v_demo)
  returning id into v_order;

  for it in select * from jsonb_array_elements(v_p->'items') loop
    v_m := v_meta->(it->>'run_id');
    insert into public.order_items(order_id, run_id, course_id, faculty_id, enrollment_id, reservation_id, unit_price,
      bundle_discount, coupon_discount, net_amount, vat_amount)
    values (v_order, (it->>'run_id')::uuid, public.run_course((it->>'run_id')::uuid),
      public.course_faculty(public.run_course((it->>'run_id')::uuid)), (v_m->>'enrollment_id')::uuid, (v_m->>'reservation_id')::uuid,
      (it->>'unit_price')::numeric, (it->>'bundle_discount')::numeric, (it->>'coupon_discount')::numeric,
      (it->>'net_amount')::numeric, (it->>'vat_amount')::numeric);
    update public.seat_reservations set amount_due = (it->>'net_amount')::numeric, updated_at = now() where id = (v_m->>'reservation_id')::uuid;
  end loop;
  return jsonb_build_object('order_id', v_order, 'order_no', v_no, 'total', v_p->'total', 'expires_at', v_exp);
end $$;

create or replace function public.cancel_order(_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders; it record;
begin
  select * into o from public.orders where id = _order for update;
  if o.id is null or o.user_id <> auth.uid() or not public.session_ok(auth.uid()) then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.status <> 'pending_payment' then raise exception 'invalid_transition' using errcode = '22023'; end if;
  update public.orders set status = 'cancelled' where id = o.id;
  for it in select i.* from public.order_items i where i.order_id = o.id order by i.run_id loop
    perform 1 from public.course_runs where id = it.run_id for update;
    if exists (select 1 from public.run_enrollments where id = it.enrollment_id and status = 'pending') then
      perform public.leave_enrollment(it.enrollment_id, 'cancelled', 'order_cancelled');
    end if;
  end loop;
end $$;

-- ===== receipts =====
create or replace function public.issue_receipt(_order uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.orders; v_d date; v_fy int; v_series text; v_seq int; v_id uuid; v_no text; v_lines jsonb; v_seller jsonb;
begin
  select * into o from public.orders where id = _order;
  select id into v_id from public.receipts where order_id = _order;
  if v_id is not null then return v_id; end if;
  v_d := (coalesce(o.paid_at, now()) at time zone 'Asia/Bangkok')::date;
  v_fy := extract(year from (v_d + interval '3 months'))::int + 543;   -- Thai fiscal year starts 1 Oct
  v_series := case when o.is_demo then 'DEMO' else 'RV' end;
  insert into public.receipt_counters(series, fiscal_year, last) values (v_series, v_fy, 1)
  on conflict (series, fiscal_year) do update set last = public.receipt_counters.last + 1
  returning last into v_seq;
  v_no := v_series || v_fy || '/' || lpad(v_seq::text, 6, '0');
  select value into v_seller from public.app_settings where key = 'seller_info';
  select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'title_th', c.title_th, 'title_en', c.title_en, 'term', r.term,
      'unit_price', i.unit_price, 'discount', i.bundle_discount + i.coupon_discount, 'net', i.net_amount, 'vat', i.vat_amount) order by c.code), '[]')
    into v_lines
    from public.order_items i join public.course_runs r on r.id = i.run_id join public.courses c on c.id = i.course_id where i.order_id = _order;
  insert into public.receipts(receipt_no, order_id, series, fiscal_year, seq, seller, buyer, lines, subtotal, discount,
    amount_before_vat, vat_rate, vat_amount, total, channel, is_demo)
  values (v_no, _order, v_series, v_fy, v_seq, coalesce(v_seller,'{}'), o.buyer, v_lines, o.subtotal, o.bundle_discount + o.coupon_discount,
    o.total - o.vat_amount, o.vat_rate, o.vat_amount, o.total, o.channel, o.is_demo)
  returning id into v_id;

  insert into public.notifications(user_id, message_th, message_en)
  values (o.user_id, 'ยืนยันการชำระเงินคำสั่งซื้อ ' || o.order_no || ' แล้ว · ใบเสร็จเลขที่ ' || v_no,
                     'Payment confirmed for order ' || o.order_no || ' · receipt ' || v_no);
  insert into public.notification_jobs(user_id, kind, channel, dedupe_key, deliver_by, status, sent_at, attempts, last_error)
  values (o.user_id, 'receipt_issued', 'in_app', 'receipt:' || v_id || ':in_app', now() + interval '5 minutes', 'sent', now(), 1, null),
         (o.user_id, 'receipt_issued', 'email', 'receipt:' || v_id || ':email', now() + interval '5 minutes', 'skipped', null, 0, 'Email adapter not connected (DEMO)')
  on conflict (dedupe_key) do nothing;
  return v_id;
end $$;

-- ===== payment confirmation from a VERIFIED webhook only (service role) =====
create or replace function public.order_payment_confirm(_gateway text, _environment text, _event_id text, _event_type text,
  _gateway_ref text, _order_no text, _amount numeric, _currency text, _channel text, _fee numeric, _raw jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ev uuid; o public.orders; v_pay uuid; v_group uuid := gen_random_uuid(); v_res jsonb; v_status text; v_demo boolean;
  it public.order_items; v_out text; v_rev numeric; v_pct numeric; v_fac numeric; v_fee numeric; v_ch text;
begin
  insert into public.payment_webhook_events(gateway, event_id, event_type, signature_valid) values (_gateway, _event_id, _event_type, true)
  on conflict (gateway, event_id) do nothing returning id into v_ev;
  if v_ev is null then
    return coalesce((select result from public.payment_webhook_events where gateway = _gateway and event_id = _event_id), '{}'::jsonb)
           || jsonb_build_object('duplicate', true);
  end if;
  if exists (select 1 from public.payments where gateway = _gateway and gateway_ref = _gateway_ref) then
    v_res := jsonb_build_object('outcome', 'already_recorded');
    update public.payment_webhook_events set result = v_res where id = v_ev;
    return v_res;
  end if;
  v_demo := _environment = 'demo';
  select * into o from public.orders where order_no = _order_no for update;
  v_ch := case when _channel in ('promptpay','card','mobile_banking') then _channel else o.channel end;

  if o.id is null then v_status := 'unknown_order';
  elsif upper(coalesce(_currency,'')) <> 'THB' or _amount <> o.total then v_status := 'amount_mismatch';
  elsif o.status in ('paid','partially_refunded','refunded') then v_status := 'duplicate_charge';
  else v_status := 'succeeded';
  end if;

  insert into public.payments(order_id, gateway, environment, gateway_ref, channel, amount, currency, fee, status, raw, is_demo)
  values (o.id, _gateway, _environment, _gateway_ref, v_ch, _amount, upper(coalesce(_currency,'')), coalesce(_fee, 0), v_status,
          coalesce(_raw,'{}'::jsonb), v_demo or coalesce(o.is_demo,false))
  returning id into v_pay;
  v_demo := v_demo or coalesce(o.is_demo, false);

  -- money that arrived counts in clearing; anything we cannot match goes to suspense (never revenue)
  perform public.ledger_add(v_group, case when v_status = 'succeeded' then 'payment' else 'suspense' end, 'gateway_clearing',
    _amount, 0, o.id, null, v_pay, null, null, null, null, v_ch, _gateway, v_demo, _gateway_ref);

  if v_status <> 'succeeded' then
    perform public.ledger_add(v_group, 'suspense', 'suspense', 0, _amount, o.id, null, v_pay, null, null, null, null, v_ch, _gateway, v_demo, v_status);
  else
    for it in select * from public.order_items where order_id = o.id order by run_id loop
      v_out := public.payment_confirm(it.reservation_id, _gateway_ref || ':' || it.id, it.net_amount);
      update public.order_items set outcome = v_out where id = it.id;
      if v_out in ('confirmed','late_confirmed','already_paid') then
        select faculty_pct into v_pct from public.revenue_allocation_rules where course_id = it.course_id;
        v_rev := it.net_amount - it.vat_amount;
        v_fac := round(v_rev * coalesce(v_pct, 100) / 100, 2);
        perform public.ledger_add(v_group, 'payment', 'revenue_faculty', 0, v_fac, o.id, it.id, v_pay, null, it.faculty_id, it.course_id, it.run_id, v_ch, _gateway, v_demo, null);
        perform public.ledger_add(v_group, 'payment', 'revenue_central', 0, v_rev - v_fac, o.id, it.id, v_pay, null, it.faculty_id, it.course_id, it.run_id, v_ch, _gateway, v_demo, null);
        perform public.ledger_add(v_group, 'payment', 'vat_payable', 0, it.vat_amount, o.id, it.id, v_pay, null, it.faculty_id, it.course_id, it.run_id, v_ch, _gateway, v_demo, null);
      else
        perform public.ledger_add(v_group, 'payment', 'refund_payable', 0, it.net_amount, o.id, it.id, v_pay, null, it.faculty_id, it.course_id, it.run_id, v_ch, _gateway, v_demo, v_out);
        update public.refund_jobs set order_item_id = it.id where enrollment_id = it.enrollment_id and order_item_id is null;
      end if;
    end loop;
    v_fee := coalesce(_fee, o.fee_estimate, 0);
    perform public.ledger_add(v_group, 'fee', 'fee_expense', v_fee, 0, o.id, null, v_pay, null, null, null, null, v_ch, _gateway, v_demo, null);
    perform public.ledger_add(v_group, 'fee', 'gateway_clearing', 0, v_fee, o.id, null, v_pay, null, null, null, null, v_ch, _gateway, v_demo, null);
    update public.payments set fee = v_fee where id = v_pay;
    update public.orders set status = 'paid', paid_at = now(), channel = v_ch where id = o.id;
    perform public.issue_receipt(o.id);
  end if;
  perform public.ledger_assert_balanced(v_group);

  v_res := jsonb_build_object('outcome', v_status, 'order_no', _order_no, 'payment_id', v_pay,
    'items', (select jsonb_agg(jsonb_build_object('run_id', run_id, 'outcome', outcome)) from public.order_items where order_id = o.id));
  update public.payment_webhook_events set result = v_res where id = v_ev;
  insert into public.audit_logs(actor_id, action, table_name, record_id, new_data)
  values (null, 'PAYMENT_WEBHOOK_' || upper(v_status), 'orders', coalesce(o.id::text, _order_no), v_res || jsonb_build_object('gateway', _gateway, 'ref', _gateway_ref, 'amount', _amount));
  return v_res;
end $$;

-- ===== refunds =====
create or replace function public.refund_quote(_item uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.order_items; o public.orders; r public.course_runs; e public.run_enrollments; p jsonb; v_days int; v_pct numeric := 0; v_reason text;
begin
  select * into i from public.order_items where id = _item;
  if i.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into o from public.orders where id = i.order_id;
  if not ((o.user_id = auth.uid() and public.session_ok(auth.uid())) or public.is_faculty_admin(auth.uid(), i.faculty_id)) then
    raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.course_runs where id = i.run_id;
  select * into e from public.run_enrollments where id = i.enrollment_id;
  select value into p from public.app_settings where key = 'refund_policy';
  v_days := r.starts_on - (now() at time zone 'Asia/Bangkok')::date;
  if o.status not in ('paid','partially_refunded') then v_reason := 'order_not_paid';
  elsif e.status <> 'confirmed' or i.outcome not in ('confirmed','late_confirmed','already_paid') then v_reason := 'enrollment_not_active';
  elsif v_days >= coalesce((p->>'full_days_before_start')::int, 7) then v_pct := 100;
  elsif v_days >= coalesce((p->>'partial_days_before_start')::int, 1) then v_pct := coalesce((p->>'partial_pct')::numeric, 0);
  else v_reason := 'past_refund_window';
  end if;
  return jsonb_build_object('item_id', i.id, 'days_before_start', v_days, 'pct', v_pct, 'reason', v_reason,
    'amount', round((i.net_amount - i.refunded_amount) * v_pct / 100, 2), 'policy', p);
end $$;

create or replace function public.request_refund(_item uuid, _reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare i public.order_items; q jsonb; v_id uuid;
begin
  select * into i from public.order_items where id = _item;
  if i.id is null or public.order_owner(i.order_id) <> auth.uid() or not public.session_ok(auth.uid()) then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(_reason,''))) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
  q := public.refund_quote(_item);
  if (q->>'amount')::numeric <= 0 then raise exception 'refund_not_eligible' using errcode = '22023', detail = coalesce(q->>'reason',''); end if;
  if exists (select 1 from public.refund_requests where order_item_id = _item and status in ('requested','approved','processing')) then
    raise exception 'refund_already_requested' using errcode = '22023'; end if;
  insert into public.refund_requests(order_item_id, order_id, user_id, amount, reason, policy)
  values (_item, i.order_id, auth.uid(), (q->>'amount')::numeric, left(btrim(_reason), 1000), q)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.review_refund(_request uuid, _approve boolean, _note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rq public.refund_requests; i public.order_items; v_job uuid; v_uid uuid := auth.uid();
begin
  select * into rq from public.refund_requests where id = _request for update;
  if rq.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into i from public.order_items where id = rq.order_item_id;
  if not public.is_faculty_admin(v_uid, i.faculty_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if rq.user_id = v_uid then raise exception 'self_review_forbidden' using errcode = '42501'; end if;
  if rq.status <> 'requested' then raise exception 'invalid_transition' using errcode = '22023'; end if;
  if not _approve then
    if char_length(btrim(coalesce(_note,''))) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
    update public.refund_requests set status = 'rejected', reviewer_id = v_uid, review_note = left(btrim(_note), 1000) where id = rq.id;
    insert into public.notifications(user_id, message_th, message_en)
    values (rq.user_id, 'คำขอคืนเงินไม่ได้รับอนุมัติ: ' || left(btrim(_note), 200), 'Refund request rejected: ' || left(btrim(_note), 200));
    return jsonb_build_object('status', 'rejected');
  end if;
  perform 1 from public.course_runs where id = i.run_id for update;
  insert into public.refund_jobs(run_id, enrollment_id, user_id, amount, order_item_id, refund_request_id)
  values (i.run_id, i.enrollment_id, rq.user_id, rq.amount, i.id, rq.id)
  on conflict (enrollment_id) do nothing returning id into v_job;
  if v_job is null then raise exception 'refund_already_exists' using errcode = '22023'; end if;
  if exists (select 1 from public.run_enrollments where id = i.enrollment_id and status = 'confirmed') then
    perform public.leave_enrollment(i.enrollment_id, 'withdrawn', 'refund_approved');
  end if;
  update public.refund_requests set status = 'approved', reviewer_id = v_uid, review_note = nullif(left(btrim(coalesce(_note,'')), 1000), ''), refund_job_id = v_job where id = rq.id;
  insert into public.notifications(user_id, message_th, message_en)
  values (rq.user_id, 'อนุมัติคืนเงิน ฿' || rq.amount || ' แล้ว กำลังรอผลจาก Payment Gateway', 'Refund of ฿' || rq.amount || ' approved; waiting for the payment gateway');
  return jsonb_build_object('status', 'approved', 'refund_job_id', v_job);
end $$;

-- ledger reversal + status sync when the gateway result arrives (via refund_record_attempt)
create or replace function public.after_refund_job()
returns trigger language plpgsql security definer set search_path = public as $$
declare i public.order_items; o public.orders; v_group uuid := gen_random_uuid(); a record; v_left numeric; v_base numeric; v_amt numeric; v_n int; v_k int := 0; v_ch text; v_gw text; v_demo boolean;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.refund_request_id is not null then
    update public.refund_requests set status = case new.status when 'submitted' then 'processing' when 'succeeded' then 'succeeded' when 'failed' then 'failed' else status end
    where id = new.refund_request_id;
  end if;
  if new.status <> 'succeeded' then return new; end if;
  select * into i from public.order_items where id = coalesce(new.order_item_id,
    (select oi.id from public.order_items oi join public.orders oo on oo.id = oi.order_id
     where oi.enrollment_id = new.enrollment_id and oo.status in ('paid','partially_refunded') limit 1));
  if i.id is null then return new; end if;
  select * into o from public.orders where id = i.order_id for update;
  select channel, gateway, is_demo into v_ch, v_gw, v_demo from public.payments where order_id = o.id and status = 'succeeded' limit 1;
  -- remaining recognised balances for this item, reversed proportionally
  select coalesce(sum(credit - debit), 0) into v_base from public.ledger_entries
    where order_item_id = i.id and account in ('revenue_faculty','revenue_central','vat_payable','refund_payable');
  if v_base <= 0 then return new; end if;
  v_left := least(new.amount, v_base);
  select count(*) into v_n from (select account from public.ledger_entries where order_item_id = i.id
    and account in ('revenue_faculty','revenue_central','vat_payable','refund_payable') group by account having sum(credit - debit) > 0) x;
  for a in select account, sum(credit - debit) as bal from public.ledger_entries where order_item_id = i.id
           and account in ('revenue_faculty','revenue_central','vat_payable','refund_payable') group by account having sum(credit - debit) > 0 order by account loop
    v_k := v_k + 1;
    v_amt := case when v_k = v_n then v_left else round(least(new.amount, v_base) * a.bal / v_base, 2) end;
    v_left := v_left - v_amt;
    perform public.ledger_add(v_group, 'refund', a.account, v_amt, 0, o.id, i.id, null, new.id, i.faculty_id, i.course_id, i.run_id, v_ch, v_gw, coalesce(v_demo, o.is_demo), new.gateway_ref);
  end loop;
  perform public.ledger_add(v_group, 'refund', 'gateway_clearing', 0, least(new.amount, v_base), o.id, i.id, null, new.id, null, null, null, v_ch, v_gw, coalesce(v_demo, o.is_demo), new.gateway_ref);
  perform public.ledger_assert_balanced(v_group);
  update public.order_items set refunded_amount = refunded_amount + least(new.amount, v_base) where id = i.id;
  update public.orders set refunded_amount = refunded_amount + least(new.amount, v_base),
    status = case when refunded_amount + least(new.amount, v_base) >= total then 'refunded' else 'partially_refunded' end where id = o.id;
  insert into public.notifications(user_id, message_th, message_en)
  values (new.user_id, 'คืนเงิน ฿' || new.amount || ' สำเร็จ (ยืนยันจาก Payment Gateway)', 'Refund of ฿' || new.amount || ' completed (confirmed by the payment gateway)');
  return new;
end $$;
create trigger after_refund_job after update on public.refund_jobs for each row execute function public.after_refund_job();

-- refund result from a VERIFIED webhook only (service role)
create or replace function public.order_refund_result(_gateway text, _event_id text, _job uuid, _gateway_ref text, _amount numeric, _status text, _error text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ev uuid; j public.refund_jobs; v_res jsonb;
begin
  insert into public.payment_webhook_events(gateway, event_id, event_type, signature_valid) values (_gateway, _event_id, 'refund.' || _status, true)
  on conflict (gateway, event_id) do nothing returning id into v_ev;
  if v_ev is null then
    return coalesce((select result from public.payment_webhook_events where gateway = _gateway and event_id = _event_id), '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;
  select * into j from public.refund_jobs where id = _job;
  if j.id is null then v_res := jsonb_build_object('outcome', 'unknown_refund');
  elsif j.status = 'succeeded' then v_res := jsonb_build_object('outcome', 'already_refunded');
  elsif _status = 'succeeded' and _amount <> j.amount then
    perform public.refund_record_attempt(_job, 'failed', _gateway_ref, 'amount_mismatch ' || _amount, null);
    v_res := jsonb_build_object('outcome', 'amount_mismatch');
  elsif _status in ('succeeded','failed','submitted') then
    perform public.refund_record_attempt(_job, _status, _gateway_ref, _error, null);
    v_res := jsonb_build_object('outcome', _status);
  else v_res := jsonb_build_object('outcome', 'invalid_status');
  end if;
  update public.payment_webhook_events set result = v_res where id = v_ev;
  return v_res;
end $$;

-- ===== reporting (paid money only; unpaid orders never count) =====
create or replace function public.revenue_report(_from date, _to date, _grain text, _faculty uuid default null, _include_demo boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_admin boolean; v jsonb;
begin
  if not public.session_ok(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  v_admin := public.is_admin(v_uid);
  if not v_admin and not exists (select 1 from public.user_roles where user_id = v_uid and role = 'faculty_admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _faculty is not null and not public.is_faculty_admin(v_uid, _faculty) then raise exception 'forbidden' using errcode = '42501'; end if;
  if _grain not in ('day','month','year') then raise exception 'invalid_grain' using errcode = '22023'; end if;
  if _from is null or _to is null or _to < _from or _to - _from > 3700 then raise exception 'invalid_range' using errcode = '22023'; end if;

  with l as (
    select le.*, (le.occurred_at at time zone 'Asia/Bangkok') as bt,
      case when le.account in ('revenue_faculty','revenue_central') then le.credit - le.debit else 0 end as rev,
      case when le.account = 'revenue_faculty' then le.credit - le.debit else 0 end as rev_fac,
      case when le.account = 'revenue_central' then le.credit - le.debit else 0 end as rev_cen,
      case when le.account = 'vat_payable' then le.credit - le.debit else 0 end as vat,
      case when le.entry_type = 'refund' and le.account in ('revenue_faculty','revenue_central','vat_payable','refund_payable') then le.debit else 0 end as refunds,
      case when le.account = 'fee_expense' then le.debit - le.credit else 0 end as fees,
      case when le.entry_type = 'payment' and le.account = 'gateway_clearing' then le.debit else 0 end as collected
    from public.ledger_entries le
    where (le.occurred_at at time zone 'Asia/Bangkok')::date between _from and _to
      and (_include_demo or not le.is_demo)
      and (_faculty is null or le.faculty_id = _faculty)
      and (v_admin or (le.faculty_id is not null and public.is_faculty_admin(v_uid, le.faculty_id)))
  )
  select jsonb_build_object(
    'series', coalesce((select jsonb_agg(x order by x->>'period') from (
        select jsonb_build_object('period', to_char(date_trunc(_grain, bt), case _grain when 'day' then 'YYYY-MM-DD' when 'month' then 'YYYY-MM' else 'YYYY' end),
          'revenue', sum(rev), 'vat', sum(vat), 'refunds', sum(refunds)) as x
        from l group by date_trunc(_grain, bt)) s), '[]'::jsonb),
    'by_faculty', coalesce((select jsonb_agg(jsonb_build_object('faculty_id', f.id, 'name_th', f.name_th, 'name_en', f.name_en,
        'revenue', t.rev, 'faculty_share', t.fac, 'central_share', t.cen, 'refunds', t.ref) order by t.rev desc)
      from (select faculty_id, sum(rev) rev, sum(rev_fac) fac, sum(rev_cen) cen, sum(refunds) ref from l where faculty_id is not null group by faculty_id) t
      join public.faculties f on f.id = t.faculty_id), '[]'::jsonb),
    'by_course', coalesce((select jsonb_agg(jsonb_build_object('course_id', c.id, 'code', c.code, 'title_th', c.title_th, 'title_en', c.title_en,
        'revenue', t.rev, 'refunds', t.ref) order by t.rev desc)
      from (select course_id, sum(rev) rev, sum(refunds) ref from l where course_id is not null group by course_id) t
      join public.courses c on c.id = t.course_id), '[]'::jsonb),
    'by_channel', coalesce((select jsonb_agg(jsonb_build_object('channel', channel, 'revenue', rev) order by rev desc)
      from (select coalesce(channel,'unknown') channel, sum(rev) rev from l group by 1) t), '[]'::jsonb),
    'totals', (select jsonb_build_object('revenue', coalesce(sum(rev),0), 'faculty_share', coalesce(sum(rev_fac),0), 'central_share', coalesce(sum(rev_cen),0),
        'vat', coalesce(sum(vat),0), 'refunds', coalesce(sum(refunds),0),
        'fees', case when v_admin then coalesce(sum(fees),0) end, 'collected', case when v_admin then coalesce(sum(collected),0) end) from l),
    'unpaid_excluded', case when v_admin then (select jsonb_build_object('count', count(*), 'amount', coalesce(sum(total),0)) from public.orders
        where status = 'pending_payment' and expires_at > now() and (_include_demo or not is_demo)) end,
    'suspense', case when v_admin then (select jsonb_build_object('count', count(*), 'amount', coalesce(sum(amount),0)) from public.payments
        where status <> 'succeeded' and (_include_demo or not is_demo)) end
  ) into v;
  return v;
end $$;

create or replace function public.reconcile_day(_gateway text, _environment text, _date date, _statement_total numeric, _statement_count int, _statement_fee numeric, _note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_total numeric; v_count int; v_fee numeric; v_diff numeric; v_status text; v_id uuid;
begin
  if not public.is_admin(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if _environment not in ('demo','sandbox','live') or _date is null or _statement_total is null or _statement_total < 0 or _statement_count is null or _statement_count < 0 then
    raise exception 'invalid_input' using errcode = '22023'; end if;
  select coalesce(sum(amount),0), count(*), coalesce(sum(fee),0) into v_total, v_count, v_fee from public.payments
    where gateway = _gateway and environment = _environment and (received_at at time zone 'Asia/Bangkok')::date = _date;
  v_diff := _statement_total - v_total;
  v_status := case when v_diff = 0 and v_count = _statement_count and coalesce(_statement_fee,0) = v_fee then 'matched' else 'mismatch' end;
  insert into public.reconciliation_runs(gateway, environment, settle_date, statement_total, statement_count, statement_fee, ledger_total, ledger_count, ledger_fee, difference, status, note, created_by)
  values (_gateway, _environment, _date, _statement_total, _statement_count, coalesce(_statement_fee,0), v_total, v_count, v_fee, v_diff, v_status, nullif(left(btrim(coalesce(_note,'')),1000),''), v_uid)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'status', v_status, 'ledger_total', v_total, 'ledger_count', v_count, 'ledger_fee', v_fee, 'difference', v_diff);
end $$;

-- ===== execute permissions =====
revoke execute on function public.compute_pricing(uuid, jsonb, text, text) from public, anon, authenticated;
revoke execute on function public.ledger_add(uuid, text, text, numeric, numeric, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, boolean, text) from public, anon, authenticated;
revoke execute on function public.ledger_assert_balanced(uuid) from public, anon, authenticated;
revoke execute on function public.issue_receipt(uuid) from public, anon, authenticated;
revoke execute on function public.order_payment_confirm(text, text, text, text, text, text, numeric, text, text, numeric, jsonb) from public, anon, authenticated;
revoke execute on function public.order_refund_result(text, text, uuid, text, numeric, text, text) from public, anon, authenticated;
revoke execute on function public.expire_orders() from public, anon, authenticated;
revoke execute on function public.preview_order(uuid[], text, text) from public, anon;
revoke execute on function public.create_order(uuid[], text, text, jsonb) from public, anon;
revoke execute on function public.cancel_order(uuid) from public, anon;
revoke execute on function public.refund_quote(uuid) from public, anon;
revoke execute on function public.request_refund(uuid, text) from public, anon;
revoke execute on function public.review_refund(uuid, boolean, text) from public, anon;
revoke execute on function public.revenue_report(date, date, text, uuid, boolean) from public, anon;
revoke execute on function public.reconcile_day(text, text, date, numeric, int, numeric, text) from public, anon;
grant execute on function public.preview_order(uuid[], text, text), public.create_order(uuid[], text, text, jsonb), public.cancel_order(uuid),
  public.refund_quote(uuid), public.request_refund(uuid, text), public.review_refund(uuid, boolean, text),
  public.revenue_report(date, date, text, uuid, boolean), public.reconcile_day(text, text, date, numeric, int, numeric, text) to authenticated;
grant execute on function public.order_payment_confirm(text, text, text, text, text, text, numeric, text, text, numeric, jsonb),
  public.order_refund_result(text, text, uuid, text, numeric, text, text), public.expire_orders() to service_role;
