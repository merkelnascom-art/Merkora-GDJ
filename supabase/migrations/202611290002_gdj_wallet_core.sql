-- MerKora GDJ wallet core.
-- Additive only. Prepare/review on an isolated Supabase project before any real migration.
-- This migration does not credit welcome bonuses, record recharges, debit quotes or alter existing financial data.

create table if not exists public.gdj_wallet_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  wallet_number text not null unique
    default ('G' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5)) || 'D' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || 'J'),
  status text not null default 'active'
    check (status in ('active', 'frozen', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists gdj_wallet_accounts_user_idx
  on public.gdj_wallet_accounts (user_id)
  where user_id is not null;

create table if not exists public.gdj_wallet_transfers (
  id uuid primary key default gen_random_uuid(),
  sender_account_id uuid not null references public.gdj_wallet_accounts(id) on delete restrict,
  recipient_account_id uuid not null references public.gdj_wallet_accounts(id) on delete restrict,
  amount_half_gdj bigint not null check (amount_half_gdj >= 20 and amount_half_gdj % 2 = 0),
  fee_half_gdj bigint not null check (fee_half_gdj >= 0),
  idempotency_key text not null unique check (char_length(btrim(idempotency_key)) between 8 and 160),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint gdj_wallet_transfer_distinct_accounts check (sender_account_id <> recipient_account_id),
  constraint gdj_wallet_transfer_fee_rule check (
    fee_half_gdj = ((amount_half_gdj / 20) * 3)
  )
);

create index if not exists gdj_wallet_transfers_sender_created_idx
  on public.gdj_wallet_transfers (sender_account_id, created_at desc);
create index if not exists gdj_wallet_transfers_recipient_created_idx
  on public.gdj_wallet_transfers (recipient_account_id, created_at desc);

create table if not exists public.gdj_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  wallet_account_id uuid not null references public.gdj_wallet_accounts(id) on delete restrict,
  operation_id uuid not null,
  entry_kind text not null check (entry_kind in (
    'credit', 'spend', 'reserve', 'release', 'spend_reserved',
    'restore', 'transfer_out', 'transfer_in'
  )),
  amount_half_gdj bigint not null check (amount_half_gdj > 0),
  reservation_id uuid,
  transfer_id uuid references public.gdj_wallet_transfers(id) on delete restrict,
  transfer_amount_half_gdj bigint,
  fee_half_gdj bigint,
  reverses_entry_id uuid references public.gdj_wallet_ledger(id) on delete restrict,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  constraint gdj_wallet_ledger_operation_once unique (wallet_account_id, operation_id),
  constraint gdj_wallet_ledger_transfer_shape check (
    (entry_kind = 'transfer_out'
      and transfer_id is not null
      and transfer_amount_half_gdj is not null
      and transfer_amount_half_gdj > 0
      and fee_half_gdj is not null
      and fee_half_gdj >= 0
      and amount_half_gdj = transfer_amount_half_gdj + fee_half_gdj)
    or
    (entry_kind = 'transfer_in'
      and transfer_id is not null
      and transfer_amount_half_gdj is null
      and fee_half_gdj is null)
    or
    (entry_kind not in ('transfer_out', 'transfer_in')
      and transfer_id is null
      and transfer_amount_half_gdj is null
      and fee_half_gdj is null)
  ),
  constraint gdj_wallet_ledger_reservation_shape check (
    (entry_kind in ('reserve', 'release', 'spend_reserved') and reservation_id is not null)
    or (entry_kind not in ('reserve', 'release', 'spend_reserved') and reservation_id is null)
  ),
  constraint gdj_wallet_ledger_restore_shape check (
    (entry_kind = 'restore' and reverses_entry_id is not null)
    or (entry_kind <> 'restore' and reverses_entry_id is null)
  )
);

create index if not exists gdj_wallet_ledger_account_created_idx
  on public.gdj_wallet_ledger (wallet_account_id, created_at, id);
create index if not exists gdj_wallet_ledger_transfer_idx
  on public.gdj_wallet_ledger (transfer_id)
  where transfer_id is not null;
create index if not exists gdj_wallet_ledger_reservation_idx
  on public.gdj_wallet_ledger (wallet_account_id, reservation_id)
  where reservation_id is not null;

-- Wallet rows are historical financial records: never rewrite or delete them.
create or replace function public.gdj_wallet_reject_immutable_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Les écritures et transferts GDJ sont immuables. Utilisez une écriture compensatoire.';
end;
$$;

drop trigger if exists gdj_wallet_ledger_immutable on public.gdj_wallet_ledger;
create trigger gdj_wallet_ledger_immutable
before update or delete on public.gdj_wallet_ledger
for each row execute function public.gdj_wallet_reject_immutable_mutation();

drop trigger if exists gdj_wallet_transfers_immutable on public.gdj_wallet_transfers;
create trigger gdj_wallet_transfers_immutable
before update or delete on public.gdj_wallet_transfers
for each row execute function public.gdj_wallet_reject_immutable_mutation();

-- Every registered account receives a wallet shell; no GDJ are credited by this trigger.
create or replace function public.gdj_wallet_create_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.gdj_wallet_accounts (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.gdj_wallet_create_for_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_gdj_wallet on auth.users;
create trigger on_auth_user_created_gdj_wallet
after insert on auth.users
for each row execute function public.gdj_wallet_create_for_new_user();

-- If an account is deleted, close its wallet but preserve all financial history.
create or replace function public.gdj_wallet_close_before_user_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.gdj_wallet_accounts
  set user_id = null,
      status = 'closed',
      updated_at = now()
  where user_id = old.id;
  return old;
end;
$$;

revoke all on function public.gdj_wallet_close_before_user_delete() from public, anon, authenticated;
drop trigger if exists on_auth_user_deleted_gdj_wallet on auth.users;
create trigger on_auth_user_deleted_gdj_wallet
before delete on auth.users
for each row execute function public.gdj_wallet_close_before_user_delete();

-- Add wallet shells for existing users without changing their existing records or balances.
insert into public.gdj_wallet_accounts (user_id)
select u.id
from auth.users u
on conflict (user_id) do nothing;

-- Return the authenticated user's current balance and a bounded ledger history.
create or replace function public.gdj_get_wallet_summary()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_account public.gdj_wallet_accounts%rowtype;
  v_available_half bigint;
  v_reserved_half bigint;
  v_spent_half bigint;
  v_credited_half bigint;
  v_received_half bigint;
  v_transferred_out_half bigint;
  v_transfer_fees_half bigint;
  v_recent_entries jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;

  select * into v_account
  from public.gdj_wallet_accounts
  where user_id = v_user_id;
  if not found then
    raise exception 'Portefeuille GDJ introuvable.';
  end if;

  select
    coalesce(sum(case
      when entry_kind in ('credit', 'transfer_in', 'release', 'restore') then amount_half_gdj
      when entry_kind in ('spend', 'reserve', 'transfer_out') then -amount_half_gdj
      else 0
    end), 0),
    coalesce(sum(case
      when entry_kind = 'reserve' then amount_half_gdj
      when entry_kind in ('release', 'spend_reserved') then -amount_half_gdj
      else 0
    end), 0),
    coalesce(sum(case
      when entry_kind in ('spend', 'spend_reserved') then amount_half_gdj
      when entry_kind = 'restore' then -amount_half_gdj
      else 0
    end), 0),
    coalesce(sum(case when entry_kind = 'credit' then amount_half_gdj else 0 end), 0),
    coalesce(sum(case when entry_kind = 'transfer_in' then amount_half_gdj else 0 end), 0),
    coalesce(sum(case when entry_kind = 'transfer_out' then transfer_amount_half_gdj else 0 end), 0),
    coalesce(sum(case when entry_kind = 'transfer_out' then fee_half_gdj else 0 end), 0)
  into
    v_available_half, v_reserved_half, v_spent_half, v_credited_half,
    v_received_half, v_transferred_out_half, v_transfer_fees_half
  from public.gdj_wallet_ledger
  where wallet_account_id = v_account.id;

  if v_available_half < 0 or v_reserved_half < 0 or v_spent_half < 0 then
    raise exception 'Le registre GDJ contient un solde incohérent.';
  end if;

  select coalesce(jsonb_agg(to_jsonb(recent) order by recent.created_at desc, recent.id desc), '[]'::jsonb)
  into v_recent_entries
  from (
    select
      id, operation_id, entry_kind, amount_half_gdj, reservation_id,
      transfer_id, transfer_amount_half_gdj, fee_half_gdj,
      reverses_entry_id, metadata, created_at
    from public.gdj_wallet_ledger
    where wallet_account_id = v_account.id
    order by created_at desc, id desc
    limit 50
  ) recent;

  return jsonb_build_object(
    'wallet', jsonb_build_object(
      'id', v_account.id,
      'wallet_number', v_account.wallet_number,
      'status', v_account.status,
      'created_at', v_account.created_at
    ),
    'balance', jsonb_build_object(
      'available_gdj', v_available_half::numeric / 2,
      'reserved_gdj', v_reserved_half::numeric / 2,
      'spent_gdj', v_spent_half::numeric / 2,
      'credited_gdj', v_credited_half::numeric / 2,
      'received_gdj', v_received_half::numeric / 2,
      'transferred_out_gdj', v_transferred_out_half::numeric / 2,
      'transfer_fees_gdj', v_transfer_fees_half::numeric / 2
    ),
    'recent_entries', v_recent_entries
  );
end;
$$;

revoke all on function public.gdj_get_wallet_summary() from public, anon;
grant execute on function public.gdj_get_wallet_summary() to authenticated;

-- A sender can verify only the recipient's public MerKora display name and wallet number.
create or replace function public.gdj_lookup_wallet_recipient(
  p_wallet_number text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account public.gdj_wallet_accounts%rowtype;
  v_display_name text;
  v_requester uuid := auth.uid();
begin
  if v_requester is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_wallet_number is null or char_length(btrim(p_wallet_number)) < 8 then
    raise exception 'Le numéro du portefeuille est invalide.';
  end if;

  select * into v_account
  from public.gdj_wallet_accounts
  where wallet_number = upper(btrim(p_wallet_number))
    and status = 'active';

  if not found then
    raise exception 'Portefeuille destinataire introuvable ou indisponible.';
  end if;
  if v_account.user_id = v_requester then
    raise exception 'Vous ne pouvez pas vous transférer des GDJ à vous-même.';
  end if;

  select nullif(btrim(p.display_name), '')
  into v_display_name
  from public.user_profiles p
  where p.user_id = v_account.user_id;

  if v_display_name is null then
    raise exception 'Le destinataire doit renseigner son nom de profil avant de recevoir un transfert.';
  end if;

  return jsonb_build_object(
    'wallet_number', v_account.wallet_number,
    'display_name', v_display_name
  );
end;
$$;

revoke all on function public.gdj_lookup_wallet_recipient(text) from public, anon;
grant execute on function public.gdj_lookup_wallet_recipient(text) to authenticated;

-- Transfer is the first client-facing wallet mutation. Both ledger legs and the
-- transfer record are committed in one database transaction.
create or replace function public.gdj_transfer_gdj(
  p_recipient_wallet_number text,
  p_amount_gdj bigint,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_sender public.gdj_wallet_accounts%rowtype;
  v_recipient public.gdj_wallet_accounts%rowtype;
  v_existing public.gdj_wallet_transfers%rowtype;
  v_transfer_id uuid;
  v_amount_half bigint;
  v_fee_half bigint;
  v_available_half bigint;
  v_recipient_display_name text;
begin
  if v_user_id is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_recipient_wallet_number is null or char_length(btrim(p_recipient_wallet_number)) < 8 then
    raise exception 'Le numéro du portefeuille destinataire est invalide.';
  end if;
  if p_idempotency_key is null or char_length(btrim(p_idempotency_key)) not between 8 and 160 then
    raise exception 'La clé idempotente du transfert est obligatoire.';
  end if;
  if p_amount_gdj is null or p_amount_gdj < 10 then
    raise exception 'Le transfert minimum est de 10 GDJ.';
  end if;
  if p_amount_gdj > 4500000000000000 then
    raise exception 'Le montant du transfert dépasse la limite technique autorisée.';
  end if;

  select * into v_sender
  from public.gdj_wallet_accounts
  where user_id = v_user_id;
  if not found then
    raise exception 'Aucun portefeuille GDJ actif n’est associé à ce compte.';
  end if;

  select * into v_recipient
  from public.gdj_wallet_accounts
  where wallet_number = upper(btrim(p_recipient_wallet_number));
  if not found then
    raise exception 'Portefeuille destinataire introuvable ou indisponible.';
  end if;
  if v_sender.id = v_recipient.id then
    raise exception 'Un transfert GDJ vers soi-même est interdit.';
  end if;

  -- A completed request remains replayable even if an account is frozen later.
  select * into v_existing
  from public.gdj_wallet_transfers
  where idempotency_key = btrim(p_idempotency_key);

  if found then
    if v_existing.sender_account_id <> v_sender.id
      or v_existing.recipient_account_id <> v_recipient.id
      or v_existing.amount_half_gdj <> p_amount_gdj * 2 then
      raise exception 'Cette clé idempotente est déjà liée à un autre transfert.';
    end if;
    return jsonb_build_object(
      'transfer_id', v_existing.id,
      'status', 'completed',
      'amount_gdj', v_existing.amount_half_gdj / 2,
      'fee_gdj', v_existing.fee_half_gdj::numeric / 2,
      'total_debit_gdj', (v_existing.amount_half_gdj + v_existing.fee_half_gdj)::numeric / 2,
      'recipient_wallet_number', v_recipient.wallet_number,
      'replayed', true
    );
  end if;

  -- A deterministic lock order prevents deadlocks for simultaneous opposite transfers.
  perform 1
  from public.gdj_wallet_accounts a
  where a.id in (v_sender.id, v_recipient.id)
  order by a.id
  for update;

  -- Refresh locked rows so a concurrent freeze cannot be bypassed by stale status values.
  select * into v_sender
  from public.gdj_wallet_accounts
  where id = v_sender.id;
  select * into v_recipient
  from public.gdj_wallet_accounts
  where id = v_recipient.id;

  if v_sender.status <> 'active' or v_recipient.status <> 'active' then
    raise exception 'Un des portefeuilles est temporairement indisponible.';
  end if;

  select nullif(btrim(p.display_name), '')
  into v_recipient_display_name
  from public.user_profiles p
  where p.user_id = v_recipient.user_id;

  if v_recipient_display_name is null then
    raise exception 'Le destinataire doit renseigner son nom de profil avant de recevoir un transfert.';
  end if;

  -- Recheck after acquiring account locks to serialize concurrent requests.
  select * into v_existing
  from public.gdj_wallet_transfers
  where idempotency_key = btrim(p_idempotency_key);

  if found then
    if v_existing.sender_account_id <> v_sender.id
      or v_existing.recipient_account_id <> v_recipient.id
      or v_existing.amount_half_gdj <> p_amount_gdj * 2 then
      raise exception 'Cette clé idempotente est déjà liée à un autre transfert.';
    end if;
    return jsonb_build_object(
      'transfer_id', v_existing.id,
      'status', 'completed',
      'amount_gdj', v_existing.amount_half_gdj / 2,
      'fee_gdj', v_existing.fee_half_gdj::numeric / 2,
      'total_debit_gdj', (v_existing.amount_half_gdj + v_existing.fee_half_gdj)::numeric / 2,
      'recipient_wallet_number', v_recipient.wallet_number,
      'replayed', true
    );
  end if;

  v_amount_half := p_amount_gdj * 2;
  v_fee_half := (p_amount_gdj / 10) * 3;

  select coalesce(sum(
    case
      when entry_kind in ('credit', 'transfer_in', 'release', 'restore') then amount_half_gdj
      when entry_kind in ('spend', 'reserve', 'transfer_out') then -amount_half_gdj
      else 0
    end
  ), 0)
  into v_available_half
  from public.gdj_wallet_ledger
  where wallet_account_id = v_sender.id;

  if v_available_half < v_amount_half + v_fee_half then
    raise exception 'Solde GDJ insuffisant pour le montant et les frais.';
  end if;

  insert into public.gdj_wallet_transfers (
    sender_account_id,
    recipient_account_id,
    amount_half_gdj,
    fee_half_gdj,
    idempotency_key,
    created_by
  )
  values (
    v_sender.id,
    v_recipient.id,
    v_amount_half,
    v_fee_half,
    btrim(p_idempotency_key),
    v_user_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_transfer_id;

  if v_transfer_id is null then
    select * into v_existing
    from public.gdj_wallet_transfers
    where idempotency_key = btrim(p_idempotency_key);
    if not found
      or v_existing.sender_account_id <> v_sender.id
      or v_existing.recipient_account_id <> v_recipient.id
      or v_existing.amount_half_gdj <> v_amount_half then
      raise exception 'Cette clé idempotente est déjà liée à un autre transfert.';
    end if;
    return jsonb_build_object(
      'transfer_id', v_existing.id,
      'status', 'completed',
      'amount_gdj', v_existing.amount_half_gdj / 2,
      'fee_gdj', v_existing.fee_half_gdj::numeric / 2,
      'total_debit_gdj', (v_existing.amount_half_gdj + v_existing.fee_half_gdj)::numeric / 2,
      'recipient_wallet_number', v_recipient.wallet_number,
      'replayed', true
    );
  end if;

  insert into public.gdj_wallet_ledger (
    wallet_account_id, operation_id, entry_kind, amount_half_gdj,
    transfer_id, transfer_amount_half_gdj, fee_half_gdj, metadata
  )
  values
  (
    v_sender.id, v_transfer_id, 'transfer_out', v_amount_half + v_fee_half,
    v_transfer_id, v_amount_half, v_fee_half,
    jsonb_build_object('recipient_wallet_number', v_recipient.wallet_number)
  ),
  (
    v_recipient.id, v_transfer_id, 'transfer_in', v_amount_half,
    v_transfer_id, null, null,
    jsonb_build_object('sender_wallet_number', v_sender.wallet_number)
  );

  return jsonb_build_object(
    'transfer_id', v_transfer_id,
    'status', 'completed',
    'amount_gdj', p_amount_gdj,
    'fee_gdj', v_fee_half::numeric / 2,
    'total_debit_gdj', (v_amount_half + v_fee_half)::numeric / 2,
    'recipient_wallet_number', v_recipient.wallet_number,
    'recipient_display_name', v_recipient_display_name,
    'replayed', false
  );
end;
$$;

alter table public.gdj_wallet_accounts enable row level security;
alter table public.gdj_wallet_transfers enable row level security;
alter table public.gdj_wallet_ledger enable row level security;

drop policy if exists gdj_wallet_accounts_select_own on public.gdj_wallet_accounts;
create policy gdj_wallet_accounts_select_own
on public.gdj_wallet_accounts for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists gdj_wallet_transfers_select_participant on public.gdj_wallet_transfers;
create policy gdj_wallet_transfers_select_participant
on public.gdj_wallet_transfers for select to authenticated
using (
  exists (
    select 1 from public.gdj_wallet_accounts a
    where a.id = sender_account_id and a.user_id = (select auth.uid())
  )
  or exists (
    select 1 from public.gdj_wallet_accounts a
    where a.id = recipient_account_id and a.user_id = (select auth.uid())
  )
);

drop policy if exists gdj_wallet_ledger_select_own on public.gdj_wallet_ledger;
create policy gdj_wallet_ledger_select_own
on public.gdj_wallet_ledger for select to authenticated
using (
  exists (
    select 1 from public.gdj_wallet_accounts a
    where a.id = wallet_account_id and a.user_id = (select auth.uid())
  )
);

revoke all on function public.gdj_wallet_reject_immutable_mutation() from public, anon, authenticated;
revoke all on function public.gdj_transfer_gdj(text, bigint, text) from public, anon;
grant execute on function public.gdj_transfer_gdj(text, bigint, text) to authenticated;

grant select on public.gdj_wallet_accounts, public.gdj_wallet_transfers, public.gdj_wallet_ledger to authenticated;
revoke insert, update, delete on public.gdj_wallet_accounts, public.gdj_wallet_transfers, public.gdj_wallet_ledger from authenticated;
grant all on public.gdj_wallet_accounts, public.gdj_wallet_transfers, public.gdj_wallet_ledger to service_role;

comment on table public.gdj_wallet_accounts is 'Comptes de portefeuille GDJ ; les comptes restent conservés après anonymisation du propriétaire.';
comment on table public.gdj_wallet_transfers is 'Transferts GDJ atomiques, idempotents et immuables entre deux portefeuilles.';
comment on table public.gdj_wallet_ledger is 'Registre financier GDJ append-only ; les montants sont stockés en demi-GDJ entiers.';
comment on function public.gdj_transfer_gdj(text, bigint, text) is 'Transfert GDJ atomique ; minimum 10 GDJ, frais de 1,5 GDJ par tranche complète de 10 GDJ.';
