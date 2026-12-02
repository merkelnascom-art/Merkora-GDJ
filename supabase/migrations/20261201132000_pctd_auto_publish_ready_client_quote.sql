-- Only the trusted server route may create client request payloads containing quote snapshots.
-- The client still authenticates and invokes the publication RPC as its own user.
drop policy if exists client_requests_insert_own on public.client_requests;
revoke insert on table public.client_requests from anon, authenticated;
grant insert on table public.client_requests to service_role;

-- Publish a complete quote automatically from the immutable server-generated request snapshot.
-- The caller can only publish a ready quote attached to their own request.
create or replace function public.pctd_publish_auto_quote_from_request(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_request public.client_requests%rowtype;
  v_quote jsonb;
  v_group_id uuid;
  v_version_id uuid;
  v_evaluation_id uuid;
  v_published_version_id uuid;
  v_published_evaluation_id uuid;
  v_valid_until date;
  v_total_xof bigint;
  v_total_gdj bigint;
  v_service_xof bigint;
  v_external_xof bigint;
  v_service_gdj bigint;
  v_line_service_xof bigint;
  v_line_external_xof bigint;
  v_tariff_version text;
  v_scope jsonb;
  v_tariff_snapshot jsonb;
begin
  if v_user_id is null then
    raise exception 'Connexion requise.' using errcode = '42501';
  end if;

  select * into v_request
  from public.client_requests
  where id = p_request_id and user_id = v_user_id
  for update;
  if not found then
    raise exception 'Demande client introuvable ou inaccessible.' using errcode = '42501';
  end if;

  v_quote := v_request.payload -> 'pctdQuotePreview';
  v_scope := coalesce(v_request.payload -> 'pctdScopeItems', '[]'::jsonb);
  if jsonb_typeof(v_quote) <> 'object' then
    return jsonb_build_object('status', 'needs_pricing_review', 'reason', 'Aucun calcul automatique n’est disponible.');
  end if;
  if coalesce(v_quote ->> 'status', '') <> 'ready'
     or coalesce((v_quote ->> 'customerCanAccept')::boolean, false) is not true then
    return jsonb_build_object('status', 'needs_pricing_review', 'reason', 'Le périmètre contient des éléments à vérifier avant publication.');
  end if;
  if jsonb_typeof(v_scope) <> 'array' or jsonb_array_length(v_scope) = 0
     or jsonb_typeof(v_quote -> 'lines') <> 'array' then
    return jsonb_build_object('status', 'needs_pricing_review', 'reason', 'Le périmètre commercial est incomplet.');
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_quote -> 'lines') as line(value)
    where coalesce(line.value ->> 'status', '') not in ('priced', 'included')
  ) then
    return jsonb_build_object('status', 'needs_pricing_review', 'reason', 'Au moins une ligne n’est pas tarifée.');
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_quote -> 'lines') as line(value)
    where coalesce(line.value ->> 'amountXof', '') !~ '^[0-9]+$'
       or coalesce(line.value ->> 'commercialRole', '') = ''
  ) then
    raise exception 'Une ligne du devis contient un montant ou un rôle commercial invalide.';
  end if;

  v_total_xof := nullif(v_quote ->> 'customerTotalXof', '')::bigint;
  v_total_gdj := nullif(v_quote ->> 'customerTotalGdj', '')::bigint;
  v_service_xof := nullif(v_quote ->> 'totalXof', '')::bigint;
  v_external_xof := nullif(v_quote ->> 'externalCostsXof', '')::bigint;
  v_service_gdj := nullif(v_quote ->> 'totalGdj', '')::bigint;
  v_tariff_version := nullif(v_quote ->> 'tariffVersion', '');
  v_valid_until := (nullif(v_quote ->> 'expiresAt', '')::timestamptz at time zone 'UTC')::date;

  if v_total_xof is null or v_total_gdj is null
     or v_service_xof is null or v_external_xof is null or v_service_gdj is null
     or v_tariff_version is null or v_valid_until is null
     or v_total_xof <> v_service_xof + v_external_xof
     or v_service_gdj <> v_service_xof * 4
     or v_total_gdj <> v_total_xof * 4
     or v_valid_until < current_date
     or v_total_xof <= 0 or v_service_xof <= 0 then
    raise exception 'Le snapshot tarifaire automatique est incohérent.';
  end if;

  select
    coalesce(sum((line.value ->> 'amountXof')::bigint) filter (where line.value ->> 'commercialRole' = 'external_cost'), 0),
    coalesce(sum((line.value ->> 'amountXof')::bigint) filter (where line.value ->> 'commercialRole' <> 'external_cost'), 0)
  into v_line_external_xof, v_line_service_xof
  from jsonb_array_elements(v_quote -> 'lines') as line(value);
  if v_line_service_xof <> v_service_xof or v_line_external_xof <> v_external_xof then
    raise exception 'Les lignes du devis ne correspondent pas aux totaux du snapshot.';
  end if;

  select q.id into v_group_id
  from public.client_quotes q
  where q.request_id = p_request_id
  for update;
  if v_group_id is not null then
    select v.id into v_version_id
    from public.client_quote_versions v
    where v.quote_id = v_group_id and v.published_at is not null
    order by v.version_number desc limit 1;
    if v_version_id is not null then
      return jsonb_build_object('status', 'already_published', 'quote_id', v_group_id, 'quote_version_id', v_version_id);
    end if;
    return jsonb_build_object('status', 'needs_pricing_review', 'reason', 'Un groupe de devis existe déjà et nécessite une vérification administrative.');
  end if;

  v_group_id := gen_random_uuid();
  v_version_id := gen_random_uuid();
  v_evaluation_id := gen_random_uuid();
  v_published_version_id := gen_random_uuid();
  v_published_evaluation_id := gen_random_uuid();

  insert into public.client_quotes (id, request_id, client_user_id, created_by)
  values (v_group_id, p_request_id, v_user_id, v_user_id);

  insert into public.client_quote_versions (
    id, quote_id, client_user_id, version_number, snapshot,
    currency, total_amount, valid_until, published_at, created_by
  ) values (
    v_version_id, v_group_id, v_user_id, 1,
    jsonb_build_object(
      'quote', v_quote,
      'merKoraServiceTotalXof', v_service_xof,
      'externalCostsXof', v_external_xof,
      'customerTotalXof', v_total_xof,
      'merKoraServiceTotalGdj', v_service_xof * 4,
      'customerTotalGdj', v_total_gdj,
      'totalGdj', v_total_gdj
    ),
    'XOF', v_total_xof, v_valid_until, null, v_user_id
  );

  select jsonb_build_object(
    'version', v_tariff_version,
    'ruleIds', coalesce(
      jsonb_agg(distinct line.value ->> 'tariffRuleId')
        filter (where nullif(line.value ->> 'tariffRuleId', '') is not null),
      '[]'::jsonb
    )
  )
  into v_tariff_snapshot
  from jsonb_array_elements(v_quote -> 'lines') as line(value);

  insert into public.pctd_quote_evaluations (
    id, journey, source_type, source_id, client_user_id,
    scope_snapshot, tariff_snapshot, calculation_snapshot,
    tariff_set_version, currency, total_amount_xof, status, quote_version_id
  ) values (
    v_evaluation_id, 'drt', 'client_request', p_request_id::text, v_user_id,
    jsonb_build_object('commercialMode', 'custom_modular', 'items', v_scope),
    coalesce(v_tariff_snapshot, jsonb_build_object('version', v_tariff_version, 'ruleIds', '[]'::jsonb)),
    v_quote, v_tariff_version, 'XOF', v_total_xof, 'ready', v_version_id
  );

  -- Preserve the established PCTD lifecycle: save an immutable draft version,
  -- then publish a second immutable version just as the admin publish RPC does.
  insert into public.client_quote_versions (
    id, quote_id, client_user_id, version_number, snapshot,
    currency, total_amount, valid_until, published_at, created_by
  ) values (
    v_published_version_id, v_group_id, v_user_id, 2,
    jsonb_build_object(
      'quote', v_quote,
      'merKoraServiceTotalXof', v_service_xof,
      'externalCostsXof', v_external_xof,
      'customerTotalXof', v_total_xof,
      'merKoraServiceTotalGdj', v_service_xof * 4,
      'customerTotalGdj', v_total_gdj,
      'totalGdj', v_total_gdj
    ),
    'XOF', v_total_xof, v_valid_until, now(), v_user_id
  );

  insert into public.pctd_quote_evaluations (
    id, journey, source_type, source_id, client_user_id,
    scope_snapshot, tariff_snapshot, calculation_snapshot,
    tariff_set_version, currency, total_amount_xof, status, quote_version_id
  ) values (
    v_published_evaluation_id, 'drt', 'client_request', p_request_id::text, v_user_id,
    jsonb_build_object('commercialMode', 'custom_modular', 'items', v_scope),
    coalesce(v_tariff_snapshot, jsonb_build_object('version', v_tariff_version, 'ruleIds', '[]'::jsonb)),
    v_quote, v_tariff_version, 'XOF', v_total_xof, 'ready', v_published_version_id
  );

  return jsonb_build_object(
    'status', 'published',
    'quote_id', v_group_id,
    'quote_version_id', v_published_version_id,
    'version_number', 2,
    'published_at', now(),
    'total_xof', v_total_xof,
    'total_gdj', v_total_gdj
  );
end;
$function$;

revoke all on function public.pctd_publish_auto_quote_from_request(uuid) from public, anon;
grant execute on function public.pctd_publish_auto_quote_from_request(uuid) to authenticated;


-- Keep subscription realization rights behind an explicitly accepted, positive-value project quote.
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
  if new.decision <> 'accepted' then
    return new;
  end if;

  if auth.uid() is null or auth.uid() <> new.client_user_id then
    raise exception 'Seul le titulaire du projet peut confirmer sa commande.'
      using errcode = '42501';
  end if;

  select q.request_id, coalesce(v.snapshot -> 'quote', v.snapshot)
  into v_request_id, v_quote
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

  if coalesce(v_quote ->> 'commercialMode', '') not in ('packaged_product', 'custom_modular') then
    return new;
  end if;

  -- Accepting a project is the order; never consume a realization right for a zero-value quote.
  if coalesce(nullif(v_quote ->> 'totalXof', '')::bigint, 0) <= 0
     or coalesce(nullif(v_quote ->> 'customerTotalXof', '')::bigint, 0) <= 0 then
    raise exception 'Un devis de projet avec un montant positif est nécessaire avant de passer commande.';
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

revoke all on function public.gdj_consume_project_order_entitlement_on_accept() from public, anon, authenticated;
