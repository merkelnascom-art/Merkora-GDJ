-- Read-only schema/security smoke test for 202611290008_gdj_wallet_topups.sql.
-- Run only after wallet migrations 002, 003 and top-up migration 008
-- on a disposable/local Supabase database.

do $$
declare
  v_rls boolean;
  v_public boolean;
  v_definition text;
begin
  if to_regclass('public.gdj_wallet_topup_requests') is null then
    raise exception 'Missing GDJ wallet top-up request table.';
  end if;
  select c.relrowsecurity into v_rls
  from pg_class c where c.oid = 'public.gdj_wallet_topup_requests'::regclass;
  if v_rls is distinct from true then raise exception 'RLS is not enabled on wallet top-up requests.'; end if;
  if has_table_privilege('authenticated', 'public.gdj_wallet_topup_requests', 'INSERT')
    or has_table_privilege('authenticated', 'public.gdj_wallet_topup_requests', 'UPDATE')
    or has_table_privilege('authenticated', 'public.gdj_wallet_topup_requests', 'DELETE') then
    raise exception 'Clients must not directly mutate top-up requests.';
  end if;
  if not has_table_privilege('authenticated', 'public.gdj_wallet_topup_requests', 'SELECT') then
    raise exception 'Clients must be able to read their own top-up request history.';
  end if;

  if not has_function_privilege('authenticated', 'public.gdj_submit_wallet_topup(text,bigint,text,text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_submit_wallet_topup(text,bigint,text,text,text)', 'EXECUTE') then
    raise exception 'Top-up submission RPC grants are incorrect.';
  end if;
  if not has_function_privilege('authenticated', 'public.gdj_admin_pending_wallet_topups()', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_admin_pending_wallet_topups()', 'EXECUTE') then
    raise exception 'Admin queue RPC grants are incorrect.';
  end if;
  if not has_function_privilege('authenticated', 'public.gdj_admin_review_wallet_topup(uuid,text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_admin_review_wallet_topup(uuid,text,text)', 'EXECUTE') then
    raise exception 'Admin review RPC grants are incorrect.';
  end if;

  select pg_get_functiondef('public.gdj_admin_review_wallet_topup(uuid,text,text)'::regprocedure)
  into v_definition;
  if position('is_merkora_admin' in v_definition) = 0
    or position('gdj_wallet_credit' in v_definition) = 0
    or position('for update' in lower(v_definition)) = 0 then
    raise exception 'Admin review must be authorized, locked and credit atomically.';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'gdj_wallet_topup_payment_reference_once_idx'
  ) then raise exception 'Duplicate payment reference protection is missing.'; end if;

  if to_regclass('storage.buckets') is null then raise exception 'Supabase Storage buckets table is missing.'; end if;
  select b.public into v_public from storage.buckets b where b.id = 'gdj-wallet-topup-proofs';
  if v_public is distinct from false then raise exception 'Top-up receipt bucket must be private.'; end if;

  raise notice 'GDJ wallet top-up schema/security smoke test passed.';
end;
$$;
