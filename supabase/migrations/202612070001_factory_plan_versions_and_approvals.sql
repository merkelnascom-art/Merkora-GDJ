-- Durable factory plan versions and explicit approvals.
-- Additive only. This migration creates the records expected by the dispatcher;
-- it does not synthesize a plan or mark any approval as granted.

create table if not exists public.project_memory_plan_versions (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.user_projects(id) on delete restrict,
  version integer not null check (version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  payload_digest text not null check (payload_digest ~ '^[a-f0-9]{64}$'),
  scope_digest text not null check (scope_digest ~ '^[a-f0-9]{64}$'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (project_id, version)
);

create index if not exists project_memory_plan_versions_latest_idx
  on public.project_memory_plan_versions (project_id, version desc);

create table if not exists public.project_memory_approvals (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.user_projects(id) on delete restrict,
  plan_version integer not null check (plan_version > 0),
  approval_kind text not null check (approval_kind in ('client_scope', 'admin_review', 'execution_authorization')),
  decision text not null check (decision in ('approved', 'rejected', 'changes_requested')),
  plan_digest text not null check (plan_digest ~ '^[a-f0-9]{64}$'),
  scope_digest text not null check (scope_digest ~ '^[a-f0-9]{64}$'),
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  ai_processing_consent boolean not null default false,
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  constraint project_memory_approvals_plan_fk
    foreign key (project_id, plan_version)
    references public.project_memory_plan_versions(project_id, version)
    on delete restrict
);

create unique index if not exists project_memory_approvals_one_current_decision_idx
  on public.project_memory_approvals (project_id, plan_version, approval_kind);

create index if not exists project_memory_approvals_plan_lookup_idx
  on public.project_memory_approvals (project_id, plan_version, decision);

alter table public.project_memory_plan_versions enable row level security;
alter table public.project_memory_approvals enable row level security;

revoke all on public.project_memory_plan_versions from public, anon, authenticated;
revoke all on public.project_memory_approvals from public, anon, authenticated;
grant select, insert on public.project_memory_plan_versions to service_role;
grant select, insert on public.project_memory_approvals to service_role;
