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
     or v_total_xof < 0 then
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
