-- Fail closed when a quote promises subscription coverage but the project-order right cannot be consumed.
-- This prevents a discounted quote from being accepted without the matching entitlement.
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
  v_coverage_claimed boolean := false;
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

  v_coverage_claimed := v_quote ? 'subscriptionCoverage'
    and jsonb_typeof(v_quote -> 'subscriptionCoverage') = 'object';

  select * into v_existing
  from public.client_project_order_entitlements
  where request_id = v_request_id;
  if found then
    if v_existing.user_id = new.client_user_id and v_existing.quote_version_id = new.quote_version_id then return new; end if;
    raise exception 'Cette demande de projet a déjà consommé un droit de réalisation.';
  end if;

  select * into v_subscription
  from public.client_subscriptions
  where user_id = new.client_user_id
  for update;
  if not found then
    if v_coverage_claimed then raise exception 'Le droit de réalisation inclus n’est plus disponible. Le devis doit être recalculé.'; end if;
    return new;
  end if;
  if v_subscription.status <> 'active'
     or (v_subscription.plan_id <> 'decouverte' and (v_subscription.expires_at is null or v_subscription.expires_at <= now())) then
    if v_coverage_claimed then raise exception 'L’abonnement ayant couvert ce devis n’est plus actif. Le devis doit être recalculé.'; end if;
    return new;
  end if;

  select r.project_order_quota into v_limit
  from public.pctd_subscription_plan_rules r
  where r.plan_id = v_subscription.plan_id and r.is_active = true;
  if v_limit is null then
    v_limit := case v_subscription.plan_id when 'essentiel' then 2 when 'createur' then 3 when 'organisation' then 5 else 0 end;
  end if;
  if v_limit <= 0 then
    if v_coverage_claimed then raise exception 'Aucun droit de réalisation inclus ne reste disponible. Le devis doit être recalculé.'; end if;
    return new;
  end if;

  select count(*)::integer into v_used
  from public.client_project_order_entitlements e
  where e.subscription_id = v_subscription.id
    and e.period_started_at = v_subscription.period_started_at;
  if v_used >= v_limit then
    if v_coverage_claimed then raise exception 'Le quota de projets commandables est épuisé. Le devis doit être recalculé.'; end if;
    return new;
  end if;

  insert into public.client_project_order_entitlements (
    subscription_id, user_id, request_id, quote_version_id, plan_id, period_started_at, quota_limit
  ) values (
    v_subscription.id, new.client_user_id, v_request_id, new.quote_version_id,
    v_subscription.plan_id, v_subscription.period_started_at, v_limit
  );
  return new;
end;
$$;