-- Additive prerequisites for the MerKora factory worker on the Test project.
-- Creates only missing evidence/audit tables and a private artifact bucket.
-- Existing jobs, tasks, invoices, users, and stored objects are not modified.

create table if not exists public.project_factory_evidence (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null,
  project_id text not null,
  task_id uuid,
  evidence_type text not null check (evidence_type in (
    'test_result','build_log','screenshot','artifact','review','external_state_check','other'
  )),
  storage_path text not null check (char_length(storage_path) between 1 and 1000),
  content_digest text check (content_digest is null or content_digest ~ '^[a-f0-9]{64}$'),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (job_id, project_id)
    references public.project_factory_jobs(id, project_id) on delete restrict,
  foreign key (task_id, job_id, project_id)
    references public.project_factory_tasks(id, job_id, project_id) on delete restrict
);

create table if not exists public.project_memory_events (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.user_projects(id) on delete restrict,
  event_type text not null check (event_type in (
    'brief_version_created','plan_version_created','decision_recorded','approval_recorded',
    'task_started','task_completed','task_blocked','task_failed','job_interrupted',
    'job_resumed','evidence_recorded','delivery_recorded'
  )),
  actor_user_id uuid references auth.users(id) on delete restrict,
  actor_role text not null check (actor_role in ('client','admin','system')),
  correlation_id uuid not null,
  brief_version integer,
  plan_version integer,
  task_key text,
  summary text not null check (char_length(summary) between 1 and 2000),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (project_id, plan_version)
    references public.project_memory_plan_versions(project_id, version) on delete restrict
);

create index if not exists project_factory_evidence_job_created_idx
  on public.project_factory_evidence(job_id, created_at desc);
create index if not exists project_memory_events_project_created_idx
  on public.project_memory_events(project_id, created_at desc);

alter table public.project_factory_evidence enable row level security;
alter table public.project_memory_events enable row level security;
revoke all on public.project_factory_evidence, public.project_memory_events from public, anon, authenticated;
grant select, insert on public.project_factory_evidence, public.project_memory_events to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'merkora-factory-artifacts',
  'merkora-factory-artifacts',
  false,
  20971520,
  array['application/json','application/gzip']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = greatest(storage.buckets.file_size_limit, excluded.file_size_limit),
    allowed_mime_types = array['application/json','application/gzip']::text[];
