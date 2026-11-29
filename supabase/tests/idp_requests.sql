-- Run after 202611290005_idp_requests.sql on a disposable/local Supabase database.
-- Read-only schema, RLS and audit smoke test.

do $body$
declare
  v_rls boolean;
begin
  if to_regclass('public.idp_requests') is null then
    raise exception 'Missing IDP requests table.';
  end if;
  if to_regclass('public.idp_request_events') is null then
    raise exception 'Missing IDP request events table.';
  end if;

  select relrowsecurity into v_rls from pg_class where oid = 'public.idp_requests'::regclass;
  if v_rls is distinct from true then
    raise exception 'RLS must be enabled on IDP requests.';
  end if;
  select relrowsecurity into v_rls from pg_class where oid = 'public.idp_request_events'::regclass;
  if v_rls is distinct from true then
    raise exception 'RLS must be enabled on IDP request events.';
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'idp_requests' and policyname = 'idp_requests_client_read')
    or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'idp_requests' and policyname = 'idp_requests_client_insert')
    or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'idp_requests' and policyname = 'idp_requests_admin_update') then
    raise exception 'IDP request client/admin policies are incomplete.';
  end if;

  if has_table_privilege('authenticated', 'public.idp_requests', 'DELETE')
    or has_table_privilege('authenticated', 'public.idp_request_events', 'UPDATE')
    or has_table_privilege('authenticated', 'public.idp_request_events', 'DELETE') then
    raise exception 'IDP requests and event history must not be directly deleted or rewritten.';
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'idp_requests_audit' and not tgisinternal)
    or not exists (select 1 from pg_trigger where tgname = 'idp_request_events_immutable' and not tgisinternal) then
    raise exception 'IDP request audit or event immutability trigger is missing.';
  end if;

  raise notice 'IDP request schema/security smoke test passed.';
end;
$body$;
