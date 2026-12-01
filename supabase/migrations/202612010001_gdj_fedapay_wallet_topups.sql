-- FedaPay wallet top-ups. Additive only: preserves all existing wallet balances and history.
create table if not exists public.gdj_fedapay_checkouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  wallet_account_id uuid not null references public.gdj_wallet_accounts(id) on delete restrict,
  amount_xof bigint not null check (amount_xof >= 250),
  amount_gdj bigint not null check (amount_gdj = amount_xof * 4),
  idempotency_key uuid not null,
  fedapay_transaction_id text unique,
  checkout_url text,
  status text not null default 'creating'
    check (status in ('creating','pending','approved','declined','canceled','refunded','failed')),
  credit_id uuid references public.gdj_wallet_credits(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (user_id, idempotency_key),
  constraint gdj_fedapay_checkout_settlement_shape check (
    (status = 'approved' and credit_id is not null and settled_at is not null)
    or (status <> 'approved' and credit_id is null and settled_at is null)
  )
);
create index if not exists gdj_fedapay_checkouts_user_created_idx
  on public.gdj_fedapay_checkouts(user_id, created_at desc);
alter table public.gdj_fedapay_checkouts enable row level security;
drop policy if exists gdj_fedapay_checkouts_select_own on public.gdj_fedapay_checkouts;
create policy gdj_fedapay_checkouts_select_own on public.gdj_fedapay_checkouts
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.gdj_fedapay_checkouts from anon, authenticated;
grant select on public.gdj_fedapay_checkouts to authenticated;
grant all on public.gdj_fedapay_checkouts to service_role;

-- Called only by the server webhook after signature AND provider API status verification.
-- The credit and checkout state transition commit atomically; duplicate notifications replay safely.
create or replace function public.gdj_settle_fedapay_wallet_topup(
  p_fedapay_transaction_id text,
  p_amount_xof bigint
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_checkout public.gdj_fedapay_checkouts%rowtype;
  v_credit jsonb;
  v_credit_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service serveur requis.' using errcode = '42501';
  end if;
  if p_fedapay_transaction_id is null or char_length(btrim(p_fedapay_transaction_id)) not between 1 and 120 then
    raise exception 'Référence FedaPay invalide.';
  end if;
  select * into v_checkout
  from public.gdj_fedapay_checkouts
  where fedapay_transaction_id = btrim(p_fedapay_transaction_id)
  for update;
  if not found then raise exception 'Paiement MerKora introuvable.'; end if;
  if v_checkout.amount_xof <> p_amount_xof then
    raise exception 'Le montant FedaPay ne correspond pas au montant attendu.';
  end if;
  if v_checkout.status = 'approved' then
    return jsonb_build_object('status','approved','credit_id',v_checkout.credit_id,'replayed',true);
  end if;
  if v_checkout.status in ('refunded','declined','canceled','failed') then
    raise exception 'Cette transaction ne peut pas être créditée dans son état actuel.';
  end if;

  v_credit := public.gdj_wallet_credit(
    (select wallet_number from public.gdj_wallet_accounts where id = v_checkout.wallet_account_id),
    v_checkout.amount_gdj,
    'purchased',
    'fedapay:' || v_checkout.fedapay_transaction_id,
    'Recharge du portefeuille GDJ via FedaPay',
    v_checkout.fedapay_transaction_id
  );
  v_credit_id := (v_credit ->> 'credit_id')::uuid;
  update public.gdj_fedapay_checkouts
    set status = 'approved', credit_id = v_credit_id,
        settled_at = now(), updated_at = now()
    where id = v_checkout.id;
  return jsonb_build_object('status','approved','credit_id',v_credit_id,'replayed',false);
end;
$$;
revoke all on function public.gdj_settle_fedapay_wallet_topup(text,bigint) from public, anon, authenticated;
grant execute on function public.gdj_settle_fedapay_wallet_topup(text,bigint) to service_role;

comment on table public.gdj_fedapay_checkouts is
  'Sessions FedaPay de recharge GDJ. Le registre financier existant reste append-only; chaque règlement passe par gdj_wallet_credit.';
