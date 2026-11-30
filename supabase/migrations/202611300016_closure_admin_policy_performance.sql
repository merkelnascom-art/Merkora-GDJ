-- Keep administrator closure review policies efficient at scale.
-- The email claim is supplied by Supabase Auth, not editable user metadata.

drop policy if exists merkora_account_closure_requests_admin_read
  on public.merkora_account_closure_requests;
create policy merkora_account_closure_requests_admin_read
  on public.merkora_account_closure_requests for select to authenticated
  using (lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'merkoragdj@gmail.com');

drop policy if exists merkora_account_closure_requests_admin_update
  on public.merkora_account_closure_requests;
create policy merkora_account_closure_requests_admin_update
  on public.merkora_account_closure_requests for update to authenticated
  using (lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'merkoragdj@gmail.com')
  with check (lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'merkoragdj@gmail.com');
