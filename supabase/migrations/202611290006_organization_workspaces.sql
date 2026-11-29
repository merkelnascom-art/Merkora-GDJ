-- Organization workspace foundation. Additive schema only.
-- Review and apply only in an isolated Supabase environment; never auto-apply in production.

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (length(btrim(name)) between 2 and 160),
  status text not null default 'active' check (status in ('active', 'suspended', 'closed')),
  subscription_plan text not null default 'organisation' check (subscription_plan in ('createur', 'organisation')),
  included_seat_limit integer not null default 1 check (included_seat_limit >= 1),
  additional_seats integer not null default 0 check (additional_seats >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  role text not null check (role in ('owner', 'admin', 'department_manager', 'project_manager', 'collaborator', 'auditor', 'external_partner')),
  status text not null default 'active' check (status in ('active', 'suspended', 'revoked')),
  permissions jsonb not null default '[]'::jsonb check (jsonb_typeof(permissions) = 'array'),
  department_ids uuid[] not null default '{}',
  workspace_ids uuid[] not null default '{}',
  project_refs text[] not null default '{}',
  invited_by uuid references auth.users(id) on delete set null,
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table if not exists public.organization_departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null check (length(btrim(name)) between 2 and 120),
  description text,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id)
);

create table if not exists public.organization_workspaces (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  department_id uuid,
  name text not null check (length(btrim(name)) between 2 and 120),
  description text,
  visibility text not null default 'restricted' check (visibility in ('restricted', 'organization')),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id),
  constraint organization_workspaces_department_same_org foreign key (department_id, organization_id)
    references public.organization_departments(id, organization_id) on delete restrict
);

create table if not exists public.organization_project_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  project_ref text not null check (length(btrim(project_ref)) between 1 and 160),
  department_id uuid,
  workspace_id uuid,
  status text not null default 'active' check (status in ('active', 'archived')),
  linked_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, project_ref),
  constraint organization_project_department_same_org foreign key (department_id, organization_id)
    references public.organization_departments(id, organization_id) on delete restrict,
  constraint organization_project_workspace_same_org foreign key (workspace_id, organization_id)
    references public.organization_workspaces(id, organization_id) on delete restrict
);

create table if not exists public.organization_audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  subject_user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create unique index if not exists organization_one_owner_idx
  on public.organization_memberships (organization_id) where role = 'owner';

create index if not exists organization_memberships_user_idx
  on public.organization_memberships (user_id, status);
create index if not exists organization_memberships_org_role_idx
  on public.organization_memberships (organization_id, role, status);
create index if not exists organization_departments_org_idx
  on public.organization_departments (organization_id, status);
create index if not exists organization_workspaces_org_idx
  on public.organization_workspaces (organization_id, department_id, status);
create index if not exists organization_project_links_org_idx
  on public.organization_project_links (organization_id, status);
create index if not exists organization_audit_events_org_created_idx
  on public.organization_audit_events (organization_id, created_at desc);

create or replace function public.is_org_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and o.status = 'active'
  );
$$;

create or replace function public.is_org_admin(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.role in ('owner', 'admin')
  );
$$;

revoke all on function public.is_org_member(uuid) from public, anon;
revoke all on function public.is_org_admin(uuid) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.is_org_admin(uuid) to authenticated;

alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.organization_departments enable row level security;
alter table public.organization_workspaces enable row level security;
alter table public.organization_project_links enable row level security;
alter table public.organization_audit_events enable row level security;

revoke all on public.organizations, public.organization_memberships, public.organization_departments, public.organization_workspaces, public.organization_project_links, public.organization_audit_events from anon, authenticated;\ngrant select, insert, update on public.organizations to authenticated;\ngrant select, insert, update on public.organization_memberships to authenticated;\ngrant select, insert, update on public.organization_departments to authenticated;\ngrant select, insert, update on public.organization_workspaces to authenticated;\ngrant select, insert, update on public.organization_project_links to authenticated;\ngrant select on public.organization_audit_events to authenticated;

drop policy if exists organizations_read_member on public.organizations;
create policy organizations_read_member on public.organizations for select to authenticated
  using (public.is_org_member(id));
drop policy if exists organizations_create_owner on public.organizations;
create policy organizations_create_owner on public.organizations for insert to authenticated
  with check (owner_user_id = (select auth.uid()));
drop policy if exists organizations_update_admin on public.organizations;
create policy organizations_update_admin on public.organizations for update to authenticated
  using (public.is_org_admin(id)) with check (public.is_org_admin(id));

drop policy if exists organization_memberships_read on public.organization_memberships;
create policy organization_memberships_read on public.organization_memberships for select to authenticated
  using (user_id = (select auth.uid()) or public.is_org_admin(organization_id));
drop policy if exists organization_memberships_admin_insert on public.organization_memberships;
create policy organization_memberships_admin_insert on public.organization_memberships for insert to authenticated
  with check (public.is_org_admin(organization_id));
drop policy if exists organization_memberships_admin_update on public.organization_memberships;
create policy organization_memberships_admin_update on public.organization_memberships for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));

drop policy if exists organization_departments_read on public.organization_departments;
create policy organization_departments_read on public.organization_departments for select to authenticated
  using (public.is_org_member(organization_id));
drop policy if exists organization_departments_admin_write on public.organization_departments;
create policy organization_departments_admin_write on public.organization_departments for all to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));

drop policy if exists organization_workspaces_read on public.organization_workspaces;
create policy organization_workspaces_read on public.organization_workspaces for select to authenticated
  using (public.is_org_member(organization_id));
drop policy if exists organization_workspaces_admin_write on public.organization_workspaces;
create policy organization_workspaces_admin_write on public.organization_workspaces for all to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));

drop policy if exists organization_project_links_read on public.organization_project_links;
create policy organization_project_links_read on public.organization_project_links for select to authenticated
  using (public.is_org_member(organization_id));
drop policy if exists organization_project_links_admin_write on public.organization_project_links;
create policy organization_project_links_admin_write on public.organization_project_links for all to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));

drop policy if exists organization_audit_admin_read on public.organization_audit_events;
create policy organization_audit_admin_read on public.organization_audit_events for select to authenticated
  using (public.is_org_admin(organization_id));

create or replace function public.organization_create_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_memberships (
    organization_id, user_id, role, status, permissions, joined_at
  ) values (
    new.id, new.owner_user_id, 'owner', 'active', '["*"]'::jsonb, now()
  );
  insert into public.organization_audit_events (organization_id, actor_user_id, subject_user_id, event_type, details)
  values (new.id, new.owner_user_id, new.owner_user_id, 'organization_created', jsonb_build_object('name', new.name));
  return new;
end;
$$;

revoke all on function public.organization_create_owner_membership() from public, anon, authenticated;
drop trigger if exists organizations_create_owner_membership on public.organizations;
create trigger organizations_create_owner_membership
after insert on public.organizations
for each row execute function public.organization_create_owner_membership();


create or replace function public.organization_protect_owner_membership()
returns trigger
language plpgsql
set search_path = ''
as $
begin
  if old.role = 'owner' then
    if tg_op = 'DELETE' or new.role <> 'owner' or new.status <> 'active' or new.user_id <> old.user_id then
      raise exception 'Le propriétaire principal doit être transféré par une procédure dédiée ; son accès ne peut pas être retiré ici.';
    end if;
  end if;
  return new;
end;
$;

revoke all on function public.organization_protect_owner_membership() from public, anon, authenticated;
drop trigger if exists organization_owner_membership_protected on public.organization_memberships;
create trigger organization_owner_membership_protected
before update or delete on public.organization_memberships
for each row execute function public.organization_protect_owner_membership();

create or replace function public.organization_audit_membership_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_audit_events (
    organization_id, actor_user_id, subject_user_id, event_type, details
  ) values (
    coalesce(new.organization_id, old.organization_id),
    auth.uid(),
    coalesce(new.user_id, old.user_id),
    case when tg_op = 'INSERT' then 'member_added' else 'member_updated' end,
    jsonb_build_object(
      'role', coalesce(new.role, old.role),
      'status', coalesce(new.status, old.status)
    )
  );
  return new;
end;
$$;

revoke all on function public.organization_audit_membership_change() from public, anon, authenticated;
drop trigger if exists organization_membership_audit on public.organization_memberships;
create trigger organization_membership_audit
after insert or update on public.organization_memberships
for each row execute function public.organization_audit_membership_change();

create or replace function public.organization_reject_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Le journal d’audit Organisation est immuable.';
end;
$$;

drop trigger if exists organization_audit_immutable on public.organization_audit_events;
create trigger organization_audit_immutable
before update or delete on public.organization_audit_events
for each row execute function public.organization_reject_audit_mutation();

comment on table public.organizations is 'Espace multi-organisation MerKora avec sièges contractuels et hiérarchie.';
comment on table public.organization_memberships is 'Membres, rôles, permissions et périmètres d’accès par organisation.';
comment on table public.organization_audit_events is 'Journal append-only des actions de gouvernance Organisation.';
