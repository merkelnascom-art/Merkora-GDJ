-- Run after 202611290006_organization_workspaces.sql on a disposable/local Supabase database.
-- Read-only security and referential-integrity smoke test.

do $body$
declare
  v_table text;
  v_rls boolean;
begin
  foreach v_table in array array[
    'organizations',
    'organization_memberships',
    'organization_departments',
    'organization_workspaces',
    'organization_project_links',
    'organization_audit_events'
  ]
  loop
    if to_regclass(format('public.%I', v_table)) is null then
      raise exception 'Missing organization table: %', v_table;
    end if;
    select relrowsecurity into v_rls
    from pg_class where oid = to_regclass(format('public.%I', v_table));
    if v_rls is distinct from true then
      raise exception 'RLS is not enabled on public.%', v_table;
    end if;
  end loop;

  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'organization_one_owner_idx') then
    raise exception 'Exactly one owner membership per organization must be enforced.';
  end if;

  if not exists (select 1 from pg_constraint where conrelid = 'public.organization_workspaces'::regclass and conname = 'organization_workspaces_department_same_org')
    or not exists (select 1 from pg_constraint where conrelid = 'public.organization_project_links'::regclass and conname = 'organization_project_workspace_same_org') then
    raise exception 'Workspace and project links must not cross organization boundaries.';
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'organizations_create_owner_membership' and not tgisinternal)
    or not exists (select 1 from pg_trigger where tgname = 'organization_owner_membership_protected' and not tgisinternal)
    or not exists (select 1 from pg_trigger where tgname = 'organization_audit_immutable' and not tgisinternal) then
    raise exception 'Organization owner bootstrap, protection or audit immutability is missing.';
  end if;

  if has_table_privilege('authenticated', 'public.organization_audit_events', 'INSERT')
    or has_table_privilege('authenticated', 'public.organization_audit_events', 'UPDATE')
    or has_table_privilege('authenticated', 'public.organization_audit_events', 'DELETE') then
    raise exception 'Authenticated users must not directly write organization audit events.';
  end if;

  raise notice 'Organization workspace schema/security smoke test passed.';
end;
$body$;
