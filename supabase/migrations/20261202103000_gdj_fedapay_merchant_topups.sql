-- Verified merchant QR / USSD top-ups. Additive and isolated from existing balances.
create table if not exists public.gdj_fedapay_external_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  wallet_account_id uuid not null references public.gdj_wallet_accounts(id) on delete restrict,
  fedapay_transaction_id text not null unique,
  amount_xof bigint not null check (amount_xof >= 250),
  payer_name text not null check (char_length(btrim(payer_name)) between 2 and 160),
  provider_payer_name text,
  status text not null default 'verified' check (status in ('verified','approved')),
  credit_id uuid references public.gdj_wallet_credits(id) on delete restrict,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  constraint gdj_fedapay_external_payment_settlement_shape check (
    (status = 'approved' and credit_id is not null and settled_at is not null)
    or (status = 'verified' and credit_id is null and settled_at is null)
  )
);
create index if not exists gdj_fedapay_external_payments_user_idx
  on public.gdj_fedapay_external_payments(user_id, created_at desc);
alter table public.gdj_fedapay_external_payments enable row level security;
drop policy if exists gdj_fedapay_external_payments_select_own on public.gdj_fedapay_external_payments;
create policy gdj_fedapay_external_payments_select_own on public.gdj_fedapay_external_payments
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.gdj_fedapay_external_payments from anon, authenticated;
grant select on public.gdj_fedapay_external_payments to authenticated;
grant all on public.gdj_fedapay_external_payments to service_role;

create or replace function public.gdj_settle_external_fedapay_topup(
  p_user_id uuid,
  p_transaction_id text,
  p_amount_xof bigint,
  p_payer_name text,
  p_provider_payer_name text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_wallet public.gdj_wallet_accounts%rowtype;
  v_payment public.gdj_fedapay_external_payments%rowtype;
  v_credit jsonb;
  v_credit_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service serveur requis.' using errcode = '42501';
  end if;
  if p_user_id is null or p_transaction_id is null or char_length(btrim(p_transaction_id)) not between 1 and 120 then
    raise exception 'Identité client ou référence invalide.';
  end if;
  if p_amount_xof is null or p_amount_xof < 250 or p_amount_xof > 1000000000 then
    raise exception 'Montant XOF invalide.';
  end if;
  if p_payer_name is null or char_length(btrim(p_payer_name)) not between 2 and 160 then
    raise exception 'Nom du payeur obligatoire.';
  end if;
  select * into v_wallet from public.gdj_wallet_accounts
    where user_id = p_user_id and status = 'active' for update;
  if not found then raise exception 'Portefeuille GDJ actif introuvable.'; end if;

  select * into v_payment from public.gdj_fedapay_external_payments
    where fedapay_transaction_id = btrim(p_transaction_id) for update;
  if found then
    if v_payment.user_id <> p_user_id or v_payment.amount_xof <> p_amount_xof then
      raise exception 'Cette référence est déjà associée à un autre client ou montant.';
    end if;
    if v_payment.status = 'approved' then
      return jsonb_build_object('status','approved','credit_id',v_payment.credit_id,'replayed',true);
    end if;
  else
    insert into public.gdj_fedapay_external_payments
      (user_id,wallet_account_id,fedapay_transaction_id,amount_xof,payer_name,provider_payer_name)
    values
      (p_user_id,v_wallet.id,btrim(p_transaction_id),p_amount_xof,btrim(p_payer_name),nullif(btrim(p_provider_payer_name),''))
    returning * into v_payment;
  end if;

  v_credit := public.gdj_wallet_credit(
    v_wallet.wallet_number, p_amount_xof * 4, 'purchased',
    'fedapay-merchant:' || btrim(p_transaction_id),
    'Recharge GDJ via QR / USSD FedaPay',
    btrim(p_transaction_id)
  );
  v_credit_id := (v_credit ->> 'credit_id')::uuid;
  update public.gdj_fedapay_external_payments
    set status='approved', credit_id=v_credit_id, settled_at=now()
    where id=v_payment.id;
  return jsonb_build_object('status','approved','credit_id',v_credit_id,'replayed',false);
end;
$$;
revoke all on function public.gdj_settle_external_fedapay_topup(uuid,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.gdj_settle_external_fedapay_topup(uuid,text,bigint,text,text) to service_role;
