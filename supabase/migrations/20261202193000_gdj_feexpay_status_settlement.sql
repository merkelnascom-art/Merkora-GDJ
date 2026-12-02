alter table public.gdj_feexpay_payins
  add column if not exists settlement_status text not null default 'not_settled'
    check (settlement_status in ('not_settled', 'settled', 'review_required')),
  add column if not exists settled_at timestamptz,
  add column if not exists settlement_error text;

create or replace function public.gdj_feexpay_settle_payin(
  p_payin_id uuid,
  p_provider_status text,
  p_provider_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payin public.gdj_feexpay_payins%rowtype;
  v_invoice public.client_invoices%rowtype;
  v_credit jsonb;
  v_wallet public.gdj_wallet_accounts%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Accès service interne requis.' using errcode = '42501';
  end if;
  if p_payin_id is null or p_provider_status not in ('PENDING', 'SUCCESSFUL', 'FAILED') then
    raise exception 'Référence de Payin ou statut FeexPay invalide.';
  end if;
  if p_provider_payload is null or jsonb_typeof(p_provider_payload) <> 'object' then
    raise exception 'La réponse de statut FeexPay est invalide.';
  end if;

  select * into v_payin
  from public.gdj_feexpay_payins
  where id = p_payin_id
  for update;
  if not found then raise exception 'Payin MerKora introuvable.'; end if;
  if v_payin.feexpay_reference is null
    or p_provider_payload ->> 'reference' is distinct from v_payin.feexpay_reference
    or nullif(p_provider_payload ->> 'amount', '')::numeric is distinct from v_payin.amount_xof::numeric then
    raise exception 'La référence ou le montant FeexPay ne correspond pas au Payin MerKora.';
  end if;

  if v_payin.settlement_status = 'settled' then
    return jsonb_build_object('status', 'settled', 'replayed', true, 'purpose', v_payin.purpose);
  end if;

  if p_provider_status = 'PENDING' then
    update public.gdj_feexpay_payins
    set provider_status = 'PENDING',
        provider_response = p_provider_payload,
        provider_message = 'FeexPay confirme que le paiement est toujours en attente.',
        updated_at = now()
    where id = v_payin.id;
    return jsonb_build_object('status', 'pending', 'settlement', 'not_settled');
  end if;

  if p_provider_status = 'FAILED' then
    update public.gdj_feexpay_payins
    set provider_status = 'FAILED',
        provider_response = p_provider_payload,
        provider_message = coalesce(nullif(p_provider_payload ->> 'reason', ''), 'Paiement refusé par FeexPay.'),
        settlement_status = 'not_settled',
        updated_at = now()
    where id = v_payin.id;
    return jsonb_build_object('status', 'failed', 'settlement', 'not_settled');
  end if;

  if v_payin.purpose = 'wallet_topup' then
    select * into v_wallet
    from public.gdj_wallet_accounts
    where id = v_payin.wallet_account_id
      and user_id = v_payin.user_id
    for update;
    if not found or v_wallet.status <> 'active' then
      raise exception 'Le portefeuille associé au Payin est indisponible.';
    end if;

    v_credit := public.gdj_wallet_credit(
      v_wallet.wallet_number,
      v_payin.amount_gdj,
      'purchased',
      'feexpay:' || v_payin.feexpay_reference,
      'Recharge du portefeuille GDJ confirmée par le statut officiel FeexPay.',
      'FEEXPAY:' || v_payin.feexpay_reference
    );
  else
    select * into v_invoice
    from public.client_invoices
    where id = v_payin.invoice_id
      and client_user_id = v_payin.user_id
    for update;
    if not found then raise exception 'La facture associée au Payin est introuvable.'; end if;
    if v_invoice.currency <> 'XOF' or v_invoice.total_amount <> v_payin.amount_xof then
      raise exception 'Le montant ou la devise de la facture ne correspond plus au Payin.';
    end if;
    if v_invoice.payment_status = 'paid' then
      raise exception 'La facture a déjà été réglée par un autre moyen ; vérification manuelle requise.';
    end if;
    if v_invoice.payment_status <> 'unpaid' then
      raise exception 'La facture n’est plus dans un état payable.';
    end if;
    update public.client_invoices
    set payment_status = 'paid', paid_at = now()
    where id = v_invoice.id and payment_status = 'unpaid';
    if not found then raise exception 'La facture a changé d’état pendant le règlement.'; end if;
  end if;

  update public.gdj_feexpay_payins
  set provider_status = 'SUCCESSFUL',
      provider_response = p_provider_payload,
      provider_message = 'Paiement confirmé par l’API de statut FeexPay.',
      settlement_status = 'settled',
      settled_at = now(),
      settlement_error = null,
      updated_at = now()
  where id = v_payin.id;

  return jsonb_build_object(
    'status', 'successful',
    'settlement', 'settled',
    'purpose', v_payin.purpose,
    'credit', v_credit
  );
end;
$function$;

revoke all on function public.gdj_feexpay_settle_payin(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.gdj_feexpay_settle_payin(uuid, text, jsonb) to service_role;
