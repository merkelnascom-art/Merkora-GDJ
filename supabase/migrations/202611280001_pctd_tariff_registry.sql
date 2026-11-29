-- PCTD tariff registry: additive schema only.
-- Apply only after review in an isolated Supabase project/branch.
-- No existing financial tables or customer data are modified.

create table if not exists public.pctd_tariff_rules (
  id uuid primary key default gen_random_uuid(),
  rule_key text not null unique check (length(btrim(rule_key)) > 0),
  label text not null check (length(btrim(label)) > 0),
  description text,
  capability_id text not null check (length(btrim(capability_id)) > 0),
  domain_ids text[],
  module_ids text[],
  billing_mode text not null check (billing_mode in ('fixed', 'variable', 'included', 'manual_review')),
  unit_price_xof bigint not null default 0 check (unit_price_xof >= 0),
  unit_label text not null check (length(btrim(unit_label)) > 0),
  complexity_multipliers jsonb not null default '{}'::jsonb
    check (jsonb_typeof(complexity_multipliers) = 'object'),
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  valid_from date,
  valid_until date,
  version integer not null default 1 check (version > 0),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pctd_tariff_validity_order check (valid_from is null or valid_until is null or valid_from <= valid_until),
  constraint pctd_tariff_included_is_free check (billing_mode <> 'included' or unit_price_xof = 0)
);

create index if not exists pctd_tariff_rules_active_capability_idx
  on public.pctd_tariff_rules (capability_id, status, valid_from, valid_until);
create index if not exists pctd_tariff_rules_domains_gin_idx
  on public.pctd_tariff_rules using gin (domain_ids);
create index if not exists pctd_tariff_rules_modules_gin_idx
  on public.pctd_tariff_rules using gin (module_ids);

create table if not exists public.pctd_tariff_history (
  id uuid primary key default gen_random_uuid(),
  tariff_rule_id uuid not null references public.pctd_tariff_rules(id) on delete restrict,
  rule_version integer not null check (rule_version > 0),
  before_snapshot jsonb,
  after_snapshot jsonb not null check (jsonb_typeof(after_snapshot) = 'object'),
  change_reason text not null default 'Modification administrative',
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tariff_rule_id, rule_version)
);

create index if not exists pctd_tariff_history_rule_created_idx
  on public.pctd_tariff_history (tariff_rule_id, created_at desc);

create table if not exists public.pctd_quote_evaluations (
  id uuid primary key default gen_random_uuid(),
  journey text not null check (journey in ('catalogue', 'idp', 'drt')),
  source_type text not null check (length(btrim(source_type)) > 0),
  source_id text not null check (length(btrim(source_id)) > 0),
  client_user_id uuid not null references auth.users(id) on delete restrict,
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  tariff_snapshot jsonb not null check (jsonb_typeof(tariff_snapshot) = 'object'),
  calculation_snapshot jsonb not null check (jsonb_typeof(calculation_snapshot) = 'object'),
  tariff_set_version text not null check (length(btrim(tariff_set_version)) > 0),
  currency text not null default 'XOF' check (currency = 'XOF'),
  total_amount_xof bigint not null check (total_amount_xof >= 0),
  status text not null check (status in ('ready', 'provisional', 'superseded')),
  quote_version_id uuid references public.client_quote_versions(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists pctd_quote_evaluations_source_idx
  on public.pctd_quote_evaluations (journey, source_type, source_id, created_at desc);
create index if not exists pctd_quote_evaluations_client_idx
  on public.pctd_quote_evaluations (client_user_id, created_at desc);

-- Version every tariff edit and append an immutable audit snapshot.
create or replace function public.pctd_prepare_tariff_rule_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if nullif(btrim(current_setting('app.pctd_change_reason', true)), '') is null then
      raise exception 'Un motif est obligatoire pour modifier un tarif PCTD.';
    end if;
    if new.id <> old.id or new.rule_key <> old.rule_key or new.created_at <> old.created_at then
      raise exception 'L’identifiant, la clé et la date de création d’un tarif sont immuables.';
    end if;
    new.version := old.version + 1;
  else
    new.version := 1;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

create or replace function public.pctd_audit_tariff_rule_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
begin
  v_reason := nullif(current_setting('app.pctd_change_reason', true), '');
  insert into public.pctd_tariff_history (
    tariff_rule_id, rule_version, before_snapshot, after_snapshot, change_reason, changed_by
  ) values (
    new.id,
    new.version,
    case when tg_op = 'UPDATE' then to_jsonb(old) else null end,
    to_jsonb(new),
    coalesce(v_reason, case when tg_op = 'INSERT' then 'Création du tarif' else 'Modification administrative' end),
    coalesce(auth.uid(), new.updated_by, new.created_by)
  );
  return new;
end;
$$;

create or replace function public.pctd_reject_tariff_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'La suppression des tarifs est interdite. Archivez le tarif à la place.';
end;
$$;

create or replace function public.pctd_reject_immutable_row_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Les évaluations et historiques PCTD sont immuables.';
end;
$$;


-- Audited update boundary. SECURITY INVOKER keeps table grants and RLS in force.
create or replace function public.pctd_update_tariff_rule(
  p_rule_id uuid,
  p_change_reason text,
  p_label text,
  p_description text,
  p_capability_id text,
  p_domain_ids text[],
  p_module_ids text[],
  p_billing_mode text,
  p_unit_price_xof bigint,
  p_unit_label text,
  p_complexity_multipliers jsonb,
  p_status text,
  p_valid_from date,
  p_valid_until date
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not public.is_merkora_admin() then
    raise exception 'Accès administrateur requis.' using errcode = '42501';
  end if;
  if nullif(btrim(p_change_reason), '') is null then
    raise exception 'Le motif de modification est obligatoire.';
  end if;
  perform set_config('app.pctd_change_reason', left(btrim(p_change_reason), 500), true);
  update public.pctd_tariff_rules
  set label = p_label,
      description = p_description,
      capability_id = p_capability_id,
      domain_ids = p_domain_ids,
      module_ids = p_module_ids,
      billing_mode = p_billing_mode,
      unit_price_xof = p_unit_price_xof,
      unit_label = p_unit_label,
      complexity_multipliers = p_complexity_multipliers,
      status = p_status,
      valid_from = p_valid_from,
      valid_until = p_valid_until,
      updated_by = auth.uid()
  where id = p_rule_id
  returning id into v_id;
  if v_id is null then
    raise exception 'Tarif introuvable.';
  end if;
  return v_id;
end;
$$;

create or replace function public.pctd_archive_tariff_rule(
  p_rule_id uuid,
  p_change_reason text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not public.is_merkora_admin() then
    raise exception 'Accès administrateur requis.' using errcode = '42501';
  end if;
  if nullif(btrim(p_change_reason), '') is null then
    raise exception 'Le motif d’archivage est obligatoire.';
  end if;
  perform set_config('app.pctd_change_reason', left(btrim(p_change_reason), 500), true);
  update public.pctd_tariff_rules
  set status = 'archived',
      updated_by = auth.uid()
  where id = p_rule_id and status <> 'archived'
  returning id into v_id;
  if v_id is null then
    raise exception 'Tarif introuvable ou déjà archivé.';
  end if;
  return v_id;
end;
$$;

drop trigger if exists pctd_tariff_rules_prepare_update on public.pctd_tariff_rules;
create trigger pctd_tariff_rules_prepare_update
before insert or update on public.pctd_tariff_rules
for each row execute function public.pctd_prepare_tariff_rule_update();

drop trigger if exists pctd_tariff_rules_audit on public.pctd_tariff_rules;
create trigger pctd_tariff_rules_audit
after insert or update on public.pctd_tariff_rules
for each row execute function public.pctd_audit_tariff_rule_change();

drop trigger if exists pctd_tariff_rules_no_delete on public.pctd_tariff_rules;
create trigger pctd_tariff_rules_no_delete
before delete on public.pctd_tariff_rules
for each row execute function public.pctd_reject_tariff_delete();

drop trigger if exists pctd_tariff_history_immutable on public.pctd_tariff_history;
create trigger pctd_tariff_history_immutable
before update or delete on public.pctd_tariff_history
for each row execute function public.pctd_reject_immutable_row_change();

drop trigger if exists pctd_quote_evaluations_immutable on public.pctd_quote_evaluations;
create trigger pctd_quote_evaluations_immutable
before update or delete on public.pctd_quote_evaluations
for each row execute function public.pctd_reject_immutable_row_change();

alter table public.pctd_tariff_rules enable row level security;
alter table public.pctd_tariff_history enable row level security;
alter table public.pctd_quote_evaluations enable row level security;

drop policy if exists pctd_tariff_rules_admin_select on public.pctd_tariff_rules;
create policy pctd_tariff_rules_admin_select on public.pctd_tariff_rules
for select to authenticated using (public.is_merkora_admin());

drop policy if exists pctd_tariff_rules_admin_insert on public.pctd_tariff_rules;
create policy pctd_tariff_rules_admin_insert on public.pctd_tariff_rules
for insert to authenticated with check (public.is_merkora_admin());

drop policy if exists pctd_tariff_rules_admin_update on public.pctd_tariff_rules;
create policy pctd_tariff_rules_admin_update on public.pctd_tariff_rules
for update to authenticated using (public.is_merkora_admin()) with check (public.is_merkora_admin());

drop policy if exists pctd_tariff_history_admin_select on public.pctd_tariff_history;
create policy pctd_tariff_history_admin_select on public.pctd_tariff_history
for select to authenticated using (public.is_merkora_admin());

drop policy if exists pctd_quote_evaluations_admin_select on public.pctd_quote_evaluations;
create policy pctd_quote_evaluations_admin_select on public.pctd_quote_evaluations
for select to authenticated using (public.is_merkora_admin());

drop policy if exists pctd_quote_evaluations_admin_insert on public.pctd_quote_evaluations;
create policy pctd_quote_evaluations_admin_insert on public.pctd_quote_evaluations
for insert to authenticated with check (public.is_merkora_admin());

-- Trigger-only audit function and public RPCs are not callable by anonymous/public roles.
revoke all on function public.pctd_audit_tariff_rule_change() from public, anon, authenticated;
revoke all on function public.pctd_update_tariff_rule(uuid, text, text, text, text, text[], text[], text, bigint, text, jsonb, text, date, date) from public, anon;
revoke all on function public.pctd_archive_tariff_rule(uuid, text) from public, anon;

-- Explicit API grants: RLS remains the row-level security boundary.
grant execute on function public.pctd_update_tariff_rule(uuid, text, text, text, text, text[], text[], text, bigint, text, jsonb, text, date, date) to authenticated;
grant execute on function public.pctd_archive_tariff_rule(uuid, text) to authenticated;
grant select, insert, update on public.pctd_tariff_rules to authenticated;
grant select on public.pctd_tariff_history to authenticated;
grant select, insert on public.pctd_quote_evaluations to authenticated;
grant all on public.pctd_tariff_rules, public.pctd_tariff_history, public.pctd_quote_evaluations to service_role;
grant execute on function public.is_merkora_admin() to authenticated;

comment on table public.pctd_tariff_rules is 'Référentiel tarifaire PCTD administré; prix XOF configurés explicitement.';
comment on table public.pctd_tariff_history is 'Historique append-only des versions du référentiel tarifaire PCTD.';
comment on table public.pctd_quote_evaluations is 'Évaluations PCTD immuables reliées aux parcours Catalogue, IDP et DRT.';
