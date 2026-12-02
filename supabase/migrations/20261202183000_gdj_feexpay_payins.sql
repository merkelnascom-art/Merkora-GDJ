create table if not exists public.gdj_feexpay_payins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  purpose text not null check (purpose in ('wallet_topup', 'invoice')),
  wallet_account_id uuid references public.gdj_wallet_accounts(id) on delete restrict,
  invoice_id uuid references public.client_invoices(id) on delete restrict,
  amount_xof bigint not null check (amount_xof > 0),
  amount_gdj bigint,
  phone_number text not null,
  idempotency_key uuid not null,
  feexpay_reference text unique,
  provider_status text not null default 'CREATING',
  provider_message text,
  provider_response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gdj_feexpay_payins_target_check check (
    (purpose = 'wallet_topup' and wallet_account_id is not null and invoice_id is null and amount_gdj is not null)
    or
    (purpose = 'invoice' and invoice_id is not null and wallet_account_id is null and amount_gdj is null)
  ),
  constraint gdj_feexpay_payins_user_idempotency_unique unique (user_id, idempotency_key)
);

create unique index if not exists gdj_feexpay_one_open_invoice_payin
  on public.gdj_feexpay_payins (invoice_id)
  where purpose = 'invoice' and provider_status in ('CREATING', 'PENDING');

create index if not exists gdj_feexpay_payins_user_created_idx
  on public.gdj_feexpay_payins (user_id, created_at desc);
create index if not exists gdj_feexpay_payins_reference_idx
  on public.gdj_feexpay_payins (feexpay_reference)
  where feexpay_reference is not null;

alter table public.gdj_feexpay_payins enable row level security;
revoke all on public.gdj_feexpay_payins from public, anon, authenticated;
grant all on public.gdj_feexpay_payins to service_role;
