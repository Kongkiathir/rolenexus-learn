create or replace function public.mark_demo_order_before_receipt()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- a DEMO payment must never consume an official receipt number
  if new.is_demo and new.status = 'succeeded' and new.order_id is not null then
    update public.orders set is_demo = true where id = new.order_id and not is_demo;
  end if;
  return new;
end $$;
create trigger mark_demo_order_before_receipt after insert on public.payments for each row execute function public.mark_demo_order_before_receipt();