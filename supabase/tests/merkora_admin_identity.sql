-- Run after 202611270001_create_merkora_admin_identity.sql
-- Use only against a disposable/local Supabase database.
-- The test changes request-scoped JWT settings only and rolls back its transaction.

begin;

do $$
begin
  if to_regprocedure('public.is_merkora_admin()') is null then
    raise exception 'Canonical MerKora admin identity function is missing.';
  end if;

  if not has_function_privilege('authenticated', 'public.is_merkora_admin()', 'EXECUTE') then
    raise exception 'Authenticated users must be able to evaluate the admin identity helper.';
  end if;

  if has_function_privilege('anon', 'public.is_merkora_admin()', 'EXECUTE') then
    raise exception 'Anonymous users must not execute the admin identity helper.';
  end if;

  perform set_config('request.jwt.claims', '{"email":"merkoragdj@gmail.com"}', true);
  if public.is_merkora_admin() is distinct from true then
    raise exception 'The canonical administrator email must be recognized.';
  end if;

  perform set_config('request.jwt.claims', '{"email":"someone-else@example.com"}', true);
  if public.is_merkora_admin() is distinct from false then
    raise exception 'A different email must not be recognized as the administrator.';
  end if;

  perform set_config('request.jwt.claims', '{"email":"MERKORAGDJ@GMAIL.COM"}', true);
  if public.is_merkora_admin() is distinct from true then
    raise exception 'Administrator email comparison must be case-insensitive.';
  end if;
end;
$$;

rollback;
