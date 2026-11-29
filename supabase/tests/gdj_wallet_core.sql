-- Run only after 202611290002_gdj_wallet_core.sql on a disposable/local Supabase database.
-- Read-only schema/security smoke test. It does not create or modify customer data.

do $$
declare
  v_table text;
  v_rls boolean;
  v_definer boolean;
begin
  foreach v_table in array array[
    'gdj_wallet_accounts',
    'gdj_wallet_transfers',
    'gdj_wallet_ledger'
  ]
  loop
    if to_regclass(format('public.%I', v_table)) is null then
      raise exception 'Missing GDJ wallet table: %', v_table;
    end if;

    select c.relrowsecurity into v_rls
    from pg_class c
    where c.oid = to_regclass(format('public.%I', v_table));

    if v_rls is distinct from true then
      raise exception 'RLS is not enabled on public.%', v_table;
    end if;

    if has_table_privilege('authenticated', format('public.%I', v_table), 'INSERT')
      or has_table_privilege('authenticated', format('public.%I', v_table), 'UPDATE')
      or has_table_privilege('authenticated', format('public.%I', v_table), 'DELETE') then
      raise exception 'Authenticated users must not write public.% directly.', v_table;
    end if;
  end loop;

  if not has_table_privilege('authenticated', 'public.gdj_wallet_accounts', 'SELECT')
    or not has_table_privilege('authenticated', 'public.gdj_wallet_ledger', 'SELECT')
    or not has_table_privilege('authenticated', 'public.gdj_wallet_transfers', 'SELECT') then
    raise exception 'Authenticated wallet read grants are missing.';
  end if;

  if not has_function_privilege('authenticated', 'public.gdj_transfer_gdj(text,bigint,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_transfer_gdj(text,bigint,text)', 'EXECUTE') then
    raise exception 'GDJ transfer RPC grants are incorrect.';
  end if;

  if not has_function_privilege('authenticated', 'public.gdj_get_wallet_summary()', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_get_wallet_summary()', 'EXECUTE') then
    raise exception 'GDJ wallet summary RPC grants are incorrect.';
  end if;

  if not has_function_privilege('authenticated', 'public.gdj_lookup_wallet_recipient(text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_lookup_wallet_recipient(text)', 'EXECUTE') then
    raise exception 'GDJ recipient lookup RPC grants are incorrect.';
  end if;

  select p.prosecdef into v_definer
  from pg_proc p
  where p.oid = 'public.gdj_get_wallet_summary()'::regprocedure;

  if v_definer is distinct from true then
    raise exception 'GDJ wallet summary RPC must use SECURITY DEFINER.';
  end if;

  select p.prosecdef into v_definer
  from pg_proc p
  where p.oid = 'public.gdj_transfer_gdj(text,bigint,text)'::regprocedure;

  if v_definer is distinct from true then
    raise exception 'GDJ transfer RPC must use SECURITY DEFINER with explicit authorization.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'on_auth_user_created_gdj_wallet'
      and not tgisinternal
  ) then
    raise exception 'Automatic wallet account creation trigger is missing.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'on_auth_user_deleted_gdj_wallet'
      and not tgisinternal
  ) then
    raise exception 'Wallet must be closed when its owner account is deleted.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'gdj_wallet_ledger_immutable'
      and not tgisinternal
  ) then
    raise exception 'Wallet ledger immutability trigger is missing.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'gdj_wallet_transfers_immutable'
      and not tgisinternal
  ) then
    raise exception 'Wallet transfer immutability trigger is missing.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.gdj_wallet_ledger'::regclass
      and contype = 'u'
      and pg_get_constraintdef(oid) ilike '%(wallet_account_id, operation_id)%'
  ) then
    raise exception 'Wallet ledger operation idempotency constraint is missing.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.gdj_wallet_transfers'::regclass
      and contype = 'u'
      and pg_get_constraintdef(oid) ilike '%(idempotency_key)%'
  ) then
    raise exception 'Wallet transfer idempotency constraint is missing.';
  end if;

  if not exists (
    select 1 from pg_attribute
    where attrelid = 'public.gdj_wallet_accounts'::regclass
      and attname = 'wallet_number'
      and attnotnull
      and not attisdropped
  ) then
    raise exception 'Every wallet account must have a unique public wallet number.';
  end if;

  raise notice 'GDJ wallet schema/security smoke test passed.';
end;
$$;
