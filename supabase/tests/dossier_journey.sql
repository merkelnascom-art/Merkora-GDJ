-- Run after 202611290004_dossier_journey_type.sql on a disposable/local Supabase database.
-- Read-only schema smoke test.

do $body$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'user_project_dossiers'
      and column_name = 'journey'
      and is_nullable = 'NO'
  ) then
    raise exception 'Cloud dossiers must store a non-null journey.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_project_dossiers'::regclass
      and conname = 'user_project_dossiers_journey_check'
  ) then
    raise exception 'Cloud dossier journey constraint is missing.';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'user_project_dossiers_owner_journey_updated_idx'
  ) then
    raise exception 'Cloud dossier journey index is missing.';
  end if;

  if not exists (
    select 1 from pg_class
    where oid = 'public.user_project_dossiers'::regclass
      and relrowsecurity = true
  ) then
    raise exception 'Cloud dossier RLS must remain enabled.';
  end if;

  raise notice 'Dossier journey schema smoke test passed.';
end;
$body$;
