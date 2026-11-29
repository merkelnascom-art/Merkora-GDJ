-- MerKora GDJ client subscription checkout and renewal.
-- User-confirmed actions only: selecting an offer never debits the wallet.
-- Purchase/renewal is charged from GDJ wallet only after an explicit server RPC call.
-- Annual renewal bonuses remain disabled until a separate annual bonus rule is approved.

create table if not exists public.client_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete restrict,
  organization_id uuid unique references public.organizations(id) on delete restrict,
  plan_id text not null check (plan_id in ('decouverte', 'essentiel', 'createur', 'organisation')),
  billing_period text not null default 'monthly' check (billing_period in ('monthly', 'yearly')),
  status text not null default 'active' check (status in ('active', 'grace_period', 'pending_admin_review', 'suspended', 'cancelled')),
  price_xof bigint not null default 0 check (price_xof >= 0),
  price_gdj bigint not null default 0 check (price_gdj = price_xof * 4),
  initial_bonus_gdj integer not null default 0 check (initial_bonus_gdj >= 0),
  renewal_base_gdj integer not null default 0 check (renewal_base_gdj >= 0),
  renewal_loyalty_gdj integer not null default 0 check (renewal_loyalty_gdj >= 0),
  active_projects_limit integer,
  users_limit integer,
  prototypes_per_project integer,
  workspaces_limit integer,
  invited_active_limit integer,
  grace_days integer not null default 0 check (grace_days between 0 and 30),
  auto_renew_enabled boolean not null default false,
  started_at timestamptz not null default now(),
  period_started_at timestamptz not null default now(),
  expires_at timestamptz,
  grace_until timestamptz,
  initial_bonus_awarded_at timestamptz,
  last_renewal_bonus_awarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_subscriptions_org_plan_check
    check ((plan_id = 'organisation' and organization_id is not null) or (plan_id <> 'organisation' and organization_id is null))
);

create index if not exists client_subscriptions_status_expiry_idx
  on public.client_subscriptions (status, expires_at);

create table if not exists public.client_subscription_events (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.client_subscriptions(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  organization_id uuid references public.organizations(id) on delete restrict,
  event_type text not null check (event_type in (
    'subscription_purchased', 'subscription_renewed', 'grace_period_started',
    'admin_review_required', 'subscription_suspended', 'subscription_cancelled',
    'initial_bonus_credited', 'renewal_bonus_credited'
  )),
  billing_period text not null check (billing_period in ('monthly', 'yearly')),
  amount_xof bigint not null default 0 check (amount_xof >= 0),
  amount_gdj bigint not null default 0 check (amount_gdj = amount_xof * 4),
  bonus_gdj integer not null default 0 check (bonus_gdj >= 0),
  wallet_ledger_entry_id uuid references public.gdj_wallet_ledger(id) on delete restrict,
  operation_id uuid unique,
  payment_reference text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists client_subscription_events_user_created_idx
  on public.client_subscription_events (user_id, created_at desc);

alter table public.client_subscriptions enable row level security;
alter table public.client_subscription_events enable row level security;
revoke all on public.client_subscriptions, public.client_subscription_events from anon, authenticated;
grant select on public.client_subscriptions, public.client_subscription_events to authenticated;
grant all on public.client_subscriptions, public.client_subscription_events to service_role;

drop policy if exists client_subscriptions_read_own on public.client_subscriptions;
create policy client_subscriptions_read_own on public.client_subscriptions
for select to authenticated using (
  user_id = (select auth.uid())
  or (organization_id is not null and public.is_org_member(organization_id))
  or public.is_merkora_admin()
);

drop policy if exists client_subscription_events_read_own on public.client_subscription_events;
create policy client_subscription_events_read_own on public.client_subscription_events
for select to authenticated using (
  user_id = (select auth.uid())
  or (organization_id is not null and public.is_org_member(organization_id))
  or public.is_merkora_admin()
);

drop trigger if exists client_subscription_events_immutable on public.client_subscription_events;
create trigger client_subscription_events_immutable
before update or delete on public.client_subscription_events
for each row execute function public.organization_reject_audit_mutation();

create unique index if not exists gdj_wallet_credits_subscription_once_idx
  on public.gdj_wallet_credits (wallet_account_id, external_reference)
  where credit_source = 'subscription' and external_reference is not null;

create or replace function public.gdj_wallet_credit_subscription(
  p_wallet_account_id uuid,
  p_amount_gdj bigint,
  p_idempotency_key text,
  p_external_reference text,
  p_reason text,
  p_created_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_credit_id uuid;
  v_existing public.gdj_wallet_credits%rowtype;
  v_amount_half bigint;
begin
  if p_wallet_account_id is null
    or p_amount_gdj not in (5000, 7500, 15000, 22500, 40000, 60000)
    or p_idempotency_key is null
    or length(btrim(p_idempotency_key)) not between 8 and 160
    or p_external_reference is null
    or length(btrim(p_external_reference)) not between 1 and 200
    or p_reason is null
    or length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'Paramètres de bonus d’abonnement invalides.';
  end if;
  v_amount_half := p_amount_gdj * 2;

  insert into public.gdj_wallet_credits (
    wallet_account_id, amount_half_gdj, credit_source, idempotency_key,
    external_reference, reason, created_by
  ) values (
    p_wallet_account_id, v_amount_half, 'subscription', btrim(p_idempotency_key),
    btrim(p_external_reference), btrim(p_reason), p_created_by
  )
  on conflict do nothing
  returning id into v_credit_id;

  if v_credit_id is null then
    select * into v_existing
    from public.gdj_wallet_credits
    where idempotency_key = btrim(p_idempotency_key)
       or (credit_source = 'subscription'
         and wallet_account_id = p_wallet_account_id
         and external_reference = btrim(p_external_reference))
    limit 1;
    if not found
      or v_existing.wallet_account_id <> p_wallet_account_id
      or v_existing.amount_half_gdj <> v_amount_half
      or v_existing.credit_source <> 'subscription'
      or v_existing.external_reference <> btrim(p_external_reference) then
      raise exception 'Le bonus d’abonnement existe déjà avec des paramètres différents.';
    end if;
    return v_existing.id;
  end if;

  insert into public.gdj_wallet_ledger (
    wallet_account_id, operation_id, entry_kind, amount_half_gdj,
    credit_id, credit_source, metadata
  ) values (
    p_wallet_account_id, v_credit_id, 'credit', v_amount_half,
    v_credit_id, 'subscription',
    jsonb_build_object('kind', 'subscription_bonus', 'reason', btrim(p_reason), 'external_reference', btrim(p_external_reference))
  );
  return v_credit_id;
end;
$$;

revoke all on function public.gdj_wallet_credit_subscription(uuid,bigint,text,text,text,uuid)
  from public, anon, authenticated;

create or replace function public.gdj_create_default_subscription_for_wallet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null then
    insert into public.client_subscriptions (
      user_id, plan_id, billing_period, status, price_xof, price_gdj,
      initial_bonus_gdj, renewal_base_gdj, renewal_loyalty_gdj,
      active_projects_limit, users_limit, prototypes_per_project,
      workspaces_limit, invited_active_limit, grace_days,
      auto_renew_enabled, started_at, period_started_at
    ) values (
      new.user_id, 'decouverte', 'monthly', 'active', 0, 0,
      0, 0, 0, 1, 1, 1, 1, 0, 0, false, now(), now()
    )
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.gdj_create_default_subscription_for_wallet() from public, anon, authenticated;
drop trigger if exists gdj_create_default_subscription_on_wallet on public.gdj_wallet_accounts;
create trigger gdj_create_default_subscription_on_wallet
after insert on public.gdj_wallet_accounts
for each row execute function public.gdj_create_default_subscription_for_wallet();

insert into public.client_subscriptions (
  user_id, plan_id, billing_period, status, price_xof, price_gdj,
  initial_bonus_gdj, renewal_base_gdj, renewal_loyalty_gdj,
  active_projects_limit, users_limit, prototypes_per_project,
  workspaces_limit, invited_active_limit, grace_days,
  auto_renew_enabled, started_at, period_started_at
)
select
  wallet.user_id, 'decouverte', 'monthly', 'active', 0, 0,
  0, 0, 0, 1, 1, 1, 1, 0, 0, false, now(), now()
from public.gdj_wallet_accounts wallet
where wallet.user_id is not null
on conflict (user_id) do nothing;

create or replace function public.gdj_purchase_subscription(
  p_plan_id text,
  p_billing_period text,
  p_operation_id uuid,
  p_organization_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_current public.client_subscriptions%rowtype;
  v_wallet public.gdj_wallet_accounts%rowtype;
  v_subscription public.client_subscriptions%rowtype;
  v_existing_event public.client_subscription_events%rowtype;
  v_plan_id text := lower(btrim(coalesce(p_plan_id, '')));
  v_period text := lower(btrim(coalesce(p_billing_period, '')));
  v_price_xof bigint;
  v_price_gdj bigint;
  v_initial_bonus integer;
  v_renewal_base integer;
  v_renewal_loyalty integer;
  v_grace_days integer;
  v_projects integer;
  v_users integer;
  v_prototypes integer;
  v_workspaces integer;
  v_invited integer;
  v_organization_id uuid;
  v_spend jsonb;
  v_ledger_entry_id uuid;
  v_bonus_credit_id uuid;
  v_payment_reference text;
  v_started_at timestamptz := now();
  v_expires_at timestamptz;
  v_interval interval;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  if p_operation_id is null then raise exception 'Une référence unique de paiement est obligatoire.'; end if;
  select * into v_existing_event from public.client_subscription_events where operation_id = p_operation_id;
  if found then
    return jsonb_build_object(
      'status','already_processed','subscription_id',v_existing_event.subscription_id,
      'amount_xof',v_existing_event.amount_xof,'amount_gdj',v_existing_event.amount_gdj,
      'bonus_gdj',v_existing_event.bonus_gdj,'payment_reference',v_existing_event.payment_reference
    );
  end if;
  if v_plan_id not in ('essentiel', 'createur', 'organisation') or v_period not in ('monthly', 'yearly') then
    raise exception 'Offre ou période d’abonnement invalide.';
  end if;

  select * into v_current from public.client_subscriptions
  where user_id = v_user_id for update;
  if found then
    if v_current.organization_id is not null and v_current.status in ('suspended', 'cancelled') then
      raise exception 'Cet espace Organisation a été suspendu ou résilié par décision administrative. Contacte l’administration.';
    end if;
    if v_current.plan_id = 'organisation' and v_current.organization_id is not null and v_plan_id <> 'organisation' then
      raise exception 'Un abonnement Organisation doit être renouvelé ou traité par un administrateur avant tout changement d’offre.';
    end if;
    if v_current.plan_id = 'organisation' and v_current.organization_id is not null
      and v_current.expires_at is not null and v_current.expires_at <= now() then
      raise exception 'Utilise le renouvellement Organisation pour conserver l’espace et recevoir le bonus de fidélité prévu.';
    end if;
    if v_current.status = 'suspended' then
      raise exception 'Cet abonnement a été suspendu par l’administration. Contacte le support avant tout nouvel achat.';
    end if;
    if v_current.plan_id <> 'decouverte'
      and v_current.status not in ('cancelled', 'suspended')
      and (v_current.expires_at is null or v_current.expires_at > now()) then
      raise exception 'Un abonnement payant est déjà actif. Utilise le renouvellement ou contacte l’administration.';
    end if;
  end if;

  case v_plan_id
    when 'essentiel' then
      v_price_xof := case when v_period = 'monthly' then 2500 else 25000 end;
      v_initial_bonus := 5000; v_renewal_base := 5000; v_renewal_loyalty := 2500;
      v_grace_days := 15; v_projects := 3; v_users := 1; v_prototypes := 2; v_workspaces := 1; v_invited := 3;
    when 'createur' then
      v_price_xof := case when v_period = 'monthly' then 7500 else 75000 end;
      v_initial_bonus := 15000; v_renewal_base := 15000; v_renewal_loyalty := 7500;
      v_grace_days := 15; v_projects := 6; v_users := 4; v_prototypes := 5; v_workspaces := 3; v_invited := 5;
    when 'organisation' then
      v_price_xof := case when v_period = 'monthly' then 20000 else 200000 end;
      v_initial_bonus := 40000; v_renewal_base := 40000; v_renewal_loyalty := 20000;
      v_grace_days := 20; v_projects := 10; v_users := null; v_prototypes := 5; v_workspaces := null; v_invited := null;
  end case;
  v_price_gdj := v_price_xof * 4;
  v_interval := case when v_period = 'monthly' then interval '1 month' else interval '1 year' end;
  v_expires_at := v_started_at + v_interval;

  if v_plan_id = 'organisation' and (p_organization_name is null or length(btrim(p_organization_name)) not between 2 and 160) then
    raise exception 'Le nom de l’organisation doit contenir entre 2 et 160 caractères.';
  end if;

  select * into v_wallet from public.gdj_wallet_accounts
  where user_id = v_user_id and status = 'active' for update;
  if not found then raise exception 'Portefeuille GDJ actif introuvable.'; end if;

  v_spend := public.gdj_wallet_spend(
    v_price_gdj, p_operation_id,
    jsonb_build_object('kind','subscription_purchase','plan_id',v_plan_id,'billing_period',v_period,'price_xof',v_price_xof)
  );
  v_ledger_entry_id := nullif(v_spend ->> 'entry_id', '')::uuid;
  if v_ledger_entry_id is null then raise exception 'Le paiement de l’abonnement n’a pas été enregistré.'; end if;

  v_organization_id := v_current.organization_id;
  if v_plan_id = 'organisation' and v_organization_id is null then
    insert into public.organizations (
      owner_user_id, name, status, subscription_plan, included_seat_limit, additional_seats
    ) values (
      v_user_id, btrim(p_organization_name), 'active', 'organisation', 1, 0
    ) returning id into v_organization_id;
  end if;

  insert into public.client_subscriptions (
    user_id, organization_id, plan_id, billing_period, status,
    price_xof, price_gdj, initial_bonus_gdj, renewal_base_gdj, renewal_loyalty_gdj,
    active_projects_limit, users_limit, prototypes_per_project, workspaces_limit,
    invited_active_limit, grace_days, auto_renew_enabled,
    started_at, period_started_at, expires_at, grace_until, initial_bonus_awarded_at
  ) values (
    v_user_id, v_organization_id, v_plan_id, v_period, 'active',
    v_price_xof, v_price_gdj, v_initial_bonus, v_renewal_base, v_renewal_loyalty,
    v_projects, v_users, v_prototypes, v_workspaces, v_invited, v_grace_days, false,
    v_started_at, v_started_at, v_expires_at, null, null
  )
  on conflict (user_id) do update set
    organization_id = excluded.organization_id,
    plan_id = excluded.plan_id,
    billing_period = excluded.billing_period,
    status = excluded.status,
    price_xof = excluded.price_xof,
    price_gdj = excluded.price_gdj,
    initial_bonus_gdj = excluded.initial_bonus_gdj,
    renewal_base_gdj = excluded.renewal_base_gdj,
    renewal_loyalty_gdj = excluded.renewal_loyalty_gdj,
    active_projects_limit = excluded.active_projects_limit,
    users_limit = excluded.users_limit,
    prototypes_per_project = excluded.prototypes_per_project,
    workspaces_limit = excluded.workspaces_limit,
    invited_active_limit = excluded.invited_active_limit,
    grace_days = excluded.grace_days,
    auto_renew_enabled = false,
    started_at = excluded.started_at,
    period_started_at = excluded.period_started_at,
    expires_at = excluded.expires_at,
    grace_until = null,
    initial_bonus_awarded_at = null,
    updated_at = now()
  returning * into v_subscription;

  v_payment_reference := 'SUB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20));
  v_bonus_credit_id := public.gdj_wallet_credit_subscription(
    v_wallet.id, v_initial_bonus,
    'subscription-initial:' || v_subscription.id::text,
    'initial:' || v_subscription.id::text,
    'Bonus initial de l’offre ' || v_plan_id || ' MerKora GDJ.',
    v_user_id
  );
  update public.client_subscriptions
  set initial_bonus_awarded_at = now(), updated_at = now()
  where id = v_subscription.id;

  insert into public.client_subscription_events (
    subscription_id, user_id, organization_id, event_type, billing_period,
    amount_xof, amount_gdj, bonus_gdj, wallet_ledger_entry_id, operation_id,
    payment_reference, metadata
  ) values (
    v_subscription.id, v_user_id, v_organization_id, 'subscription_purchased', v_period,
    v_price_xof, v_price_gdj, v_initial_bonus, v_ledger_entry_id, p_operation_id,
    v_payment_reference, jsonb_build_object('plan_id',v_plan_id,'bonus_credit_id',v_bonus_credit_id)
  );

  if v_organization_id is not null then
    update public.organizations set
      subscription_period = v_period,
      subscription_status = 'active',
      subscription_price_xof = v_price_xof,
      subscription_price_gdj = v_price_gdj,
      subscription_initial_bonus_gdj = v_initial_bonus,
      subscription_renewal_base_gdj = v_renewal_base,
      subscription_renewal_loyalty_gdj = v_renewal_loyalty,
      subscription_grace_days = v_grace_days,
      subscription_auto_renew_enabled = false,
      subscription_started_at = v_started_at,
      subscription_period_started_at = v_started_at,
      subscription_expires_at = v_expires_at,
      subscription_grace_until = null,
      subscription_initial_bonus_awarded_at = now()
    where id = v_organization_id;

    insert into public.organization_subscription_events (
      organization_id, event_type, subscription_period, amount_xof, amount_gdj,
      base_credit_gdj, loyalty_credit_gdj, total_credit_gdj,
      period_started_at, period_ends_at, wallet_ledger_entry_id,
      payment_reference, idempotency_key, metadata, created_by
    ) values (
      v_organization_id, 'subscription_started', v_period, v_price_xof, v_price_gdj,
      v_initial_bonus, 0, v_initial_bonus, v_started_at, v_expires_at,
      v_ledger_entry_id, v_payment_reference, 'purchase:' || p_operation_id::text,
      jsonb_build_object('subscription_id',v_subscription.id,'bonus_credit_id',v_bonus_credit_id), v_user_id
    );
  end if;

  return jsonb_build_object(
    'status','subscribed','subscription_id',v_subscription.id,'plan_id',v_plan_id,
    'billing_period',v_period,'price_xof',v_price_xof,'price_gdj',v_price_gdj,
    'initial_bonus_gdj',v_initial_bonus,'organization_id',v_organization_id,
    'expires_at',v_expires_at,'auto_renew_enabled',false,'payment_reference',v_payment_reference
  );
end;
$$;

revoke all on function public.gdj_purchase_subscription(text,text,uuid,text) from public, anon;
grant execute on function public.gdj_purchase_subscription(text,text,uuid,text) to authenticated;

create or replace function public.gdj_renew_subscription(p_operation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_subscription public.client_subscriptions%rowtype;
  v_existing_event public.client_subscription_events%rowtype;
  v_wallet public.gdj_wallet_accounts%rowtype;
  v_spend jsonb;
  v_ledger_entry_id uuid;
  v_bonus_credit_id uuid;
  v_bonus integer := 0;
  v_start timestamptz;
  v_end timestamptz;
  v_payment_reference text;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  if p_operation_id is null then raise exception 'Une référence unique de renouvellement est obligatoire.'; end if;
  select * into v_existing_event from public.client_subscription_events where operation_id = p_operation_id;
  if found then
    return jsonb_build_object(
      'status','already_processed','subscription_id',v_existing_event.subscription_id,
      'amount_xof',v_existing_event.amount_xof,'amount_gdj',v_existing_event.amount_gdj,
      'bonus_gdj',v_existing_event.bonus_gdj,'payment_reference',v_existing_event.payment_reference
    );
  end if;

  select * into v_subscription from public.client_subscriptions
  where user_id = v_user_id for update;
  if not found or v_subscription.plan_id = 'decouverte' then raise exception 'Aucun abonnement payant à renouveler.'; end if;
  if v_subscription.status in ('cancelled','suspended') then raise exception 'Cet abonnement nécessite une intervention administrative.'; end if;
  if v_subscription.expires_at is null or v_subscription.expires_at > now() then
    raise exception 'Le renouvellement sera disponible à l’échéance de la période actuelle.';
  end if;

  select * into v_wallet from public.gdj_wallet_accounts
  where user_id = v_user_id and status = 'active' for update;
  if not found then raise exception 'Portefeuille GDJ actif introuvable.'; end if;

  v_spend := public.gdj_wallet_spend(
    v_subscription.price_gdj, p_operation_id,
    jsonb_build_object('kind','subscription_renewal','subscription_id',v_subscription.id,'plan_id',v_subscription.plan_id,'billing_period',v_subscription.billing_period)
  );
  v_ledger_entry_id := nullif(v_spend ->> 'entry_id', '')::uuid;
  if v_ledger_entry_id is null then raise exception 'Le paiement du renouvellement n’a pas été enregistré.'; end if;

  if v_subscription.billing_period = 'monthly' then
    v_bonus := v_subscription.renewal_base_gdj + v_subscription.renewal_loyalty_gdj;
  end if;
  v_start := greatest(v_subscription.expires_at, now());
  v_end := v_start + case when v_subscription.billing_period = 'monthly' then interval '1 month' else interval '1 year' end;
  v_payment_reference := 'SUB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20));

  if v_bonus > 0 then
    v_bonus_credit_id := public.gdj_wallet_credit_subscription(
      v_wallet.id, v_bonus,
      'subscription-renewal:' || v_subscription.id::text || ':' || p_operation_id::text,
      'renewal:' || p_operation_id::text,
      'Bonus de renouvellement et de fidélité de l’offre ' || v_subscription.plan_id || ' MerKora GDJ.',
      v_user_id
    );
  end if;

  update public.client_subscriptions set
    status = 'active',
    period_started_at = v_start,
    expires_at = v_end,
    grace_until = null,
    last_renewal_bonus_awarded_at = case when v_bonus > 0 then now() else last_renewal_bonus_awarded_at end,
    updated_at = now()
  where id = v_subscription.id;

  insert into public.client_subscription_events (
    subscription_id, user_id, organization_id, event_type, billing_period,
    amount_xof, amount_gdj, bonus_gdj, wallet_ledger_entry_id, operation_id,
    payment_reference, metadata
  ) values (
    v_subscription.id, v_user_id, v_subscription.organization_id, 'subscription_renewed', v_subscription.billing_period,
    v_subscription.price_xof, v_subscription.price_gdj, v_bonus, v_ledger_entry_id, p_operation_id,
    v_payment_reference, jsonb_build_object('bonus_credit_id',v_bonus_credit_id,'annual_bonus_applied',false)
  );

  if v_subscription.organization_id is not null then
    update public.organizations set
      subscription_status = 'active',
      subscription_period_started_at = v_start,
      subscription_expires_at = v_end,
      subscription_grace_until = null,
      subscription_last_renewal_bonus_awarded_at = case when v_bonus > 0 then now() else subscription_last_renewal_bonus_awarded_at end
    where id = v_subscription.organization_id;

    insert into public.organization_subscription_events (
      organization_id, event_type, subscription_period, amount_xof, amount_gdj,
      base_credit_gdj, loyalty_credit_gdj, total_credit_gdj,
      period_started_at, period_ends_at, wallet_ledger_entry_id,
      payment_reference, idempotency_key, metadata, created_by
    ) values (
      v_subscription.organization_id, 'subscription_renewed', v_subscription.billing_period,
      v_subscription.price_xof, v_subscription.price_gdj,
      case when v_subscription.billing_period = 'monthly' then v_subscription.renewal_base_gdj else 0 end,
      case when v_subscription.billing_period = 'monthly' then v_subscription.renewal_loyalty_gdj else 0 end,
      v_bonus, v_start, v_end, v_ledger_entry_id, v_payment_reference,
      'renewal:' || p_operation_id::text,
      jsonb_build_object('subscription_id',v_subscription.id,'bonus_credit_id',v_bonus_credit_id), v_user_id
    );
  end if;

  return jsonb_build_object(
    'status','renewed','subscription_id',v_subscription.id,'price_xof',v_subscription.price_xof,
    'price_gdj',v_subscription.price_gdj,'bonus_gdj',v_bonus,'expires_at',v_end,
    'auto_renew_enabled',false,'payment_reference',v_payment_reference
  );
end;
$$;

revoke all on function public.gdj_renew_subscription(uuid) from public, anon;
grant execute on function public.gdj_renew_subscription(uuid) to authenticated;

create or replace function public.gdj_refresh_subscription_state()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_subscription public.client_subscriptions%rowtype;
  v_next_status text;
  v_grace_until timestamptz;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  select * into v_subscription from public.client_subscriptions
  where user_id = v_user_id for update;
  if not found then raise exception 'Abonnement introuvable.'; end if;

  if v_subscription.plan_id <> 'decouverte' and v_subscription.expires_at is not null
    and v_subscription.expires_at <= now()
    and v_subscription.status in ('active','grace_period') then
    v_grace_until := v_subscription.expires_at + make_interval(days => v_subscription.grace_days);
    v_next_status := case when now() <= v_grace_until then 'grace_period' else 'pending_admin_review' end;
    if v_subscription.status is distinct from v_next_status then
      update public.client_subscriptions set status = v_next_status, grace_until = v_grace_until, updated_at = now()
      where id = v_subscription.id;
      if v_subscription.organization_id is not null then
        update public.organizations set subscription_status = v_next_status, subscription_grace_until = v_grace_until
        where id = v_subscription.organization_id;
        insert into public.organization_subscription_events (
          organization_id, event_type, subscription_period, amount_xof, amount_gdj,
          base_credit_gdj, loyalty_credit_gdj, total_credit_gdj,
          period_started_at, period_ends_at, idempotency_key, metadata, created_by
        ) values (
          v_subscription.organization_id,
          case when v_next_status = 'grace_period' then 'grace_period_started' else 'admin_review_required' end,
          v_subscription.billing_period, 0, 0, 0, 0, 0,
          v_subscription.period_started_at, v_subscription.expires_at,
          v_next_status || ':' || v_subscription.id::text,
          jsonb_build_object('grace_days',v_subscription.grace_days), v_user_id
        ) on conflict (idempotency_key) do nothing;
      end if;
      insert into public.client_subscription_events (
        subscription_id, user_id, organization_id, event_type, billing_period,
        amount_xof, amount_gdj, bonus_gdj, metadata
      ) values (
        v_subscription.id, v_user_id, v_subscription.organization_id,
        case when v_next_status = 'grace_period' then 'grace_period_started' else 'admin_review_required' end,
        v_subscription.billing_period, 0, 0, 0,
        jsonb_build_object('grace_days',v_subscription.grace_days,'grace_until',v_grace_until)
      );
    end if;
    v_subscription.status := v_next_status;
    v_subscription.grace_until := v_grace_until;
  end if;

  return jsonb_build_object(
    'subscription_id',v_subscription.id,'plan_id',v_subscription.plan_id,
    'status',v_subscription.status,'billing_period',v_subscription.billing_period,
    'price_xof',v_subscription.price_xof,'price_gdj',v_subscription.price_gdj,
    'expires_at',v_subscription.expires_at,'grace_until',v_subscription.grace_until,
    'grace_days',v_subscription.grace_days,'auto_renew_enabled',v_subscription.auto_renew_enabled,
    'organization_id',v_subscription.organization_id
  );
end;
$$;

revoke all on function public.gdj_refresh_subscription_state() from public, anon;
grant execute on function public.gdj_refresh_subscription_state() to authenticated;

comment on table public.client_subscriptions is 'Abonnement actif par compte client ; renouvellement manuel et bonus mensuel après paiement réussi.';
comment on table public.client_subscription_events is 'Journal append-only des achats, renouvellements et périodes de grâce des abonnements.';
