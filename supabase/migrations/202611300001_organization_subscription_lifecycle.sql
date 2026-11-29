-- MerKora GDJ Organization subscription lifecycle.
-- Additive only: no existing organization, member, project or audit data is deleted.
-- The subscription state is separate from the organization's operational status.

alter table public.organizations
  add column if not exists subscription_period text not null default 'monthly',
  add column if not exists subscription_status text not null default 'pending',
  add column if not exists subscription_price_xof bigint not null default 20000,
  add column if not exists subscription_price_gdj bigint not null default 80000,
  add column if not exists subscription_initial_bonus_gdj integer not null default 40000,
  add column if not exists subscription_renewal_base_gdj integer not null default 40000,
  add column if not exists subscription_renewal_loyalty_gdj integer not null default 20000,
  add column if not exists subscription_grace_days integer not null default 20,
  add column if not exists subscription_auto_renew_enabled boolean not null default false,
  add column if not exists subscription_started_at timestamptz,
  add column if not exists subscription_period_started_at timestamptz,
  add column if not exists subscription_expires_at timestamptz,
  add column if not exists subscription_grace_until timestamptz,
  add column if not exists subscription_initial_bonus_awarded_at timestamptz,
  add column if not exists subscription_last_renewal_bonus_awarded_at timestamptz;

alter table public.organizations
  drop constraint if exists organizations_subscription_period_check,
  drop constraint if exists organizations_subscription_status_check,
  drop constraint if exists organizations_subscription_price_gdj_check,
  drop constraint if exists organizations_subscription_bonus_check,
  drop constraint if exists organizations_subscription_grace_days_check;

alter table public.organizations
  add constraint organizations_subscription_period_check
    check (subscription_period in ('monthly', 'yearly')),
  add constraint organizations_subscription_status_check
    check (subscription_status in ('pending', 'active', 'grace_period', 'pending_admin_review', 'suspended', 'cancelled')),
  add constraint organizations_subscription_price_gdj_check
    check (subscription_price_xof > 0 and subscription_price_gdj = subscription_price_xof * 4),
  add constraint organizations_subscription_bonus_check
    check (subscription_initial_bonus_gdj >= 0 and subscription_renewal_base_gdj >= 0 and subscription_renewal_loyalty_gdj >= 0),
  add constraint organizations_subscription_grace_days_check
    check (subscription_grace_days between 0 and 30);

update public.organizations
set
  subscription_price_xof = case when subscription_plan = 'createur' then 7500 else 20000 end,
  subscription_price_gdj = case when subscription_plan = 'createur' then 30000 else 80000 end,
  subscription_initial_bonus_gdj = case when subscription_plan = 'createur' then 15000 else 40000 end,
  subscription_renewal_base_gdj = case when subscription_plan = 'createur' then 15000 else 40000 end,
  subscription_renewal_loyalty_gdj = case when subscription_plan = 'createur' then 7500 else 20000 end,
  subscription_grace_days = case when subscription_plan = 'createur' then 15 else 20 end;

create table if not exists public.organization_subscription_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  event_type text not null check (event_type in (
    'subscription_started', 'subscription_renewed', 'plan_changed',
    'grace_period_started', 'admin_review_required', 'subscription_suspended',
    'subscription_cancelled', 'initial_bonus_credited', 'renewal_bonus_credited'
  )),
  subscription_period text not null check (subscription_period in ('monthly', 'yearly')),
  amount_xof bigint not null default 0 check (amount_xof >= 0),
  amount_gdj bigint not null default 0 check (amount_gdj = amount_xof * 4),
  base_credit_gdj integer not null default 0 check (base_credit_gdj >= 0),
  loyalty_credit_gdj integer not null default 0 check (loyalty_credit_gdj >= 0),
  total_credit_gdj integer not null default 0
    check (total_credit_gdj = base_credit_gdj + loyalty_credit_gdj),
  period_started_at timestamptz,
  period_ends_at timestamptz,
  invoice_id uuid references public.client_invoices(id) on delete restrict,
  wallet_ledger_entry_id uuid references public.gdj_wallet_ledger(id) on delete restrict,
  payment_reference text,
  idempotency_key text not null unique check (length(btrim(idempotency_key)) between 8 and 160),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists organization_subscription_events_org_created_idx
  on public.organization_subscription_events (organization_id, created_at desc);

alter table public.organization_subscription_events enable row level security;
revoke all on public.organization_subscription_events from anon, authenticated;
grant select on public.organization_subscription_events to authenticated;
grant all on public.organization_subscription_events to service_role;

drop policy if exists organization_subscription_events_admin_read on public.organization_subscription_events;
create policy organization_subscription_events_admin_read
on public.organization_subscription_events for select to authenticated
using (public.is_org_admin(organization_id) or public.is_merkora_admin());

drop trigger if exists organization_subscription_events_immutable on public.organization_subscription_events;
create trigger organization_subscription_events_immutable
before update or delete on public.organization_subscription_events
for each row execute function public.organization_reject_audit_mutation();

-- MerKora administrators may inspect organization records and governance state.
-- These policies are read-only and do not grant global organization mutation rights.
drop policy if exists organizations_read_merkora_admin on public.organizations;
create policy organizations_read_merkora_admin on public.organizations
for select to authenticated using (public.is_merkora_admin());

drop policy if exists organization_memberships_read_merkora_admin on public.organization_memberships;
create policy organization_memberships_read_merkora_admin on public.organization_memberships
for select to authenticated using (public.is_merkora_admin());

drop policy if exists organization_departments_read_merkora_admin on public.organization_departments;
create policy organization_departments_read_merkora_admin on public.organization_departments
for select to authenticated using (public.is_merkora_admin());

drop policy if exists organization_workspaces_read_merkora_admin on public.organization_workspaces;
create policy organization_workspaces_read_merkora_admin on public.organization_workspaces
for select to authenticated using (public.is_merkora_admin());

drop policy if exists organization_project_links_read_merkora_admin on public.organization_project_links;
create policy organization_project_links_read_merkora_admin on public.organization_project_links
for select to authenticated using (public.is_merkora_admin());

drop policy if exists organization_audit_merkora_admin_read on public.organization_audit_events;
create policy organization_audit_merkora_admin_read on public.organization_audit_events
for select to authenticated using (public.is_merkora_admin());

comment on column public.organizations.subscription_price_xof is 'Prix commercial de la période active, FCFA.';
comment on column public.organizations.subscription_price_gdj is 'Équivalent du prix de la période active au taux officiel de 4 GDJ par FCFA.';
comment on column public.organizations.subscription_auto_renew_enabled is 'Désactivé par défaut ; aucun renouvellement automatique sans consentement explicite.';
comment on table public.organization_subscription_events is 'Historique append-only des paiements, périodes et crédits GDJ de l’abonnement Organisation.';
