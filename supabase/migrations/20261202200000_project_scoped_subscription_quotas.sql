-- Project-scoped subscription quotas for MerKora GDJ.
-- Successful mockup generations are consumed permanently for the project, including abandoned drafts.
-- Project-order entitlements are consumed only when the client accepts a project quote.
-- This migration is additive: it does not delete or reset existing client data.

create table if not exists public.pctd_subscription_plan_rules (
  plan_id text primary key check (plan_id in ('decouverte','essentiel','createur','organisation')),
  project_order_quota smallint not null check (project_order_quota between 0 and 100),
  mockups_per_project smallint not null check (mockups_per_project between 0 and 100),
  modifications_per_project smallint not null check (modifications_per_project between 0 and 100),
  is_active boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.pctd_subscription_plan_rules
  (plan_id, project_order_quota, mockups_per_project, modifications_per_project, is_active)
values
  ('decouverte', 0, 1, 0, true),
  ('essentiel', 2, 2, 0, true),
  ('createur', 3, 3, 1, true),
  ('organisation', 5, 4, 3, true)
on conflict (plan_id) do update set
  project_order_quota = excluded.project_order_quota,
  mockups_per_project = excluded.mockups_per_project,
  modifications_per_project = excluded.modifications_per_project,
  is_active = excluded.is_active,
  updated_at = now();

alter table public.pctd_subscription_plan_rules enable row level security;
revoke all on public.pctd_subscription_plan_rules from anon;
grant select, insert, update on public.pctd_subscription_plan_rules to authenticated;
grant all on public.pctd_subscription_plan_rules to service_role;
drop policy if exists pctd_subscription_rules_read_active on public.pctd_subscription_plan_rules;
create policy pctd_subscription_rules_read_active
on public.pctd_subscription_plan_rules for select to authenticated
using (is_active = true or public.is_merkora_admin());
drop policy if exists pctd_subscription_rules_admin_manage on public.pctd_subscription_plan_rules;
create policy pctd_subscription_rules_admin_manage
on public.pctd_subscription_plan_rules for all to authenticated
using (public.is_merkora_admin())
with check (public.is_merkora_admin());

comment on table public.pctd_subscription_plan_rules is
'Référentiel administratif des droits de projets, maquettes par projet et modifications incluses par projet. Les générations réussies sont consommées définitivement pour le projet concerné.';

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
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  if p_operation_id is null or nullif(btrim(p_project_id), '') is null or length(p_project_id) > 160 then
    raise exception 'Référence de génération ou projet invalide.';
  end if;
  if p_pin is not null and p_pin !~ '^[0-9]{6}$' then
    raise exception 'Le code portefeuille doit contenir six chiffres.';
  end if;

  select * into v_existing from public.client_mockup_generation_usage
  where operation_id = p_operation_id for update;
  if found then
    if v_existing.user_id <> v_user_id or v_existing.project_id <> p_project_id then
      raise exception 'Cette référence de génération est déjà utilisée.';
    end if;
    if v_existing.status = 'failed' then
      raise exception 'Cette tentative de génération a déjà été annulée. Relance une nouvelle demande.';
    end if;
    return jsonb_build_object(
      'status', v_existing.status, 'included', v_existing.included, 'tier', v_existing.tier,
      'price_xof', v_existing.price_xof, 'amount_gdj', v_existing.amount_gdj,
      'operation_id', v_existing.operation_id, 'replayed', true
    );
  end if;

  perform public.gdj_create_default_subscription_for_wallet();
  select * into v_subscription from public.client_subscriptions
  where user_id = v_user_id for update;
  if not found or v_subscription.status <> 'active'
     or (v_subscription.plan_id <> 'decouverte' and
         (v_subscription.expires_at is null or v_subscription.expires_at <= now())) then
    return jsonb_build_object('status','subscription_required');
  end if;

  v_plan_id := v_subscription.plan_id;
  v_period_started_at := coalesce(v_subscription.period_started_at, date_trunc('month', now()));
  select r.mockups_per_project into v_limit
  from public.pctd_subscription_plan_rules r
  where r.plan_id = v_plan_id and r.is_active = true;
  if v_limit is null then
    v_limit := case v_plan_id when 'decouverte' then 1 when 'essentiel' then 2 when 'createur' then 3 when 'organisation' then 4 else 0 end;
  end if;
  v_tier := case v_plan_id when 'createur' then 'creator' when 'organisation' then 'organization' else 'simple' end;

  select count(*)::integer into v_used
  from public.client_mockup_generation_usage
  where user_id = v_user_id and subscription_id = v_subscription.id
    and period_started_at = v_period_started_at and project_id = p_project_id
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
      'status','reserved','included',true,'tier',v_tier,'limit',v_limit,
      'used',v_used,'remaining',v_limit-v_used-1,'project_id',p_project_id,
      'price_xof',0,'amount_gdj',0,'operation_id',p_operation_id
    );
  end if;

  select unit_price_xof into v_price_xof from public.pctd_tariff_rules
  where rule_key = 'VIS-001' and status = 'active' and billing_mode = 'fixed'
  order by version desc limit 1;
  if v_price_xof is null or v_price_xof <= 0 then
    raise exception 'Le tarif de génération visuelle est indisponible.';
  end if;
  v_amount_gdj := v_price_xof * 4;

  if p_pin is null then
    return jsonb_build_object(
      'status','payment_required','included',false,'tier',v_tier,'limit',v_limit,
      'used',v_used,'project_id',p_project_id,'price_xof',v_price_xof,
      'amount_gdj',v_amount_gdj,'operation_id',p_operation_id
    );
  end if;

  v_reservation_id := gen_random_uuid();
  v_wallet_reservation_operation_id := gen_random_uuid();
  v_wallet_result := public.gdj_wallet_reserve(
    v_amount_gdj, v_reservation_id, v_wallet_reservation_operation_id, p_pin,
    jsonb_build_object('source','mockup_generation','project_id',p_project_id,
      'tariff_rule_key','VIS-001','operation_id',p_operation_id)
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
    'status','reserved','included',false,'tier',v_tier,'limit',v_limit,'used',v_used,
    'project_id',p_project_id,'price_xof',v_price_xof,'amount_gdj',v_amount_gdj,
    'operation_id',p_operation_id
  );
end;
$$;

create or replace function public.gdj_consume_project_order_entitlement_on_accept()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_id uuid;
  v_quote jsonb;
  v_subscription public.client_subscriptions%rowtype;
  v_existing public.client_project_order_entitlements%rowtype;
  v_limit smallint;
  v_used integer;
begin
  if new.decision <> 'accepted' then return new; end if;
  if auth.uid() is null or auth.uid() <> new.client_user_id then
    raise exception 'Seul le titulaire du projet peut confirmer sa commande.' using errcode = '42501';
  end if;
  select q.request_id, coalesce(v.snapshot -> 'quote', v.snapshot)
  into v_request_id, v_quote
  from public.client_quote_versions v
  join public.client_quotes q on q.id = v.quote_id and q.client_user_id = v.client_user_id
  where v.id = new.quote_version_id and v.client_user_id = new.client_user_id and v.published_at is not null;
  if v_request_id is null then raise exception 'La demande d’origine du devis publié est introuvable.'; end if;
  if coalesce(v_quote ->> 'commercialMode', '') not in ('packaged_product', 'custom_modular') then return new; end if;
  select * into v_existing from public.client_project_order_entitlements where request_id = v_request_id;
  if found then
    if v_existing.user_id = new.client_user_id and v_existing.quote_version_id = new.quote_version_id then return new; end if;
    raise exception 'Cette demande de projet a déjà consommé un droit de réalisation.';
  end if;
  select * into v_subscription from public.client_subscriptions where user_id = new.client_user_id for update;
  if not found then return new; end if;
  if v_subscription.status <> 'active'
     or (v_subscription.plan_id <> 'decouverte' and (v_subscription.expires_at is null or v_subscription.expires_at <= now())) then
    return new;
  end if;
  select r.project_order_quota into v_limit from public.pctd_subscription_plan_rules r
  where r.plan_id = v_subscription.plan_id and r.is_active = true;
  if v_limit is null then
    v_limit := case v_subscription.plan_id when 'essentiel' then 2 when 'createur' then 3 when 'organisation' then 5 else 0 end;
  end if;
  if v_limit <= 0 then return new; end if;
  select count(*)::integer into v_used from public.client_project_order_entitlements e
  where e.subscription_id = v_subscription.id and e.period_started_at = v_subscription.period_started_at;
  if v_used >= v_limit then return new; end if;
  insert into public.client_project_order_entitlements (
    subscription_id, user_id, request_id, quote_version_id, plan_id, period_started_at, quota_limit
  ) values (
    v_subscription.id, new.client_user_id, v_request_id, new.quote_version_id,
    v_subscription.plan_id, v_subscription.period_started_at, v_limit
  );
  return new;
end;
$$;

revoke all on function public.gdj_reserve_mockup_generation(uuid,text,text) from public, anon;
grant execute on function public.gdj_reserve_mockup_generation(uuid,text,text) to authenticated, service_role;

insert into public.pctd_tariff_rules
  (rule_key,label,description,capability_id,domain_ids,module_ids,billing_mode,unit_price_xof,unit_label,complexity_multipliers,status)
values
  ('EVOL-SPACE-001','Espace supplémentaire','Ajout d’un espace de travail additionnel au projet existant.','extra-workspace',null,null,'variable',500,'mois','{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb,'active'),
  ('EVOL-ROLE-001','Rôle supplémentaire','Ajout d’un rôle utilisateur et de ses permissions au projet existant.','extra-role',null,null,'fixed',1000,'rôle','{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb,'active'),
  ('EVOL-COMM-001','Intégration WhatsApp (évolution)','Ajout de l’intégration WhatsApp à un projet déjà commandé.','whatsapp-integration',null,null,'fixed',3000,'intégration','{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb,'active'),
  ('EVOL-NOTIF-001','Notifications (évolution)','Ajout de notifications au projet existant.','internal-notifications',null,null,'fixed',1000,'fonctionnalité','{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb,'active'),
  ('EVOL-PAYMENT-001','Intégration paiement mobile (évolution)','Ajout d’un moyen de paiement mobile au projet existant.','mobile-payment-integration',null,null,'fixed',5000,'intégration','{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb,'active'),
  ('EVOL-RULE-001','Règle métier supplémentaire','Création et intégration d’une règle métier supplémentaire.','business-rule',null,null,'fixed',2000,'règle','{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb,'active'),
  ('EVOL-MOCKUP-001','Nouvelle maquette / refonte','Conception d’une nouvelle maquette ou refonte visuelle du projet existant.','mockup-redesign',null,null,'fixed',3000,'maquette','{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb,'active')
on conflict (rule_key) do nothing;
