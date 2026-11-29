-- Explicit administrator decision for subscriptions after the grace period.
-- No automatic suspension is performed by this migration.

alter table public.client_subscription_events
  drop constraint if exists client_subscription_events_event_type_check;
alter table public.client_subscription_events
  add constraint client_subscription_events_event_type_check
  check (event_type in (
    'subscription_purchased', 'subscription_renewed', 'grace_period_started',
    'admin_review_required', 'subscription_suspended', 'subscription_cancelled',
    'initial_bonus_credited', 'renewal_bonus_credited', 'admin_reactivated'
  ));

create or replace function public.gdj_admin_set_subscription_status(
  p_subscription_id uuid,
  p_status text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subscription public.client_subscriptions%rowtype;
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_merkora_admin() then
    raise exception 'Action réservée à l’administration MerKora.' using errcode = '42501';
  end if;
  if p_subscription_id is null or v_status not in ('active','grace_period','pending_admin_review','suspended','cancelled')
    or length(v_reason) not between 8 and 500 then
    raise exception 'Statut ou motif administratif invalide.';
  end if;

  select * into v_subscription from public.client_subscriptions
  where id = p_subscription_id for update;
  if not found then raise exception 'Abonnement introuvable.'; end if;
  if v_status = 'active' and (v_subscription.expires_at is null or v_subscription.expires_at <= now()) then
    raise exception 'Un abonnement expiré doit être renouvelé par paiement avant sa réactivation.';
  end if;

  update public.client_subscriptions
  set status = v_status,
      grace_until = case when v_status = 'active' then null else grace_until end,
      updated_at = now()
  where id = p_subscription_id;

  if v_subscription.organization_id is not null then
    update public.organizations
    set subscription_status = v_status,
        subscription_grace_until = case when v_status = 'active' then null else subscription_grace_until end
    where id = v_subscription.organization_id;
  end if;

  insert into public.client_subscription_events (
    subscription_id, user_id, organization_id, event_type, billing_period,
    amount_xof, amount_gdj, bonus_gdj, metadata
  ) values (
    v_subscription.id, v_subscription.user_id, v_subscription.organization_id,
    case when v_status = 'active' then 'admin_reactivated'
      when v_status = 'grace_period' then 'grace_period_started'
      when v_status = 'pending_admin_review' then 'admin_review_required'
      when v_status = 'suspended' then 'subscription_suspended'
      else 'subscription_cancelled' end,
    v_subscription.billing_period, 0, 0, 0,
    jsonb_build_object('reason',v_reason,'changed_by',auth.uid(),'previous_status',v_subscription.status,'new_status',v_status)
  );

  return jsonb_build_object('status',v_status,'subscription_id',v_subscription.id,'organization_id',v_subscription.organization_id);
end;
$$;

revoke all on function public.gdj_admin_set_subscription_status(uuid,text,text) from public, anon;
grant execute on function public.gdj_admin_set_subscription_status(uuid,text,text) to authenticated;

comment on function public.gdj_admin_set_subscription_status(uuid,text,text) is
  'Admin-only explicit suspension, cancellation or reactivation. Reactivation requires a paid current period.';
