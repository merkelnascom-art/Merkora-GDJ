-- MerKora account privacy requests and server-enforced GDJ outflow limits.
-- Additive only: preserves all existing accounts, balances and ledger history.

create table if not exists public.merkora_account_closure_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 1200),
  status text not null default 'requested'
    check (status in ('requested', 'reviewing', 'approved', 'rejected', 'cancelled')),
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id),
  admin_note text not null default '' check (char_length(admin_note) <= 1200)
);
create index if not exists merkora_account_closure_requests_user_created_idx
  on public.merkora_account_closure_requests(user_id, requested_at desc);
alter table public.merkora_account_closure_requests enable row level security;
revoke all on public.merkora_account_closure_requests from public, anon;
grant select, insert on public.merkora_account_closure_requests to authenticated;
drop policy if exists merkora_account_closure_requests_owner_read on public.merkora_account_closure_requests;
create policy merkora_account_closure_requests_owner_read
  on public.merkora_account_closure_requests for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists merkora_account_closure_requests_owner_insert on public.merkora_account_closure_requests;
create policy merkora_account_closure_requests_owner_insert
  on public.merkora_account_closure_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'requested');

create table if not exists public.merkora_wallet_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  max_single_outflow_half_gdj bigint,
  daily_outflow_limit_half_gdj bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint merkora_wallet_limits_single_positive
    check (max_single_outflow_half_gdj is null or max_single_outflow_half_gdj > 0),
  constraint merkora_wallet_limits_daily_positive
    check (daily_outflow_limit_half_gdj is null or daily_outflow_limit_half_gdj > 0)
);
alter table public.merkora_wallet_limits enable row level security;
revoke all on public.merkora_wallet_limits from public, anon;
grant select, insert, update on public.merkora_wallet_limits to authenticated;
drop policy if exists merkora_wallet_limits_owner on public.merkora_wallet_limits;
create policy merkora_wallet_limits_owner
  on public.merkora_wallet_limits for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function private.enforce_merkora_wallet_limits()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_max_single bigint;
  v_daily_limit bigint;
  v_daily_used bigint;
begin
  if new.entry_kind not in ('spend', 'transfer_out', 'reserve') then
    return new;
  end if;

  select a.user_id into v_user_id
  from public.gdj_wallet_accounts a
  where a.id = new.wallet_account_id;

  if v_user_id is null then
    raise exception 'Compte GDJ introuvable pour le contrôle des plafonds.';
  end if;

  select l.max_single_outflow_half_gdj, l.daily_outflow_limit_half_gdj
    into v_max_single, v_daily_limit
  from public.merkora_wallet_limits l
  where l.user_id = v_user_id;

  if not found then
    return new;
  end if;

  if v_max_single is not null and new.amount_half_gdj > v_max_single then
    raise exception 'Cette opération dépasse ton plafond GDJ par opération.';
  end if;

  if v_daily_limit is not null then
    select coalesce(sum(e.amount_half_gdj), 0)
      into v_daily_used
    from public.gdj_wallet_ledger e
    where e.wallet_account_id = new.wallet_account_id
      and e.entry_kind in ('spend', 'transfer_out', 'reserve')
      and e.created_at >= date_trunc('day', now());

    if v_daily_used + new.amount_half_gdj > v_daily_limit then
      raise exception 'Cette opération dépasserait ton plafond quotidien GDJ.';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function private.enforce_merkora_wallet_limits() from public, anon, authenticated;
drop trigger if exists merkora_wallet_limits_guard on public.gdj_wallet_ledger;
create trigger merkora_wallet_limits_guard
before insert on public.gdj_wallet_ledger
for each row execute function private.enforce_merkora_wallet_limits();

comment on table public.merkora_account_closure_requests is
  'Demandes de fermeture de compte soumises par le titulaire ; aucune suppression automatique de compte ou d’historique financier.';
comment on table public.merkora_wallet_limits is
  'Plafonds GDJ personnels appliqués côté base à chaque nouvelle sortie du portefeuille.';
comment on function private.enforce_merkora_wallet_limits() is
  'Contrôle les plafonds par opération et par jour avant chaque débit, transfert sortant ou réservation GDJ.';
