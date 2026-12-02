-- MerKora GDJ: protect AI mockup generation with per-plan quotas and optional paid overage.
-- Additive only. Usage is reserved before calling the AI provider and settled only on success.

insert into public.pctd_tariff_rules (
  rule_key, label, description, capability_id, domain_ids, module_ids,
  billing_mode, unit_price_xof, unit_label, complexity_multipliers, status, version
) values (
  'VIS-001',
  'Génération de maquette visuelle supplémentaire',
  'Génération IA d’un visuel de maquette au-delà du quota inclus dans l’abonnement. Prix public en FCFA, débit GDJ au taux officiel 1 FCFA = 4 GDJ.',
  'VIS-001',
  array['visual-studio']::text[],
  array['screen-07']::text[],
  'fixed',
  500,
  'maquette',
  '{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb,
  'active',
  1
)
on conflict (rule_key) do update set
  label = excluded.label,
  description = excluded.description,
  capability_id = excluded.capability_id,
  domain_ids = excluded.domain_ids,
  module_ids = excluded.module_ids,
  billing_mode = excluded.billing_mode,
  unit_price_xof = excluded.unit_price_xof,
  unit_label = excluded.unit_label,
  complexity_multipliers = excluded.complexity_multipliers,
  status = excluded.status,
  version = excluded.version;

create table if not exists public.client_mockup_generation_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  subscription_id uuid references public.client_subscriptions(id) on delete restrict,
  plan_id text not null check (plan_id in ('decouverte','essentiel','createur','organisation')),
  period_started_at timestamptz not null,
  project_id text not null,
  operation_id uuid not null unique,
  tier text not null check (tier in ('simple','creator','organization')),
  included boolean not null,
  price_xof bigint not null default 0 check (price_xof >= 0),
  amount_gdj bigint not null default 0 check (amount_gdj >= 0),
  reservation_id uuid,
  wallet_reservation_operation_id uuid,
  wallet_settlement_operation_id uuid,
  wallet_release_operation_id uuid,
  status text not null default 'reserved' check (status in ('reserved','completed','failed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists client_mockup_generation_usage_period_idx
  on public.client_mockup_generation_usage (user_id, subscription_id, period_started_at, created_at desc);

alter table public.client_mockup_generation_usage enable row level security;
revoke all on public.client_mockup_generation_usage from anon, authenticated;
grant select on public.client_mockup_generation_usage to authenticated;
grant all on public.client_mockup_generation_usage to service_role;

drop policy if exists client_mockup_generation_usage_read_own
  on public.client_mockup_generation_usage;
create policy client_mockup_generation_usage_read_own
on public.client_mockup_generation_usage
for select to authenticated
using (user_id = (select auth.uid()) or public.is_merkora_admin());

create or replace function public.gdj_reserve_mockup_generation(
  p_operation_id uuid,
  p_project_id text,
  p_pin text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_subscription public.client_subscriptions%rowtype;
  v_existing public.client_mockup_generation_usage%rowtype;
  v_plan_id text;
  v_period_started_at timestamptz;
  v_limit integer;
  v_used integer;
  v_tier text;
  v_price_xof bigint;
  v_amount_gdj bigint;
  v_reservation_id uuid;
  v_wallet_reservation_operation_id uuid;
  v_wallet_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_operation_id is null or nullif(btrim(p_project_id), '') is null or length(p_project_id) > 160 then
    raise exception 'Référence de génération ou projet invalide.';
  end if;
  if p_pin is not null and p_pin !~ '^[0-9]{6}$' then
    raise exception 'Le code portefeuille doit contenir six chiffres.';
  end if;

  select * into v_existing
  from public.client_mockup_generation_usage
  where operation_id = p_operation_id
  for update;
  if found then
    if v_existing.user_id <> v_user_id or v_existing.project_id <> p_project_id then
      raise exception 'Cette référence de génération est déjà utilisée.';
    end if;
    if v_existing.status = 'failed' then
      raise exception 'Cette tentative de génération a déjà été annulée. Relance une nouvelle demande.';
    end if;
    return jsonb_build_object(
      'status', v_existing.status,
      'included', v_existing.included,
      'tier', v_existing.tier,
      'price_xof', v_existing.price_xof,
      'amount_gdj', v_existing.amount_gdj,
      'operation_id', v_existing.operation_id,
      'replayed', true
    );
  end if;

  perform public.gdj_create_default_subscription_for_wallet();

  select * into v_subscription
  from public.client_subscriptions
  where user_id = v_user_id
  for update;

  if not found or v_subscription.status <> 'active'
     or (v_subscription.plan_id <> 'decouverte' and
         (v_subscription.expires_at is null or v_subscription.expires_at <= now())) then
    return jsonb_build_object('status','subscription_required');
  end if;

  v_plan_id := v_subscription.plan_id;
  v_period_started_at := coalesce(v_subscription.period_started_at, date_trunc('month', now()));
  v_limit := case v_plan_id
    when 'decouverte' then 1
    when 'essentiel' then 3
    when 'createur' then 10
    when 'organisation' then 30
    else 0
  end;
  v_tier := case v_plan_id
    when 'createur' then 'creator'
    when 'organisation' then 'organization'
    else 'simple'
  end;

  select count(*)::integer into v_used
  from public.client_mockup_generation_usage
  where user_id = v_user_id
    and subscription_id = v_subscription.id
    and period_started_at = v_period_started_at
    and status in ('reserved','completed');

  if v_used < v_limit then
    insert into public.client_mockup_generation_usage (
      user_id, subscription_id, plan_id, period_started_at, project_id,
      operation_id, tier, included, price_xof, amount_gdj, status
    ) values (
      v_user_id, v_subscription.id, v_plan_id, v_period_started_at, p_project_id,
      p_operation_id, v_tier, true, 0, 0, 'reserved'
    );
    return jsonb_build_object(
      'status','reserved','included',true,'tier',v_tier,
      'limit',v_limit,'used',v_used,'remaining',v_limit-v_used-1,
      'price_xof',0,'amount_gdj',0,'operation_id',p_operation_id
    );
  end if;

  select unit_price_xof into v_price_xof
  from public.pctd_tariff_rules
  where rule_key = 'VIS-001' and status = 'active'
    and billing_mode = 'fixed'
  order by version desc
  limit 1;
  if v_price_xof is null or v_price_xof <= 0 then
    raise exception 'Le tarif de génération visuelle est indisponible.';
  end if;
  v_amount_gdj := v_price_xof * 4;

  if p_pin is null then
    return jsonb_build_object(
      'status','payment_required','included',false,'tier',v_tier,
      'limit',v_limit,'used',v_used,'price_xof',v_price_xof,
      'amount_gdj',v_amount_gdj,'operation_id',p_operation_id
    );
  end if;

  v_reservation_id := gen_random_uuid();
  v_wallet_reservation_operation_id := gen_random_uuid();
  v_wallet_result := public.gdj_wallet_reserve(
    v_amount_gdj,
    v_reservation_id,
    v_wallet_reservation_operation_id,
    p_pin,
    jsonb_build_object('source','mockup_generation','project_id',p_project_id,'tariff_rule_key','VIS-001','operation_id',p_operation_id)
  );
  if coalesce(v_wallet_result ->> 'status','') = 'pin_invalid' then
    return jsonb_build_object('status','pin_invalid');
  end if;

  insert into public.client_mockup_generation_usage (
    user_id, subscription_id, plan_id, period_started_at, project_id,
    operation_id, tier, included, price_xof, amount_gdj,
    reservation_id, wallet_reservation_operation_id,
    wallet_settlement_operation_id, wallet_release_operation_id, status
  ) values (
    v_user_id, v_subscription.id, v_plan_id, v_period_started_at, p_project_id,
    p_operation_id, v_tier, false, v_price_xof, v_amount_gdj,
    v_reservation_id, v_wallet_reservation_operation_id,
    gen_random_uuid(), gen_random_uuid(), 'reserved'
  );

  return jsonb_build_object(
    'status','reserved','included',false,'tier',v_tier,
    'limit',v_limit,'used',v_used,'price_xof',v_price_xof,
    'amount_gdj',v_amount_gdj,'operation_id',p_operation_id
  );
end;
$$;

create or replace function public.gdj_complete_mockup_generation(p_operation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_usage public.client_mockup_generation_usage%rowtype;
  v_settlement jsonb;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  select * into v_usage from public.client_mockup_generation_usage
  where operation_id = p_operation_id and user_id = v_user_id for update;
  if not found then raise exception 'Réservation de génération introuvable.'; end if;
  if v_usage.status = 'completed' then
    return jsonb_build_object('status','completed','replayed',true);
  end if;
  if v_usage.status <> 'reserved' then raise exception 'Cette génération n’est plus réservable.'; end if;

  if not v_usage.included then
    v_settlement := public.gdj_wallet_settle_reservation(
      v_usage.reservation_id,
      v_usage.amount_gdj,
      v_usage.wallet_settlement_operation_id,
      jsonb_build_object('source','mockup_generation','project_id',v_usage.project_id,'operation_id',p_operation_id,'tariff_rule_key','VIS-001')
    );
  end if;

  update public.client_mockup_generation_usage
  set status = 'completed', completed_at = now()
  where id = v_usage.id;
  return jsonb_build_object('status','completed','included',v_usage.included,
    'price_xof',v_usage.price_xof,'amount_gdj',v_usage.amount_gdj,'replayed',false);
end;
$$;

create or replace function public.gdj_cancel_mockup_generation(p_operation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_usage public.client_mockup_generation_usage%rowtype;
  v_release jsonb;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  select * into v_usage from public.client_mockup_generation_usage
  where operation_id = p_operation_id and user_id = v_user_id for update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  if v_usage.status = 'failed' then return jsonb_build_object('status','failed','replayed',true); end if;
  if v_usage.status = 'completed' then
    raise exception 'Une génération terminée ne peut pas être annulée.';
  end if;

  if not v_usage.included then
    v_release := public.gdj_wallet_release_reservation(
      v_usage.reservation_id,
      v_usage.amount_gdj,
      v_usage.wallet_release_operation_id,
      jsonb_build_object('source','mockup_generation_cancel','project_id',v_usage.project_id,'operation_id',p_operation_id)
    );
  end if;
  update public.client_mockup_generation_usage set status = 'failed' where id = v_usage.id;
  return jsonb_build_object('status','failed','wallet_released',not v_usage.included);
end;
$$;

revoke all on function public.gdj_reserve_mockup_generation(uuid,text,text) from public, anon;
revoke all on function public.gdj_complete_mockup_generation(uuid) from public, anon;
revoke all on function public.gdj_cancel_mockup_generation(uuid) from public, anon;
grant execute on function public.gdj_reserve_mockup_generation(uuid,text,text) to authenticated, service_role;
grant execute on function public.gdj_complete_mockup_generation(uuid) to authenticated, service_role;
grant execute on function public.gdj_cancel_mockup_generation(uuid) to authenticated, service_role;

comment on table public.client_mockup_generation_usage is
  'Compteur et journal des générations de maquettes par abonnement : Découverte 1, Essentiel 3, Créateur 10, Organisation 30 par période payée. Les générations hors quota réservent 500 FCFA (2 000 GDJ) depuis le portefeuille et sont débitées uniquement après succès du fournisseur IA.';
