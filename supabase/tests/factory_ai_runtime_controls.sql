-- Read-only security smoke test for MerKora's global Factory AI switch.
do $$
declare
  v_definition text;
begin
  if to_regclass('public.merkora_runtime_settings') is null
    or to_regclass('public.merkora_runtime_setting_events') is null then
    raise exception 'Runtime control tables are missing.';
  end if;

  if not exists (
    select 1 from pg_class
    where oid = 'public.merkora_runtime_settings'::regclass and relrowsecurity
  ) or not exists (
    select 1 from pg_class
    where oid = 'public.merkora_runtime_setting_events'::regclass and relrowsecurity
  ) then
    raise exception 'Runtime control tables must have RLS enabled.';
  end if;

  if not exists (
    select 1 from public.merkora_runtime_settings
    where setting_key = 'global' and factory_ai_enabled = false
  ) then
    raise exception 'Factory AI must remain disabled by default.';
  end if;

  if has_table_privilege('authenticated', 'public.merkora_runtime_settings', 'SELECT')
    or has_table_privilege('authenticated', 'public.merkora_runtime_settings', 'UPDATE')
    or has_table_privilege('authenticated', 'public.merkora_runtime_setting_events', 'INSERT')
    or has_table_privilege('authenticated', 'public.merkora_runtime_setting_events', 'UPDATE')
    or has_table_privilege('authenticated', 'public.merkora_runtime_setting_events', 'DELETE') then
    raise exception 'Authenticated users must not directly read or mutate runtime controls.';
  end if;

  if not has_function_privilege('authenticated', 'public.gdj_get_factory_ai_status()', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.gdj_admin_set_factory_ai_enabled(boolean,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_get_factory_ai_status()', 'EXECUTE')
    or has_function_privilege('anon', 'public.gdj_admin_set_factory_ai_enabled(boolean,text)', 'EXECUTE') then
    raise exception 'Runtime control RPC permissions are incorrect.';
  end if;

  select pg_get_functiondef('public.gdj_admin_set_factory_ai_enabled(boolean,text)'::regprocedure)
  into v_definition;
  if position('is_merkora_admin' in v_definition) = 0
    or position('merkora_runtime_setting_events' in v_definition) = 0 then
    raise exception 'Factory AI changes must be admin-only and audited.';
  end if;

  raise notice 'Factory AI runtime-control smoke test passed.';
end;
$$;
