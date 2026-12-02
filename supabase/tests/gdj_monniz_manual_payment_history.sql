-- Monniz manual-payment admin history contract.
-- Read-only check: no business rows are inserted, updated, or deleted.
begin;
do $$
begin
  if to_regprocedure('public.gdj_admin_monniz_payment_history()') is null then
    raise exception 'gdj_admin_monniz_payment_history() is missing';
  end if;
end;
$$;
rollback;
