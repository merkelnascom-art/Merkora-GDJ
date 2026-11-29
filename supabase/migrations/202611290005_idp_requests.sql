-- IDP human-guided request workflow. Additive schema only.
-- Apply only in an isolated Supabase environment after review. Never auto-apply in production.

create table if not exists public.idp_requests (
  id uuid primary key default gen_random_uuid(),
  client_user_id uuid not null references auth.users(id) on delete restrict,
  dossier_id text not null check (length(btrim(dossier_id)) between 1 and 160),
  project_name text not null check (length(btrim(project_name)) between 1 and 160),
  activity text not null check (length(btrim(activity)) between 1 and 10000),
  difficulty text not null check (length(btrim(difficulty)) between 1 and 10000),
  objective text,
  support text[] not null default '{}',
  additional_notes text,
  status text not null default 'submitted'
    check (status in ('submitted', 'under_review', 'awaiting_client', 'accepted', 'rejected', 'closed')),
  assigned_admin uuid references auth.users(id) on delete set null,
  admin_notes text,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
);

create index if not exists idp_requests_client_created_idx
  on public.idp_requests (client_user_id, submitted_at desc);
create index if not exists idp_requests_queue_idx
  on public.idp_requests (status, submitted_at asc);
create index if not exists idp_requests_assignee_idx
  on public.idp_requests (assigned_admin, status, updated_at desc);

create table if not exists public.idp_request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.idp_requests(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('submitted', 'status_changed', 'assigned', 'admin_note')),
  previous_status text,
  new_status text,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists idp_request_events_request_created_idx
  on public.idp_request_events (request_id, created_at asc);

alter table public.idp_requests enable row level security;
alter table public.idp_request_events enable row level security;

revoke all on public.idp_requests, public.idp_request_events from anon, authenticated;\ngrant select, insert, update on public.idp_requests to authenticated;\ngrant select on public.idp_request_events to authenticated;

drop policy if exists idp_requests_client_read on public.idp_requests;
create policy idp_requests_client_read on public.idp_requests
  for select to authenticated
  using (client_user_id = (select auth.uid()) or public.is_merkora_admin());

drop policy if exists idp_requests_client_insert on public.idp_requests;
create policy idp_requests_client_insert on public.idp_requests
  for insert to authenticated
  with check (client_user_id = (select auth.uid()) and status = 'submitted' and assigned_admin is null and admin_notes is null);

drop policy if exists idp_requests_admin_update on public.idp_requests;
create policy idp_requests_admin_update on public.idp_requests
  for update to authenticated
  using (public.is_merkora_admin())
  with check (public.is_merkora_admin());

drop policy if exists idp_request_events_read on public.idp_request_events;
create policy idp_request_events_read on public.idp_request_events
  for select to authenticated
  using (
    public.is_merkora_admin()
    or exists (
      select 1 from public.idp_requests r
      where r.id = request_id and r.client_user_id = (select auth.uid())
    )
  );

create or replace function public.idp_record_request_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.idp_request_events (request_id, actor_user_id, event_type, new_status)
    values (new.id, auth.uid(), 'submitted', new.status);
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.idp_request_events (request_id, actor_user_id, event_type, previous_status, new_status)
    values (new.id, auth.uid(), 'status_changed', old.status, new.status);
  end if;
  if new.assigned_admin is distinct from old.assigned_admin then
    insert into public.idp_request_events (request_id, actor_user_id, event_type, details)
    values (new.id, auth.uid(), 'assigned', jsonb_build_object('assigned_admin', new.assigned_admin));
  end if;
  if new.admin_notes is distinct from old.admin_notes then
    insert into public.idp_request_events (request_id, actor_user_id, event_type, details)
    values (new.id, auth.uid(), 'admin_note', jsonb_build_object('note_changed', true));
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists idp_requests_audit on public.idp_requests;
create trigger idp_requests_audit
after insert or update on public.idp_requests
for each row execute function public.idp_record_request_event();

create or replace function public.idp_reject_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'L’historique des demandes IDP est immuable.';
end;
$$;

drop trigger if exists idp_request_events_immutable on public.idp_request_events;
create trigger idp_request_events_immutable
before update or delete on public.idp_request_events
for each row execute function public.idp_reject_event_mutation();

comment on table public.idp_requests is
  'Demandes client du parcours IDP, distinctes des dossiers DRT et Catalogue.';
comment on table public.idp_request_events is
  'Historique append-only des statuts, affectations et notes administratives IDP.';
