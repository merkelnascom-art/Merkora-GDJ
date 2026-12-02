create or replace function public.gdj_admin_monniz_payment_history()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  if auth.uid() is null or not public.is_merkora_admin() then
    raise exception 'Accès administrateur requis.' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(to_jsonb(q) order by q.created_at desc),
    '[]'::jsonb
  )
  into v_rows
  from (
    select
      r.id,
      r.purpose,
      r.amount_xof,
      r.amount_gdj,
      r.payer_name,
      r.external_reference,
      r.status,
      r.review_note,
      r.created_at,
      r.reviewed_at,
      client.display_name,
      wallet.wallet_number,
      invoice.invoice_number,
      reviewer.display_name as reviewer_name
    from public.gdj_monniz_payment_requests r
    left join public.user_profiles client on client.user_id = r.user_id
    left join public.gdj_wallet_accounts wallet on wallet.id = r.wallet_account_id
    left join public.client_invoices invoice on invoice.id = r.invoice_id
    left join public.user_profiles reviewer on reviewer.user_id = r.reviewed_by
    order by r.created_at desc
    limit 100
  ) q;

  return v_rows;
end;
$$;

revoke all on function public.gdj_admin_monniz_payment_history() from public, anon;
grant execute on function public.gdj_admin_monniz_payment_history() to authenticated;
