-- Connect verified external invoice settlements to the same durable factory outbox.
-- Existing GDJ-wallet invoice payments keep their original invoice_payment_id relation.
create unique index if not exists gdj_factory_handoff_external_invoice_key
  on public.gdj_factory_handoff_outbox (invoice_id, client_user_id)
  where invoice_payment_id is null;

create or replace function public.gdj_ensure_factory_handoff_for_paid_invoice(
  p_invoice_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice public.client_invoices%rowtype;
  v_request public.client_requests%rowtype;
  v_request_id uuid;
  v_wallet_payment_id uuid;
  v_has_verified_external_payment boolean := false;
  v_launch public.client_project_launches%rowtype;
  v_outbox public.gdj_factory_handoff_outbox%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service serveur requis.' using errcode = '42501';
  end if;
  if p_invoice_id is null then
    raise exception 'Identifiant de facture obligatoire.' using errcode = '22023';
  end if;

  -- Lock the invoice so concurrent webhook retries cannot create duplicate
  -- launch or outbox rows for the same paid invoice.
  select * into v_invoice
  from public.client_invoices
  where id = p_invoice_id
  for update;
  if not found or v_invoice.payment_status <> 'paid' or
     v_invoice.currency <> 'XOF' or v_invoice.total_amount <= 0 then
    raise exception 'Facture non réglée ou montant invalide.' using errcode = '23514';
  end if;

  select id into v_wallet_payment_id
  from public.gdj_invoice_payments
  where invoice_id = v_invoice.id
    and client_user_id = v_invoice.client_user_id
    and status = 'paid'
    and amount_xof = v_invoice.total_amount
  order by created_at desc
  limit 1;

  if v_wallet_payment_id is null then
    select exists (
      select 1 from public.gdj_fedapay_invoice_payments
      where invoice_id = v_invoice.id
        and client_user_id = v_invoice.client_user_id
        and status = 'paid'
        and amount_xof = v_invoice.total_amount
    ) into v_has_verified_external_payment;

    if not v_has_verified_external_payment then
      select exists (
        select 1 from public.gdj_feexpay_payins
        where invoice_id = v_invoice.id
          and user_id = v_invoice.client_user_id
          and purpose = 'invoice'
          and provider_status = 'SUCCESSFUL'
          and settlement_status = 'settled'
          and amount_xof = v_invoice.total_amount
      ) into v_has_verified_external_payment;
    end if;

    if not v_has_verified_external_payment then
      select exists (
        select 1 from public.gdj_monniz_invoice_payments
        where invoice_id = v_invoice.id
          and user_id = v_invoice.client_user_id
          and amount_xof = v_invoice.total_amount
      ) into v_has_verified_external_payment;
    end if;

    if not v_has_verified_external_payment then
      raise exception 'Aucun reçu de paiement vérifié ne correspond à cette facture.' using errcode = '23514';
    end if;
  end if;

  select q.request_id into v_request_id
  from public.client_quote_versions v
  join public.client_quotes q on q.id = v.quote_id
  where v.id = v_invoice.quote_version_id
    and v.client_user_id = v_invoice.client_user_id
    and q.client_user_id = v_invoice.client_user_id
  for update of q;
  if v_request_id is null then
    raise exception 'Demande commerciale du devis introuvable.' using errcode = '23503';
  end if;

  select * into v_request
  from public.client_requests
  where id = v_request_id
    and user_id = v_invoice.client_user_id
  for update;
  if not found then
    raise exception 'Demande commerciale du client introuvable.' using errcode = '23503';
  end if;

  insert into public.client_project_launches (
    request_id, client_user_id, quote_version_id, invoice_id, launched_by,
    required_amount, invoice_total_at_launch, confirmed_amount_at_launch
  ) values (
    v_request.id, v_invoice.client_user_id, v_invoice.quote_version_id, v_invoice.id,
    v_invoice.client_user_id, v_invoice.total_amount, v_invoice.total_amount, v_invoice.total_amount
  ) on conflict (request_id) do nothing;

  select * into v_launch
  from public.client_project_launches
  where request_id = v_request.id
  for update;
  if not found or v_launch.invoice_id <> v_invoice.id or
     v_launch.client_user_id <> v_invoice.client_user_id or
     v_launch.quote_version_id <> v_invoice.quote_version_id or
     v_launch.confirmed_amount_at_launch < v_invoice.total_amount then
    raise exception 'Le lancement existant ne correspond pas à cette facture réglée.' using errcode = '23514';
  end if;

  if v_wallet_payment_id is not null then
    select * into v_outbox
    from public.gdj_factory_handoff_outbox
    where invoice_payment_id = v_wallet_payment_id
    for update;
  else
    select * into v_outbox
    from public.gdj_factory_handoff_outbox
    where invoice_id = v_invoice.id
      and client_user_id = v_invoice.client_user_id
      and invoice_payment_id is null
    for update;
  end if;

  if not found then
    if v_wallet_payment_id is not null then
      insert into public.gdj_factory_handoff_outbox (
        invoice_payment_id, invoice_id, client_user_id, status, launch_mode,
        dispatch_budget_approved_at, dispatch_budget_approved_by, dispatch_budget_limit_xof
      ) values (
        v_wallet_payment_id, v_invoice.id, v_invoice.client_user_id, 'pending', v_request.factory_launch_mode,
        v_request.factory_dispatch_budget_approved_at, v_request.factory_dispatch_budget_approved_by,
        v_request.factory_dispatch_budget_limit_xof
      ) on conflict (invoice_payment_id) do nothing;
    else
      insert into public.gdj_factory_handoff_outbox (
        invoice_payment_id, invoice_id, client_user_id, status, launch_mode,
        dispatch_budget_approved_at, dispatch_budget_approved_by, dispatch_budget_limit_xof
      ) values (
        null, v_invoice.id, v_invoice.client_user_id, 'pending', v_request.factory_launch_mode,
        v_request.factory_dispatch_budget_approved_at, v_request.factory_dispatch_budget_approved_by,
        v_request.factory_dispatch_budget_limit_xof
      ) on conflict (invoice_id, client_user_id) where invoice_payment_id is null do nothing;
    end if;

    select * into v_outbox
    from public.gdj_factory_handoff_outbox
    where invoice_id = v_invoice.id
      and client_user_id = v_invoice.client_user_id
      and (
        (v_wallet_payment_id is not null and invoice_payment_id = v_wallet_payment_id)
        or (v_wallet_payment_id is null and invoice_payment_id is null)
      )
    for update;
  end if;

  if not found or v_outbox.invoice_id <> v_invoice.id or
     v_outbox.client_user_id <> v_invoice.client_user_id or
     v_outbox.invoice_payment_id is distinct from v_wallet_payment_id then
    raise exception 'La file de transmission de la Fabrique ne correspond pas au reçu.' using errcode = '23514';
  end if;

  return jsonb_build_object(
    'status', v_outbox.status,
    'outbox_id', v_outbox.id,
    'invoice_id', v_invoice.id,
    'payment_id', v_wallet_payment_id,
    'external_payment', v_wallet_payment_id is null,
    'launch_recorded', true
  );
end;
$$;

revoke all on function public.gdj_ensure_factory_handoff_for_paid_invoice(uuid)
  from public, anon, authenticated;
grant execute on function public.gdj_ensure_factory_handoff_for_paid_invoice(uuid)
  to service_role;
