-- Allow the MerKora primary administrator to review closure requests.
-- Additive only; no account or financial record is deleted.
alter table public.merkora_account_closure_requests
  add column if not exists user_email text;

grant update on public.merkora_account_closure_requests to authenticated;

drop policy if exists merkora_account_closure_requests_admin_read on public.merkora_account_closure_requests;
create policy merkora_account_closure_requests_admin_read
  on public.merkora_account_closure_requests for select to authenticated
  using (lower(coalesce((select auth.jwt()->>'email'), '')) = 'merkoragdj@gmail.com');

drop policy if exists merkora_account_closure_requests_admin_update on public.merkora_account_closure_requests;
create policy merkora_account_closure_requests_admin_update
  on public.merkora_account_closure_requests for update to authenticated
  using (lower(coalesce((select auth.jwt()->>'email'), '')) = 'merkoragdj@gmail.com')
  with check (lower(coalesce((select auth.jwt()->>'email'), '')) = 'merkoragdj@gmail.com');

comment on column public.merkora_account_closure_requests.user_email is
  'Adresse e-mail au moment de la demande, conservée pour permettre son examen administratif.';
