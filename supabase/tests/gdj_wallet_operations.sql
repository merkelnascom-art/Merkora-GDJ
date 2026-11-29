-- Read-only schema/security smoke test for 202611290007_gdj_wallet_operations.sql.
-- Run only after migrations 002 and 007 on a disposable/local Supabase database.

do $$
declare
  v_signature text;
  v_definer boolean;
  v_definition text;
begin
  foreach v_signature in array array[
    'public.gdj_wallet_spend(numeric,uuid,jsonb)',
    'public.gdj_wallet_reserve(numeric,uuid,uuid,jsonb)',
    'public.gdj_wallet_settle_reservation(uuid,numeric,uuid,jsonb)',
    'public.gdj_wallet_release_reservation(uuid,numeric,uuid,jsonb)',
    'public.gdj_wallet_restore_spend(uuid,numeric,uuid,text)'
  ]
  loop
    if to_regprocedure(v_signature) is null then
      raise exception 'Missing wallet operation RPC: %', v_signature;
    end if;
    if not has_function_privilege('authenticated', v_signature, 'EXECUTE')
      or has_function_privilege('anon', v_signature, 'EXECUTE') then
      raise exception 'Wallet operation RPC grants are incorrect: %', v_signature;
    end if;
    select p.prosecdef into v_definer
    from pg_proc p where p.oid = to_regprocedure(v_signature);
    if v_definer is distinct from true then
      raise exception 'Wallet operation RPC must use SECURITY DEFINER: %', v_signature;
    end if;
  end loop;

  select pg_get_functiondef('public.gdj_wallet_restore_spend(uuid,numeric,uuid,text)'::regprocedure)
  into v_definition;
  if position('is_merkora_admin' in v_definition) = 0
    or position('service_role' in v_definition) = 0 then
    raise exception 'Spend restoration must be restricted to administrators/backend.';
  end if;

  select pg_get_functiondef('public.gdj_wallet_reserve(numeric,uuid,uuid,jsonb)'::regprocedure)
  into v_definition;
  if position('for update' in lower(v_definition)) = 0
    or position('Solde GDJ insuffisant' in v_definition) = 0 then
    raise exception 'Reservation must lock the wallet and check available balance.';
  end if;

  select pg_get_functiondef('public.gdj_wallet_settle_reservation(uuid,numeric,uuid,jsonb)'::regprocedure)
  into v_definition;
  if position('spend_reserved' in v_definition) = 0
    or position('dépasse les GDJ encore réservés' in v_definition) = 0 then
    raise exception 'Settlement must consume only the reserved amount.';
  end if;

  select pg_get_functiondef('public.gdj_wallet_release_reservation(uuid,numeric,uuid,jsonb)'::regprocedure)
  into v_definition;
  if position('entry_kind in (''release'', ''spend_reserved'')' in v_definition) = 0
    or position('dépasse les GDJ encore réservés' in v_definition) = 0 then
    raise exception 'Release must be a bounded compensating ledger entry.';
  end if;

  select pg_get_functiondef('public.gdj_wallet_spend(numeric,uuid,jsonb)'::regprocedure)
  into v_definition;
  if position('entry_kind <> ''spend''' in v_definition) = 0
    or position('Solde GDJ insuffisant' in v_definition) = 0 then
    raise exception 'Direct spend must be balance-checked and idempotent.';
  end if;

  raise notice 'GDJ wallet operations schema/security smoke test passed.';
end;
$$;
