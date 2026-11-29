-- Run after 202611290002_gdj_wallet_core.sql and 202611290003_gdj_wallet_credits.sql
-- on a disposable/local Supabase database. Read-only smoke test.

do $$
declare
  v_rls boolean;
  v_definer boolean;
  v_definition text;
begin
  if to_regclass('public.gdj_wallet_credits') is null then
    raise exception 'Missing GDJ wallet credits table.';
  end if;

  select c.relrowsecurity into v_rls
  from pg_class c
  where c.oid = 'public.gdj_wallet_credits'::regclass;
  if v_rls is distinct from true then
    raise exception 'RLS is not enabled on gdj_wallet_credits.';
  end if;

  if has_table_privilege('authenticated', 'public.gdj_wallet_credits', 'INSERT')
    or has_table_privilege('authenticated', 'public.gdj_wallet_credits', 'UPDATE')
    or has_table_privilege('authenticated', 'public.gdj_wallet_credits', 'DELETE') then
    raise exception 'Authenticated users must not write wallet credits directly.';
  end if;

  if not has_table_privilege('authenticated', 'public.gdj_wallet_credits', 'SELECT') then
    raise exception 'Wallet credit history read grant is missing.';
  end if;

  if not has_function_privilege('authenticated', 'public.gdj_wallet_credit(text,bigint,text,text,text,text)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.gdj_wallet_credit(text,bigint,text,text,text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_wallet_credit(text,bigint,text,text,text,text)', 'EXECUTE') then
    raise exception 'Wallet credit RPC grants are incorrect.';
  end if;

  if not has_function_privilege('authenticated', 'public.gdj_admin_recent_wallet_credits()', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_admin_recent_wallet_credits()', 'EXECUTE') then
    raise exception 'Administrator wallet credit history RPC grants are incorrect.';
  end if;

  select p.prosecdef into v_definer
  from pg_proc p
  where p.oid = 'public.gdj_admin_recent_wallet_credits()'::regprocedure;

  if v_definer is distinct from true then
    raise exception 'Administrator wallet credit history RPC must use SECURITY DEFINER.';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'gdj_wallet_credits_purchased_reference_once_idx'
  ) then
    raise exception 'A purchased payment reference could be credited more than once.';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'gdj_wallet_credits_welcome_once_idx'
  ) or not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'gdj_wallet_credits_subscription_event_once_idx'
  ) then
    raise exception 'One-time welcome or subscription event credit protection is missing.';
  end if;

  select p.prosecdef, pg_get_functiondef(p.oid)
  into v_definer, v_definition
  from pg_proc p
  where p.oid = 'public.gdj_wallet_credit(text,bigint,text,text,text,text)'::regprocedure;

  if v_definer is distinct from true then
    raise exception 'Wallet credit RPC must use SECURITY DEFINER.';
  end if;

  if position('is_merkora_admin' in v_definition) = 0
    or position('service_role' in v_definition) = 0
    or position('referral' in v_definition) = 0
    or position('Cette référence de paiement a déjà été créditée' in v_definition) = 0
    or position('exactement de 2 000 GDJ' in v_definition) = 0
    or position('4 GDJ par FCFA' in v_definition) = 0 then
    raise exception 'Wallet credit RPC authorization, referral guard or duplicate payment protection is missing.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'gdj_wallet_credits_immutable'
      and not tgisinternal
  ) then
    raise exception 'Wallet credit immutability trigger is missing.';
  end if;

  if not exists (
    select 1 from pg_attribute
    where attrelid = 'public.gdj_wallet_ledger'::regclass
      and attname = 'credit_source'
      and not attisdropped
  ) then
    raise exception 'Wallet ledger credit source field is missing.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.gdj_wallet_ledger'::regclass
      and conname = 'gdj_wallet_ledger_credit_shape'
      and pg_get_constraintdef(oid) ilike '%credit_source IS NOT NULL%'
  ) then
    raise exception 'Credit ledger entries must have a non-null source.';
  end if;

  raise notice 'GDJ wallet credits schema/security smoke test passed.';
end;
$$;
