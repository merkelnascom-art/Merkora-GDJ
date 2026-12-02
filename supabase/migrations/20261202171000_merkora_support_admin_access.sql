-- Admin-side support access is restricted to the primary MerKora administrator.
grant update on public.merkora_support_threads to authenticated;
grant insert on public.merkora_support_messages to authenticated;
create policy merkora_support_threads_admin_read on public.merkora_support_threads
 for select to authenticated using (lower(coalesce((select auth.jwt()->>'email'),''))='merkoragdj@gmail.com');
create policy merkora_support_threads_admin_update on public.merkora_support_threads
 for update to authenticated using (lower(coalesce((select auth.jwt()->>'email'),''))='merkoragdj@gmail.com')
 with check (lower(coalesce((select auth.jwt()->>'email'),''))='merkoragdj@gmail.com');
create policy merkora_support_messages_admin_read on public.merkora_support_messages
 for select to authenticated using (lower(coalesce((select auth.jwt()->>'email'),''))='merkoragdj@gmail.com');
create policy merkora_support_messages_admin_insert on public.merkora_support_messages
 for insert to authenticated with check (
  sender_id=(select auth.uid()) and sender_role='admin'
  and lower(coalesce((select auth.jwt()->>'email'),''))='merkoragdj@gmail.com'
  and exists(select 1 from public.merkora_support_threads t where t.id=thread_id)
 );
