-- Run only after 202611290001_idp_human_guided_workflow.sql on a disposable/local Supabase database.
-- This is a read-only schema/security smoke test; it does not create or modify user data.

do $$
declare
  v_table text;
  v_rls boolean;
  v_policy text;
  v_definition text;
begin
  foreach v_table in array array[
    'idp_requests',
    'idp_messages',
    'idp_assignments',
    'idp_request_events',
    'idp_dossier_versions',
    'idp_validations'
  ]
  loop
    if to_regclass(format('public.%I', v_table)) is null then
      raise exception 'Missing IDP table: %', v_table;
    end if;

    select c.relrowsecurity into v_rls
    from pg_class c
    where c.oid = to_regclass(format('public.%I', v_table));

    if v_rls is distinct from true then
      raise exception 'RLS is not enabled on public.%', v_table;
    end if;
  end loop;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'idp_messages'
      and policyname = 'idp_messages_select_visible'
      and qual ilike '%visibility%'
  ) then
    raise exception 'Client/internal message visibility policy is missing.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'idp_assignments'
      and policyname = 'idp_assignments_select_staff'
      and qual ilike '%assigned_to%'
  ) then
    raise exception 'Assignment history is not scoped to assigned staff.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'idp_request_events'
      and policyname = 'idp_request_events_select_staff'
      and qual ilike '%assigned_to%'
  ) then
    raise exception 'Request events are not scoped to assigned staff.';
  end if;

  if has_table_privilege('authenticated', 'public.idp_requests', 'INSERT')
    or has_table_privilege('authenticated', 'public.idp_requests', 'UPDATE')
    or has_table_privilege('authenticated', 'public.idp_requests', 'DELETE') then
    raise exception 'Authenticated users must not write idp_requests directly.';
  end if;

  if has_table_privilege('authenticated', 'public.idp_messages', 'INSERT')
    or has_table_privilege('authenticated', 'public.idp_messages', 'UPDATE')
    or has_table_privilege('authenticated', 'public.idp_messages', 'DELETE') then
    raise exception 'Authenticated users must not write idp_messages directly.';
  end if;

  if has_table_privilege('authenticated', 'public.idp_dossier_versions', 'INSERT')
    or has_table_privilege('authenticated', 'public.idp_dossier_versions', 'UPDATE')
    or has_table_privilege('authenticated', 'public.idp_dossier_versions', 'DELETE') then
    raise exception 'Dossier versions must be immutable and RPC-created.';
  end if;

  if has_table_privilege('authenticated', 'public.idp_assignments', 'INSERT')
    or has_table_privilege('authenticated', 'public.idp_assignments', 'UPDATE')
    or has_table_privilege('authenticated', 'public.idp_assignments', 'DELETE')
    or has_table_privilege('authenticated', 'public.idp_request_events', 'INSERT')
    or has_table_privilege('authenticated', 'public.idp_request_events', 'UPDATE')
    or has_table_privilege('authenticated', 'public.idp_request_events', 'DELETE')
    or has_table_privilege('authenticated', 'public.idp_validations', 'INSERT')
    or has_table_privilege('authenticated', 'public.idp_validations', 'UPDATE')
    or has_table_privilege('authenticated', 'public.idp_validations', 'DELETE') then
    raise exception 'IDP assignment, event and validation history must be immutable and RPC-created.';
  end if;

  if not has_function_privilege('authenticated', 'public.idp_send_message(uuid,text,text,uuid)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.idp_assign_request(uuid,uuid,text)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.idp_set_request_status(uuid,text,text)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.idp_create_dossier_version(uuid,jsonb,text,uuid)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.idp_validate_dossier(uuid,uuid,text,text)', 'EXECUTE') then
    raise exception 'One or more authenticated IDP RPC grants are missing.';
  end if;

  if has_function_privilege('anon', 'public.idp_create_request(text,text,uuid)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.idp_create_request(text,text,uuid)', 'EXECUTE') then
    raise exception 'IDP request RPC grants are incorrect.';
  end if;

  if has_function_privilege('authenticated', 'public.is_merkora_staff_user(uuid)', 'EXECUTE') then
    raise exception 'Private staff lookup must not be directly callable by clients.';
  end if;

  if not has_function_privilege('authenticated', 'public.idp_list_staff()', 'EXECUTE')
    or has_function_privilege('anon', 'public.idp_list_staff()', 'EXECUTE') then
    raise exception 'The staff directory must be administrator-only through its RPC.';
  end if;

  select p.prosecdef into v_rls
  from pg_proc p
  where p.oid = 'public.idp_create_request(text,text,uuid)'::regprocedure;
  if v_rls is distinct from true then
    raise exception 'IDP write RPCs must use explicit SECURITY DEFINER authorization.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'idp_messages_immutable'
      and not tgisinternal
  ) then
    raise exception 'Immutable message trigger is missing.';
  end if;

  if not exists (
    select 1
    from pg_attribute
    where attrelid = 'public.idp_dossier_versions'::regclass
      and attname = 'version_key'
      and attnotnull
      and not attisdropped
  ) then
    raise exception 'Dossier publication idempotency key is missing or nullable.';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.idp_dossier_versions'::regclass
      and contype = 'u'
      and pg_get_constraintdef(oid) ilike '%(request_id, version_key)%'
  ) then
    raise exception 'Dossier publication key must be unique per request.';
  end if;

  if (
    select a.attnotnull
    from pg_attribute a
    where a.attrelid = 'public.idp_requests'::regclass
      and a.attname = 'client_user_id'
      and not a.attisdropped
  ) then
    raise exception 'Client account deletion must not be blocked by IDP request retention.';
  end if;

  if not exists (
    select 1
    from pg_trigger
    where tgname = 'idp_requests_mark_client_anonymized'
      and not tgisinternal
  ) then
    raise exception 'Client ownership anonymization trigger is missing.';
  end if;

  raise notice 'IDP schema/security smoke test passed.';
end;
$$;
