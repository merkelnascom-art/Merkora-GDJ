-- Read-only integration smoke test for the MerKora GDJ commercial catalogue and checkout.

do $$
declare
  v_count integer;
  v_definition text;
  v_rls boolean;
begin
  select count(*) into v_count
  from public.pctd_tariff_rules
  where status = 'active';
  if v_count <> 200 then
    raise exception 'Expected 200 active customer tariff rules, found %.', v_count;
  end if;

  if exists (
    select 1 from public.pctd_tariff_rules
    where status = 'active' and (capability_id <> rule_key or module_ids is not null)
  ) then
    raise exception 'PCTD tariff rules must use stable unique capability codes and unrestricted module scope.';
  end if;

  if exists (
    select 1 from public.pctd_tariff_rules
    where status = 'active'
      and (not (complexity_multipliers ? 'simple')
        or not (complexity_multipliers ? 'standard')
        or not (complexity_multipliers ? 'complex')
        or not (complexity_multipliers ? 'very_complex'))
  ) then
    raise exception 'One or more active tariff rules are missing a complexity multiplier.';
  end if;

  if exists (
    select 1 from public.pctd_tariff_rules
    where status = 'active' and rule_key like 'API-%'
  ) then
    raise exception 'Internal provider consumption costs must not be customer-billable PCTD tariffs.';
  end if;

  if exists (
    select 1 from public.pctd_tariff_rules
    where status = 'active' and unit_label in ('mois', 'an', 'unité')
      and complexity_multipliers <> '{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb
  ) then
    raise exception 'Recurring subscription and infrastructure prices must remain fixed across complexity tiers.';
  end if;

  if not exists (
    select 1 from public.pctd_tariff_rules
    where rule_key = 'SUB-003' and unit_price_xof = 20000 and unit_label = 'mois' and status = 'active'
  ) or not exists (
    select 1 from public.pctd_tariff_rules
    where rule_key = 'SUB-006' and unit_price_xof = 200000 and unit_label = 'an' and status = 'active'
  ) then
    raise exception 'The Organization monthly/yearly subscription prices are missing.';
  end if;

  if to_regclass('public.gdj_invoice_payment_lines') is null then
    raise exception 'Individual GDJ invoice payment line table is missing.';
  end if;
  select relrowsecurity into v_rls
  from pg_class where oid = 'public.gdj_invoice_payment_lines'::regclass;
  if v_rls is distinct from true then
    raise exception 'RLS must be enabled on individual invoice payment lines.';
  end if;

  select pg_get_functiondef('public.gdj_pay_client_invoice(uuid,uuid)'::regprocedure)
  into v_definition;
  if position('client_invoice_line_payment' in v_definition) = 0
    or position('lines_paid' in v_definition) = 0
    or position('v_line_total_xof' in v_definition) = 0 then
    raise exception 'Invoice payment must debit each priced service line atomically.';
  end if;

  if to_regclass('public.organization_subscription_events') is null
    or not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'organizations'
        and column_name = 'subscription_grace_until'
    ) then
    raise exception 'Organization subscription lifecycle schema is incomplete.';
  end if;

  if to_regclass('public.client_subscriptions') is null
    or to_regclass('public.client_subscription_events') is null
    or not has_function_privilege('authenticated', 'public.gdj_purchase_subscription(text,text,uuid,text)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.gdj_renew_subscription(uuid)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.gdj_refresh_subscription_state()', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.gdj_admin_set_subscription_status(uuid,text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_purchase_subscription(text,text,uuid,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.gdj_wallet_credit_subscription(uuid,bigint,text,text,text,uuid)', 'EXECUTE') then
    raise exception 'Client subscription purchase/renewal RPCs or access policies are incomplete.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'gdj_create_default_subscription_on_wallet' and not tgisinternal
  ) then
    raise exception 'The default Découverte subscription is not created with the wallet.';
  end if;

  raise notice 'MerKora GDJ master tariff, Organization subscription and line-level checkout smoke test passed.';
end;
$$;
