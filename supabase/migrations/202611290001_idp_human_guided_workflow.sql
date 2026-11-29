-- MerKora IDP: human-guided requests, counselor assignment, messages and immutable dossier versions.
-- Additive only. This migration is a proposal until explicitly reviewed and applied to an isolated environment.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.idp_requests (
  id uuid primary key default gen_random_uuid(),
  client_user_id uuid references auth.users(id) on delete set null,
  client_anonymized_at timestamptz,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  initial_description text not null check (char_length(btrim(initial_description)) between 1 and 12000),
  client_submission_key uuid not null,
  status text not null default 'submitted'
    check (status in ('submitted','triage','assigned','in_progress','waiting_client','ready_for_validation','changes_requested','validated','quoted','closed','cancelled')),
  assigned_to uuid references auth.users(id) on delete set null,
  current_dossier_version integer not null default 0 check (current_dossier_version >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  unique (client_user_id, client_submission_key)
);

create table if not exists public.idp_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.idp_requests(id) on delete restrict,
  sender_user_id uuid not null,
  client_message_key uuid not null,
  sender_role text not null check (sender_role in ('client','designer','developer','admin','superadmin')),
  visibility text not null default 'client' check (visibility in ('client','internal')),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  created_at timestamptz not null default now(),
  unique (request_id, sender_user_id, client_message_key)
);

create table if not exists public.idp_assignments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.idp_requests(id) on delete restrict,
  assigned_to uuid not null,
  assigned_by uuid not null,
  assignment_type text not null check (assignment_type in ('assigned','reassigned')),
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.idp_request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.idp_requests(id) on delete restrict,
  actor_user_id uuid,
  event_type text not null check (event_type in ('request_created','message_sent','assigned','reassigned','status_changed','dossier_version_published','client_validation')),
  from_status text,
  to_status text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.idp_dossier_versions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.idp_requests(id) on delete restrict,
  version_key uuid not null,
  version integer not null check (version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  payload_digest text not null,
  change_summary text not null check (char_length(btrim(change_summary)) between 1 and 2000),
  status text not null default 'ready_for_validation' check (status = 'ready_for_validation'),
  client_visible boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (request_id, version),
  unique (request_id, version_key)
);

create table if not exists public.idp_validations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.idp_requests(id) on delete restrict,
  dossier_version_id uuid not null references public.idp_dossier_versions(id) on delete restrict,
  actor_user_id uuid,
  decision text not null check (decision in ('approved','changes_requested','deferred')),
  comment text,
  created_at timestamptz not null default now()
);

create index if not exists idp_requests_client_activity_idx
  on public.idp_requests (client_user_id, last_activity_at desc);
create index if not exists idp_requests_assignee_activity_idx
  on public.idp_requests (assigned_to, last_activity_at desc);
create index if not exists idp_messages_request_created_idx
  on public.idp_messages (request_id, created_at);
create index if not exists idp_assignments_request_created_idx
  on public.idp_assignments (request_id, created_at desc);
create index if not exists idp_request_events_request_created_idx
  on public.idp_request_events (request_id, created_at desc);
create index if not exists idp_dossier_versions_request_version_idx
  on public.idp_dossier_versions (request_id, version desc);
create index if not exists idp_validations_request_created_idx
  on public.idp_validations (request_id, created_at desc);

-- Staff lookup is private. The public helper only exposes the current user's staff status.
create or replace function public.idp_mark_client_anonymized()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.client_user_id is not null and new.client_user_id is null then
    new.client_anonymized_at := coalesce(new.client_anonymized_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists idp_requests_mark_client_anonymized on public.idp_requests;
create trigger idp_requests_mark_client_anonymized
before update of client_user_id on public.idp_requests
for each row execute function public.idp_mark_client_anonymized();

create or replace function public.is_merkora_staff_user(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null and (
    exists (
      select 1
      from auth.users u
      where u.id = p_user_id
        and lower(coalesce(u.email, '')) = 'merkoragdj@gmail.com'
    )
    or exists (
      select 1
      from public.user_profiles p
      where p.user_id = p_user_id
        and p.role in ('designer','developer','admin','superadmin')
    )
  );
$$;

create or replace function public.is_merkora_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_merkora_staff_user(auth.uid());
$$;

create or replace function public.idp_list_staff()
returns table(user_id uuid, display_name text, role text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_merkora_admin() then
    raise exception 'Réservé à l’administrateur.' using errcode = '42501';
  end if;

  return query
  select
    u.id,
    coalesce(p.display_name, 'Administrateur MerKora')::text,
    'superadmin'::text
  from auth.users u
  left join public.user_profiles p on p.user_id = u.id
  where lower(coalesce(u.email, '')) = 'merkoragdj@gmail.com'

  union all

  select
    p.user_id,
    coalesce(p.display_name, 'Membre MerKora')::text,
    p.role::text
  from public.user_profiles p
  where p.role in ('designer','developer','admin','superadmin')
    and not exists (
      select 1
      from auth.users u
      where u.id = p.user_id
        and lower(coalesce(u.email, '')) = 'merkoragdj@gmail.com'
    )
  order by 2, 3;
end;
$$;

alter table public.idp_requests enable row level security;
alter table public.idp_messages enable row level security;
alter table public.idp_assignments enable row level security;
alter table public.idp_request_events enable row level security;
alter table public.idp_dossier_versions enable row level security;
alter table public.idp_validations enable row level security;

drop policy if exists idp_requests_select_participants on public.idp_requests;
create policy idp_requests_select_participants
on public.idp_requests for select to authenticated
using (
  client_user_id = auth.uid()
  or public.is_merkora_admin()
  or (assigned_to = auth.uid() and public.is_merkora_staff())
);

drop policy if exists idp_messages_select_visible on public.idp_messages;
create policy idp_messages_select_visible
on public.idp_messages for select to authenticated
using (
  exists (
    select 1
    from public.idp_requests r
    where r.id = request_id
      and (
        public.is_merkora_admin()
        or (r.assigned_to = auth.uid() and public.is_merkora_staff())
        or (r.client_user_id = auth.uid() and visibility = 'client')
      )
  )
);

drop policy if exists idp_assignments_select_staff on public.idp_assignments;
create policy idp_assignments_select_staff
on public.idp_assignments for select to authenticated
using (
  public.is_merkora_admin()
  or exists (
    select 1 from public.idp_requests r
    where r.id = request_id
      and r.assigned_to = auth.uid()
      and public.is_merkora_staff()
  )
);

drop policy if exists idp_request_events_select_staff on public.idp_request_events;
create policy idp_request_events_select_staff
on public.idp_request_events for select to authenticated
using (
  public.is_merkora_admin()
  or exists (
    select 1 from public.idp_requests r
    where r.id = request_id
      and r.assigned_to = auth.uid()
      and public.is_merkora_staff()
  )
);

drop policy if exists idp_dossier_versions_select_participants on public.idp_dossier_versions;
create policy idp_dossier_versions_select_participants
on public.idp_dossier_versions for select to authenticated
using (
  exists (
    select 1
    from public.idp_requests r
    where r.id = request_id
      and (
        public.is_merkora_admin()
        or (r.assigned_to = auth.uid() and public.is_merkora_staff())
        or (r.client_user_id = auth.uid() and client_visible)
      )
  )
);

drop policy if exists idp_validations_select_participants on public.idp_validations;
create policy idp_validations_select_participants
on public.idp_validations for select to authenticated
using (
  exists (
    select 1
    from public.idp_requests r
    where r.id = request_id
      and (
        public.is_merkora_admin()
        or (r.assigned_to = auth.uid() and public.is_merkora_staff())
        or r.client_user_id = auth.uid()
      )
  )
);

-- All writes go through narrowly scoped RPCs. Authenticated users receive SELECT only.
revoke all on public.idp_requests, public.idp_messages, public.idp_assignments,
  public.idp_request_events, public.idp_dossier_versions, public.idp_validations
from anon, authenticated;
grant select on public.idp_requests, public.idp_messages, public.idp_assignments,
  public.idp_request_events, public.idp_dossier_versions, public.idp_validations
to authenticated;

create or replace function public.idp_create_request(p_title text, p_initial_message text, p_submission_key uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if nullif(btrim(p_title), '') is null or char_length(btrim(p_title)) > 160 then
    raise exception 'Le titre doit contenir entre 1 et 160 caractères.';
  end if;
  if nullif(btrim(p_initial_message), '') is null or char_length(btrim(p_initial_message)) > 12000 then
    raise exception 'La description doit contenir entre 1 et 12 000 caractères.';
  end if;
  if p_submission_key is null then
    raise exception 'La clé de soumission est obligatoire.';
  end if;

  select id into v_request_id
  from public.idp_requests
  where client_user_id = auth.uid() and client_submission_key = p_submission_key;
  if found then
    return v_request_id;
  end if;

  insert into public.idp_requests (client_user_id, title, initial_description, client_submission_key)
  values (auth.uid(), btrim(p_title), btrim(p_initial_message), p_submission_key)
  on conflict (client_user_id, client_submission_key) do nothing
  returning id into v_request_id;

  if v_request_id is null then
    select id into v_request_id
    from public.idp_requests
    where client_user_id = auth.uid() and client_submission_key = p_submission_key;
    return v_request_id;
  end if;

  insert into public.idp_messages (request_id, sender_user_id, client_message_key, sender_role, visibility, body)
  values (v_request_id, auth.uid(), p_submission_key, 'client', 'client', btrim(p_initial_message));

  insert into public.idp_request_events (request_id, actor_user_id, event_type, to_status, details)
  values (v_request_id, auth.uid(), 'request_created', 'submitted', jsonb_build_object('title', btrim(p_title)));

  return v_request_id;
end;
$$;

create or replace function public.idp_send_message(
  p_request_id uuid,
  p_body text,
  p_visibility text,
  p_message_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.idp_requests%rowtype;
  v_sender_role text;
  v_message_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if nullif(btrim(p_body), '') is null or char_length(btrim(p_body)) > 10000 then
    raise exception 'Le message doit contenir entre 1 et 10 000 caractères.';
  end if;
  if p_message_key is null then
    raise exception 'La clé de message est obligatoire.';
  end if;
  if p_visibility not in ('client','internal') then
    raise exception 'Visibilité de message invalide.';
  end if;

  select * into v_request
  from public.idp_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'Demande IDP introuvable.';
  end if;
  if v_request.client_user_id = auth.uid() then
    if p_visibility <> 'client' then
      raise exception 'Un client ne peut pas publier une note interne.' using errcode = '42501';
    end if;
    v_sender_role := 'client';
  elsif public.is_merkora_admin() then
    v_sender_role := 'superadmin';
  elsif v_request.assigned_to = auth.uid() and public.is_merkora_staff() then
    select p.role into v_sender_role
    from public.user_profiles p
    where p.user_id = auth.uid();
    if v_sender_role not in ('designer','developer','admin','superadmin') then
      raise exception 'Rôle conseiller invalide.' using errcode = '42501';
    end if;
  else
    raise exception 'Accès à cette conversation refusé.' using errcode = '42501';
  end if;

  select id into v_message_id
  from public.idp_messages
  where request_id = p_request_id
    and sender_user_id = auth.uid()
    and client_message_key = p_message_key;
  if found then
    return v_message_id;
  end if;

  if v_request.status in ('closed','cancelled') then
    raise exception 'Cette demande est clôturée ou annulée ; aucun nouveau message ne peut être ajouté.';
  end if;

  insert into public.idp_messages (request_id, sender_user_id, client_message_key, sender_role, visibility, body)
  values (p_request_id, auth.uid(), p_message_key, v_sender_role, p_visibility, btrim(p_body))
  returning id into v_message_id;

  update public.idp_requests
  set updated_at = now(), last_activity_at = now()
  where id = p_request_id;

  insert into public.idp_request_events (request_id, actor_user_id, event_type, details)
  values (p_request_id, auth.uid(), 'message_sent', jsonb_build_object('message_id', v_message_id, 'visibility', p_visibility));

  return v_message_id;
end;
$$;

create or replace function public.idp_assign_request(
  p_request_id uuid,
  p_assigned_to uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.idp_requests%rowtype;
  v_assignment_id uuid;
  v_assignment_type text;
  v_new_status text;
begin
  if auth.uid() is null or not public.is_merkora_admin() then
    raise exception 'Réservé à l’administrateur.' using errcode = '42501';
  end if;
  if not public.is_merkora_staff_user(p_assigned_to) then
    raise exception 'Le destinataire doit être un membre autorisé de l’équipe.';
  end if;
  if nullif(btrim(p_reason), '') is null or char_length(btrim(p_reason)) > 1000 then
    raise exception 'Le motif d’affectation est obligatoire.';
  end if;

  select * into v_request
  from public.idp_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'Demande IDP introuvable.';
  end if;
  if v_request.status in ('closed','cancelled') then
    raise exception 'Une demande clôturée ou annulée ne peut pas être affectée.';
  end if;
  if v_request.assigned_to = p_assigned_to then
    select id into v_assignment_id
    from public.idp_assignments
    where request_id = p_request_id and assigned_to = p_assigned_to
    order by created_at desc
    limit 1;
    return v_assignment_id;
  end if;

  v_assignment_type := case when v_request.assigned_to is null then 'assigned' else 'reassigned' end;
  v_new_status := case when v_request.status in ('submitted','triage','assigned') then 'assigned' else v_request.status end;

  update public.idp_requests
  set assigned_to = p_assigned_to,
      status = v_new_status,
      updated_at = now(),
      last_activity_at = now()
  where id = p_request_id;

  insert into public.idp_assignments (request_id, assigned_to, assigned_by, assignment_type, reason)
  values (p_request_id, p_assigned_to, auth.uid(), v_assignment_type, btrim(p_reason))
  returning id into v_assignment_id;

  insert into public.idp_request_events (request_id, actor_user_id, event_type, from_status, to_status, details)
  values (
    p_request_id, auth.uid(), v_assignment_type,
    v_request.status, v_new_status,
    jsonb_build_object('assigned_to', p_assigned_to, 'assignment_id', v_assignment_id, 'reason', btrim(p_reason))
  );

  return v_assignment_id;
end;
$$;

create or replace function public.idp_set_request_status(
  p_request_id uuid,
  p_status text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.idp_requests%rowtype;
  v_is_admin boolean;
  v_allowed boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if nullif(btrim(p_reason), '') is null or char_length(btrim(p_reason)) > 1000 then
    raise exception 'Le motif de changement de statut est obligatoire.';
  end if;

  select * into v_request
  from public.idp_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'Demande IDP introuvable.';
  end if;

  v_is_admin := public.is_merkora_admin();
  if not v_is_admin and not (v_request.assigned_to = auth.uid() and public.is_merkora_staff()) then
    raise exception 'Seul le conseiller affecté ou un administrateur peut modifier le statut.' using errcode = '42501';
  end if;

  if p_status not in ('triage','in_progress','waiting_client','changes_requested','quoted','closed','cancelled') then
    raise exception 'Statut IDP non autorisé.';
  end if;

  if v_is_admin then
    v_allowed := case v_request.status
      when 'submitted' then p_status in ('triage','cancelled')
      when 'triage' then p_status in ('in_progress','cancelled')
      when 'assigned' then p_status in ('in_progress','waiting_client','cancelled')
      when 'in_progress' then p_status in ('waiting_client','cancelled')
      when 'waiting_client' then p_status in ('in_progress','cancelled')
      when 'changes_requested' then p_status = 'in_progress'
      when 'validated' then p_status in ('quoted','closed')
      when 'quoted' then p_status = 'closed'
      else false
    end;
  else
    v_allowed := case v_request.status
      when 'assigned' then p_status in ('in_progress','waiting_client')
      when 'in_progress' then p_status = 'waiting_client'
      when 'waiting_client' then p_status = 'in_progress'
      when 'changes_requested' then p_status = 'in_progress'
      else false
    end;
  end if;

  if p_status in ('in_progress','waiting_client') and v_request.assigned_to is null then
    raise exception 'Un conseiller doit être affecté avant de démarrer le traitement.';
  end if;

  if not v_allowed then
    raise exception 'Transition de statut IDP non autorisée.';
  end if;

  update public.idp_requests
  set status = p_status, updated_at = now(), last_activity_at = now()
  where id = p_request_id;

  insert into public.idp_request_events (request_id, actor_user_id, event_type, from_status, to_status, details)
  values (p_request_id, auth.uid(), 'status_changed', v_request.status, p_status, jsonb_build_object('reason', btrim(p_reason)));

  return p_request_id;
end;
$$;

create or replace function public.idp_create_dossier_version(
  p_request_id uuid,
  p_payload jsonb,
  p_change_summary text,
  p_version_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.idp_requests%rowtype;
  v_version integer;
  v_version_id uuid;
  v_existing_digest text;
  v_existing_summary text;
  v_digest text;
  v_change_summary text;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_version_key is null then
    raise exception 'La clé de publication est obligatoire.';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Le dossier doit être un objet JSON.';
  end if;
  if octet_length(p_payload::text) > 1048576 then
    raise exception 'Le dossier dépasse la taille maximale autorisée.';
  end if;
  v_change_summary := nullif(btrim(p_change_summary), '');
  if v_change_summary is null or char_length(v_change_summary) > 2000 then
    raise exception 'Le résumé des changements est obligatoire.';
  end if;
  v_digest := encode(extensions.digest(p_payload::text, 'sha256'), 'hex');

  select * into v_request
  from public.idp_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'Demande IDP introuvable.';
  end if;
  if not public.is_merkora_admin()
    and not (v_request.assigned_to = auth.uid() and public.is_merkora_staff()) then
    raise exception 'Seul le conseiller affecté ou un administrateur peut publier un dossier.' using errcode = '42501';
  end if;

  -- A retried submission with the same key returns the original immutable version.
  select id, payload_digest, change_summary
    into v_version_id, v_existing_digest, v_existing_summary
  from public.idp_dossier_versions
  where request_id = p_request_id and version_key = p_version_key;
  if found then
    if v_existing_digest <> v_digest or v_existing_summary <> v_change_summary then
      raise exception 'Cette clé de publication a déjà été utilisée pour un autre contenu.';
    end if;
    return v_version_id;
  end if;

  if v_request.status not in ('in_progress','changes_requested') then
    raise exception 'La demande doit être en cours ou en correction pour publier une version.';
  end if;

  v_version := v_request.current_dossier_version + 1;
  insert into public.idp_dossier_versions (
    request_id, version_key, version, payload, payload_digest, change_summary, status, client_visible, created_by
  )
  values (
    p_request_id, p_version_key, v_version, p_payload, v_digest, v_change_summary,
    'ready_for_validation', true, auth.uid()
  )
  returning id into v_version_id;

  update public.idp_requests
  set current_dossier_version = v_version,
      status = 'ready_for_validation',
      updated_at = now(),
      last_activity_at = now()
  where id = p_request_id;

  insert into public.idp_request_events (request_id, actor_user_id, event_type, from_status, to_status, details)
  values (
    p_request_id, auth.uid(), 'dossier_version_published', v_request.status, 'ready_for_validation',
    jsonb_build_object('version_id', v_version_id, 'version', v_version, 'digest', v_digest)
  );

  return v_version_id;
end;
$$;

create or replace function public.idp_validate_dossier(
  p_request_id uuid,
  p_version_id uuid,
  p_decision text,
  p_comment text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.idp_requests%rowtype;
  v_version public.idp_dossier_versions%rowtype;
  v_validation_id uuid;
  v_new_status text;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;

  select * into v_request
  from public.idp_requests
  where id = p_request_id
  for update;
  if not found or v_request.client_user_id is distinct from auth.uid() then
    raise exception 'Cette demande ne vous appartient pas.' using errcode = '42501';
  end if;

  select * into v_version
  from public.idp_dossier_versions
  where id = p_version_id and request_id = p_request_id;
  if not found or v_version.status <> 'ready_for_validation' or not v_version.client_visible then
    raise exception 'Cette version n’est pas disponible pour validation.';
  end if;
  if v_version.version <> v_request.current_dossier_version then
    raise exception 'Seule la version actuelle peut être validée.';
  end if;
  if v_request.status <> 'ready_for_validation' then
    raise exception 'La demande n’est pas en attente de validation.';
  end if;
  if p_decision not in ('approved','changes_requested','deferred') then
    raise exception 'Décision de validation invalide.';
  end if;
  if p_comment is not null and char_length(btrim(p_comment)) > 2000 then
    raise exception 'Le commentaire ne peut pas dépasser 2 000 caractères.';
  end if;

  v_new_status := case p_decision
    when 'approved' then 'validated'
    when 'changes_requested' then 'changes_requested'
    else 'waiting_client'
  end;

  insert into public.idp_validations (request_id, dossier_version_id, actor_user_id, decision, comment)
  values (p_request_id, p_version_id, auth.uid(), p_decision, nullif(btrim(p_comment), ''))
  returning id into v_validation_id;

  update public.idp_requests
  set status = v_new_status, updated_at = now(), last_activity_at = now()
  where id = p_request_id;

  insert into public.idp_request_events (request_id, actor_user_id, event_type, from_status, to_status, details)
  values (
    p_request_id, auth.uid(), 'client_validation', 'ready_for_validation', v_new_status,
    jsonb_build_object('version_id', p_version_id, 'decision', p_decision, 'validation_id', v_validation_id)
  );

  return v_validation_id;
end;
$$;

-- Append-only records cannot be edited or deleted, including by ordinary API roles.
create or replace function public.idp_reject_immutable_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Les enregistrements IDP historiques sont immuables.';
end;
$$;

drop trigger if exists idp_messages_immutable on public.idp_messages;
create trigger idp_messages_immutable before update or delete on public.idp_messages
for each row execute function public.idp_reject_immutable_mutation();

drop trigger if exists idp_assignments_immutable on public.idp_assignments;
create trigger idp_assignments_immutable before update or delete on public.idp_assignments
for each row execute function public.idp_reject_immutable_mutation();

drop trigger if exists idp_request_events_immutable on public.idp_request_events;
create trigger idp_request_events_immutable before update or delete on public.idp_request_events
for each row execute function public.idp_reject_immutable_mutation();

drop trigger if exists idp_dossier_versions_immutable on public.idp_dossier_versions;
create trigger idp_dossier_versions_immutable before update or delete on public.idp_dossier_versions
for each row execute function public.idp_reject_immutable_mutation();

drop trigger if exists idp_validations_immutable on public.idp_validations;
create trigger idp_validations_immutable before update or delete on public.idp_validations
for each row execute function public.idp_reject_immutable_mutation();

-- Restrict helper and RPC execution. Trigger-only function is not directly callable.
revoke all on function public.is_merkora_staff_user(uuid) from public, anon, authenticated;
revoke all on function public.idp_mark_client_anonymized() from public, anon, authenticated;
revoke all on function public.is_merkora_staff() from public, anon;
revoke all on function public.idp_list_staff() from public, anon;
revoke all on function public.idp_reject_immutable_mutation() from public, anon, authenticated;
revoke all on function public.idp_create_request(text,text,uuid) from public, anon;
revoke all on function public.idp_send_message(uuid,text,text,uuid) from public, anon;
revoke all on function public.idp_assign_request(uuid,uuid,text) from public, anon;
revoke all on function public.idp_set_request_status(uuid,text,text) from public, anon;
revoke all on function public.idp_create_dossier_version(uuid,jsonb,text,uuid) from public, anon;
revoke all on function public.idp_validate_dossier(uuid,uuid,text,text) from public, anon;

grant execute on function public.is_merkora_staff() to authenticated;
grant execute on function public.idp_list_staff() to authenticated;
grant execute on function public.idp_create_request(text,text,uuid) to authenticated;
grant execute on function public.idp_send_message(uuid,text,text,uuid) to authenticated;
grant execute on function public.idp_assign_request(uuid,uuid,text) to authenticated;
grant execute on function public.idp_set_request_status(uuid,text,text) to authenticated;
grant execute on function public.idp_create_dossier_version(uuid,jsonb,text,uuid) to authenticated;
grant execute on function public.idp_validate_dossier(uuid,uuid,text,text) to authenticated;

comment on table public.idp_requests is 'Demandes IDP indépendantes de Catalogue et DRT.';
comment on table public.idp_messages is 'Conversation IDP append-only ; les notes internes ne sont pas visibles au client.';
comment on table public.idp_dossier_versions is 'Versions immuables du dossier IDP, liées à une demande.';
comment on table public.idp_validations is 'Décisions client append-only liées à une version précise du dossier.';
