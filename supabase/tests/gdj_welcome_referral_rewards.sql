-- Run after 202611300002_gdj_welcome_referral_rewards.sql
-- Read-only security and structure smoke test; does not create users or credit wallets.

do $$
declare
  v_definition text;
  v_rls boolean;
begin
  if to_regclass('public.gdj_referral_codes') is null
    or to_regclass('public.gdj_referral_relationships') is null
    or to_regclass('public.gdj_referral_rewards') is null then
    raise exception 'GDJ referral tables are missing.';
  end if;

  select relrowsecurity into v_rls
  from pg_class where oid = 'public.gdj_referral_rewards'::regclass;
  if v_rls is distinct from true then
    raise exception 'RLS must be enabled on referral rewards.';
  end if;

  if not has_function_privilege('authenticated', 'public.gdj_get_or_create_referral_code()', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.gdj_apply_referral_code(text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_apply_referral_code(text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.gdj_award_referral_rewards(uuid)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.gdj_wallet_credit_system(uuid,bigint,text,text,text,text,uuid)', 'EXECUTE') then
    raise exception 'Referral RPC permissions are too broad or incomplete.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'gdj_wallet_welcome_credit_on_create' and not tgisinternal
  ) then
    raise exception 'Automatic welcome credit trigger is missing.';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and indexname = 'gdj_wallet_credits_referral_once_idx'
  ) then
    raise exception 'Referral reward idempotency index is missing.';
  end if;

  select pg_get_functiondef('public.gdj_wallet_credit_system(uuid,bigint,text,text,text,text,uuid)'::regprocedure)
  into v_definition;
  if position('2000' in v_definition) = 0 or position('1000' in v_definition) = 0
    or position('welcome' in v_definition) = 0 or position('referral' in v_definition) = 0 then
    raise exception 'Welcome/referral amounts are not enforced by the internal credit function.';
  end if;

  select pg_get_functiondef('public.gdj_apply_referral_code(text)'::regprocedure)
  into v_definition;
  if position('email_confirmed_at' in v_definition) = 0
    or position('gdj_award_referral_rewards' in v_definition) = 0 then
    raise exception 'Referral rewards must wait for email confirmation and use the atomic award function.';
  end if;

  raise notice 'GDJ welcome and referral reward smoke test passed.';
end;
$$;
