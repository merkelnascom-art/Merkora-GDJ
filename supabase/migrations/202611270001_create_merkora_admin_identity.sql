-- Canonical MerKora administrator identity.
-- Keep this helper in migration history so a fresh environment can apply
-- the PCTD and IDP migrations in the same order as the existing project.

create or replace function public.is_merkora_admin()
returns boolean
language sql
stable
set search_path = ''
as $function$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'merkoragdj@gmail.com';
$function$;

revoke all on function public.is_merkora_admin() from public, anon;
grant execute on function public.is_merkora_admin() to authenticated;

comment on function public.is_merkora_admin() is
  'Identité administrateur canonique MerKora GDJ, vérifiée depuis le JWT Supabase.';
