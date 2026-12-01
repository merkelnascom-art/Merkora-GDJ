-- MerKora GDJ: atomic project-realization order entitlements.
-- Additive only. Applies to the isolated Test MerKora GDJ database.
-- A right is consumed once, at the client's explicit acceptance of a published quote.
-- Drafts, mockup exploration and quote discussions do not consume a realization right.

create table if not exists public.client_project_order_entitlements (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.client_subscriptions(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  request_id uuid not null unique references public.client_requests(id) on delete restrict,
  quote_version_id uuid not null unique references public.client_quote_versions(id) on delete restrict,
  plan_id text not null check (plan_id in ('essentiel', 'createur', 'organisation')),
  period_started_at timestamptz not null,
  quota_limit smallint not null check (quota_limit in (2, 4, 7)),
  consumed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists client_project_order_entitlements_period_idx
  on public.client_project_order_entitlements (subscription_id, period_started_at, consumed_at desc);

alter table public.client_project_order_entitlements enable row level security;
revoke all on public.client_project_order_entitlements from anon, authenticated;
grant select on public.client_project_order_entitlements to authenticated;
grant all on public.client_project_order_entitlements to service_role;

drop policy if exists client_project_order_entitlements_read_own
  on public.client_project_order_entitlements;
create policy client_project_order_entitlements_read_own
on public.client_project_order_entitlements
for select to authenticated
using (user_id = (select auth.uid()) or public.is_merkora_admin());

create or replace function public.gdj_consume_project_order_entitlement_on_accept()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_id uuid;
  v_subscription public.client_subscriptions%rowtype;
  v_existing public.client_project_order_entitlements%rowtype;
  v_limit smallint;
  v_used integer;
begin
  if new.decision <> 'accepted' then
    return new;
  end if;

  if auth.uid() is null or auth.uid() <> new.client_user_id then
    raise exception 'Seul le titulaire du projet peut confirmer sa commande.'
      using errcode = '42501';
  end if;

  select q.request_id
  into v_request_id
  from public.client_quote_versions v
  join public.client_quotes q
    on q.id = v.quote_id
   and q.client_user_id = v.client_user_id
  where v.id = new.quote_version_id
    and v.client_user_id = new.client_user_id
    and v.published_at is not null;

  if v_request_id is null then
    raise exception 'La demande d’origine du devis publié est introuvable.';
  end if;

  select *
  into v_existing
  from public.client_project_order_entitlements
  where request_id = v_request_id;

  if found then
    if v_existing.user_id = new.client_user_id
       and v_existing.quote_version_id = new.quote_version_id then
      return new;
    end if;
    raise exception 'Cette demande de projet a déjà consommé un droit de réalisation.';
  end if;

  -- Serializes concurrent acceptances for the same account. A paid renewal
  -- changes period_started_at; the new period therefore starts with zero usage.
  select *
  into v_subscription
  from public.client_subscriptions
  where user_id = new.client_user_id
  for update;

  if not found then
    raise exception 'Aucun abonnement MerKora actif n’est associé à ce compte.';
  end if;

  if v_subscription.status <> 'active'
     or v_subscription.expires_at is null
     or v_subscription.expires_at <= now() then
    raise exception 'Un abonnement actif et payé est nécessaire pour commander une réalisation.';
  end if;

  v_limit := case v_subscription.plan_id
    when 'essentiel' then 2
    when 'createur' then 4
    when 'organisation' then 7
    else 0
  end;

  if v_limit = 0 then
    raise exception 'L’offre Découverte permet de concevoir une maquette Simple, mais ne comprend aucun droit de réalisation.';
  end if;

  select count(*)::integer
  into v_used
  from public.client_project_order_entitlements e
  where e.subscription_id = v_subscription.id
    and e.period_started_at = v_subscription.period_started_at;

  if v_used >= v_limit then
    raise exception 'Le quota de réalisation de cette période est épuisé (%/%). Renouvelle ou change ton abonnement pour commander un autre projet.', v_used, v_limit;
  end if;

  insert into public.client_project_order_entitlements (
    subscription_id, user_id, request_id, quote_version_id,
    plan_id, period_started_at, quota_limit
  ) values (
    v_subscription.id, new.client_user_id, v_request_id, new.quote_version_id,
    v_subscription.plan_id, v_subscription.period_started_at, v_limit
  );

  return new;
end;
$$;

revoke all on function public.gdj_consume_project_order_entitlement_on_accept()
  from public, anon, authenticated;

drop trigger if exists client_quote_decisions_consume_project_order
  on public.client_quote_decisions;
create trigger client_quote_decisions_consume_project_order
after insert on public.client_quote_decisions
for each row
execute function public.gdj_consume_project_order_entitlement_on_accept();

create or replace function public.gdj_reject_project_order_entitlement_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'L’historique des commandes de réalisation est immuable.';
end;
$$;

revoke all on function public.gdj_reject_project_order_entitlement_mutation()
  from public, anon, authenticated;

drop trigger if exists client_project_order_entitlements_immutable
  on public.client_project_order_entitlements;
create trigger client_project_order_entitlements_immutable
before update or delete on public.client_project_order_entitlements
for each row
execute function public.gdj_reject_project_order_entitlement_mutation();

comment on table public.client_project_order_entitlements is
  'Journal immuable des droits de réalisation consommés à la confirmation client d’un devis : Essentiel 2, Créateur 4, Organisation 7 par période payée. Le renouvellement démarre une nouvelle période via period_started_at.';
