-- MerKora legal consent, recoverable project trash, and support inbox.
-- Additive only. No existing customer/project/financial rows are deleted.

create table if not exists public.merkora_terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null,
  privacy_version text not null,
  accepted_at timestamptz not null default now(),
  source text not null default 'signup',
  unique (user_id, terms_version, privacy_version)
);
alter table public.merkora_terms_acceptances enable row level security;
revoke all on public.merkora_terms_acceptances from public, anon, authenticated;
grant select on public.merkora_terms_acceptances to authenticated;
create policy merkora_terms_acceptances_owner_read on public.merkora_terms_acceptances
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function private.capture_merkora_terms_acceptance()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  accepted boolean;
  terms_v text;
  privacy_v text;
begin
  accepted := coalesce((new.raw_user_meta_data ->> 'merkora_terms_accepted') = 'true', false);
  terms_v := new.raw_user_meta_data ->> 'merkora_terms_version';
  privacy_v := new.raw_user_meta_data ->> 'merkora_privacy_version';
  if accepted and terms_v = '1.0' and privacy_v = '1.0' then
    insert into public.merkora_terms_acceptances(user_id, terms_version, privacy_version, source)
    values (new.id, terms_v, privacy_v, 'signup')
    on conflict (user_id, terms_version, privacy_version) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function private.capture_merkora_terms_acceptance() from public, anon, authenticated;
drop trigger if exists merkora_capture_terms_acceptance on auth.users;
create trigger merkora_capture_terms_acceptance
  after insert on auth.users
  for each row execute function private.capture_merkora_terms_acceptance();

alter table public.user_projects
  add column if not exists archived_at timestamptz,
  add column if not exists purge_after timestamptz,
  add column if not exists deletion_requested_at timestamptz;
alter table public.user_project_dossiers
  add column if not exists archived_at timestamptz,
  add column if not exists purge_after timestamptz,
  add column if not exists deletion_requested_at timestamptz;
create index if not exists user_projects_active_owner_idx
  on public.user_projects(user_id, updated_at desc) where archived_at is null;
create index if not exists user_project_dossiers_active_owner_idx
  on public.user_project_dossiers(user_id, updated_at desc) where archived_at is null;

create table if not exists public.merkora_support_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (char_length(subject) between 1 and 180),
  status text not null default 'open' check (status in ('open','in_progress','waiting_client','resolved','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.merkora_support_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.merkora_support_threads(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_role text not null check (sender_role in ('client','admin')),
  body text not null check (char_length(body) between 1 and 10000),
  created_at timestamptz not null default now()
);
create index if not exists merkora_support_threads_owner_idx on public.merkora_support_threads(user_id, updated_at desc);
create index if not exists merkora_support_messages_thread_idx on public.merkora_support_messages(thread_id, created_at);
alter table public.merkora_support_threads enable row level security;
alter table public.merkora_support_messages enable row level security;
revoke all on public.merkora_support_threads, public.merkora_support_messages from public, anon;
grant select, insert, update on public.merkora_support_threads to authenticated;
grant select, insert on public.merkora_support_messages to authenticated;
create policy merkora_support_threads_owner_read on public.merkora_support_threads
  for select to authenticated using (user_id = (select auth.uid()));
create policy merkora_support_threads_owner_insert on public.merkora_support_threads
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy merkora_support_threads_owner_update on public.merkora_support_threads
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy merkora_support_messages_thread_read on public.merkora_support_messages
  for select to authenticated using (
    exists (select 1 from public.merkora_support_threads t
      where t.id = thread_id and t.user_id = (select auth.uid()))
  );
create policy merkora_support_messages_owner_insert on public.merkora_support_messages
  for insert to authenticated with check (
    sender_id = (select auth.uid()) and sender_role = 'client'
    and exists (select 1 from public.merkora_support_threads t
      where t.id = thread_id and t.user_id = (select auth.uid()))
  );

comment on table public.merkora_terms_acceptances is 'Versioned record of explicit acceptance of MerKora legal texts at account creation.';
comment on table public.merkora_support_threads is 'Client support conversations, separate from MerKora IDP project discovery.';
comment on table public.merkora_support_messages is 'Append-only client/admin support messages.';
