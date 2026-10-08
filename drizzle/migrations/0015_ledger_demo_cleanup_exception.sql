create or replace function public.block_ledger_change()
returns trigger language plpgsql as $$
begin
  -- live ledger rows are append-only; only DEMO/test rows may be removed during cleanup
  if tg_op = 'DELETE' and old.is_demo then return old; end if;
  raise exception 'ledger_immutable' using errcode = '42501';
end $$;