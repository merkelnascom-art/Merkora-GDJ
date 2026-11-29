-- MerKora GDJ controlled credits.
-- Adds source-aware, idempotent credits. It does not integrate a payment provider
-- or automatically grant welcome/referral/subscription bonuses.

create table if not exists public.gdj_wallet_credits (
  id uuid primary key default gen_random_uuid(),
  wallet_account_id uuid not null references public.gdj_wallet_accounts(id) on delete restrict,
  amount_half_gdj bigint not null check (amount_half_gdj > 0 and amount_half_gdj % 2 = 0),
  credit_source text not null check (credit_source in (
    'welcome', 'purchased', 'promotional', 'subscription', 'referral', 'admin_adjustment'
  )),
  idempotency_key text not null unique
    check (char_length(btrim(idempotency_key)) between 8 and 160),
  external_reference text check (external_reference is null or char_length(external_reference) <= 200),
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists gdj_wallet_credits_account_created_idx
  on public.gdj_wallet_credits (wallet_account_id, created_at desc);

alter table public.gdj_wallet_ledger
  add column if not exists credit_id uuid references public.gdj_wallet_credits(id) on delete restrict,
  add column if not exists credit_source text;

create unique index if not exists gdj_wallet_ledger_credit_once_idx
  on public.gdj_wallet_ledger (credit_id)
  where credit_id is not null;

alter table public.gdj_wallet_ledger
  drop constraint if exists gdj_wallet_ledger_credit_shape;
alter table public.gdj_wallet_ledger
  add constraint gdj_wallet_ledger_credit_shape check (
    (entry_kind = 'credit'
      and credit_id is not null
      and credit_source is not null
      and credit_source in ('welcome', 'purchased', 'promotional', 'subscription', 'referral', 'admin_adjustment'))
    or
    (entry_kind <> 'credit' and credit_id is null and credit_source is null)
  );

drop trigger if exists gdj_wallet_credits_immutable on public.gdj_wallet_credits;
create trigger gdj_wallet_credits_immutable
before update or delete on public.gdj_wallet_credits
for each row execute function public.gdj_wallet_reject_immutable_mutation();

alter table public.gdj_wallet_credits enable row level security;

drop policy if exists gdj_wallet_credits_select_own on public.gdj_wallet_credits;
create policy gdj_wallet_credits_select_own
on public.gdj_wallet_credits for select to authenticated
using (
  exists (
    select 1 from public.gdj_wallet_accounts a
    where a.id = wallet_account_id and a.user_id = (select auth.uid())
  )
);

revoke insert, update, delete on public.gdj_wallet_credits from authenticated;
grant select on public.gdj_wallet_credits to authenticated;
grant all on public.gdj_wallet_credits to service_role;

create unique index if not exists gdj_wallet_credits_purchased_reference_once_idx
  on public.gdj_wallet_credits (external_reference)
  where credit_source = 'purchased' and external_reference is not null;

create unique index if not exists gdj_wallet_credits_welcome_once_idx
  on public.gdj_wallet_credits (wallet_account_id)
  where credit_source = 'welcome';

create unique index if not exists gdj_wallet_credits_subscription_event_once_idx
  on public.gdj_wallet_credits (wallet_account_id, external_reference)
  where credit_source = 'subscription' and external_reference is not null;

create or replace function public.gdj_wallet_credit(
  p_wallet_number text,
  p_amount_gdj bigint,
  p_credit_source text,
  p_idempotency_key text,
  p_reason text,
  p_external_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(auth.role(), '');
  v_user_id uuid := auth.uid();
  v_account public.gdj_wallet_accounts%rowtype;
  v_existing public.gdj_wallet_credits%rowtype;
  v_credit_id uuid;
  v_amount_half bigint;
  v_reason text := nullif(btrim(p_reason), '');
  v_external_reference text := nullif(btrim(p_external_reference), '');
begin
  if v_role <> 'service_role'
    and (v_user_id is null or not public.is_merkora_admin()) then
    raise exception 'Accès administrateur requis.' using errcode = '42501';
  end if;
  if p_wallet_number is null or char_length(btrim(p_wallet_number)) < 8 then
    raise exception 'Le numéro du portefeuille est invalide.';
  end if;
  if p_amount_gdj is null or p_amount_gdj < 1 or p_amount_gdj > 4500000000000000 then
    raise exception 'Le montant du crédit GDJ est invalide.';
  end if;
  if p_credit_source is null or p_credit_source not in ('welcome', 'purchased', 'promotional', 'subscription', 'referral', 'admin_adjustment') then
    raise exception 'L’origine du crédit GDJ est invalide.';
  end if;
  if p_credit_source = 'referral' then
    raise exception 'Les crédits de parrainage restent désactivés tant que leur montant officiel n’est pas confirmé.';
  end if;
  if p_credit_source = 'welcome' and p_amount_gdj <> 2000 then
    raise exception 'Le bonus de bienvenue doit être exactement de 2 000 GDJ.';
  end if;
  if p_credit_source = 'purchased' and (p_amount_gdj < 1000 or p_amount_gdj % 4 <> 0) then
    raise exception 'Une recharge doit représenter au moins 250 FCFA et respecter 4 GDJ par FCFA.';
  end if;
  if p_idempotency_key is null or char_length(btrim(p_idempotency_key)) not between 8 and 160 then
    raise exception 'Une clé idempotente valide est obligatoire.';
  end if;
  if v_reason is null or char_length(v_reason) > 500 then
    raise exception 'Un motif de crédit de 5 à 500 caractères est obligatoire.';
  end if;
  if v_external_reference is not null and char_length(v_external_reference) > 200 then
    raise exception 'La référence externe est trop longue.';
  end if;
  if p_credit_source = 'purchased' and v_external_reference is null then
    raise exception 'Une référence de paiement vérifié est obligatoire pour créditer une recharge.';
  end if;
  if p_credit_source = 'subscription' and v_external_reference is null then
    raise exception 'Une référence d''événement d''abonnement est obligatoire.';
  end if;

  select * into v_account
  from public.gdj_wallet_accounts
  where wallet_number = upper(btrim(p_wallet_number));
  if not found then
    raise exception 'Portefeuille GDJ introuvable.';
  end if;

  select * into v_existing
  from public.gdj_wallet_credits
  where idempotency_key = btrim(p_idempotency_key);
  if found then
    if v_existing.wallet_account_id <> v_account.id
      or v_existing.amount_half_gdj <> p_amount_gdj * 2
      or v_existing.credit_source <> p_credit_source
      or v_existing.reason <> v_reason
      or v_existing.external_reference is distinct from v_external_reference then
      raise exception 'Cette clé idempotente est déjà liée à un autre crédit GDJ.';
    end if;
    return jsonb_build_object(
      'credit_id', v_existing.id,
      'wallet_number', v_account.wallet_number,
      'amount_gdj', v_existing.amount_half_gdj / 2,
      'credit_source', v_existing.credit_source,
      'status', 'credited',
      'replayed', true
    );
  end if;

  perform 1
  from public.gdj_wallet_accounts a
  where a.id = v_account.id
  for update;

  select * into v_account
  from public.gdj_wallet_accounts
  where id = v_account.id;

  if v_account.status <> 'active' then
    raise exception 'Ce portefeuille est temporairement indisponible.';
  end if;

  v_amount_half := p_amount_gdj * 2;

  insert into public.gdj_wallet_credits (
    wallet_account_id, amount_half_gdj, credit_source, idempotency_key,
    external_reference, reason, created_by
  )
  values (
    v_account.id, v_amount_half, p_credit_source, btrim(p_idempotency_key),
    v_external_reference, v_reason, v_user_id
  )
  on conflict do nothing
  returning id into v_credit_id;

  if v_credit_id is null then
    select * into v_existing
    from public.gdj_wallet_credits
    where idempotency_key = btrim(p_idempotency_key);

    if not found then
      if p_credit_source = 'purchased'
        and exists (
          select 1 from public.gdj_wallet_credits
          where credit_source = 'purchased'
            and external_reference = v_external_reference
        ) then
        raise exception 'Cette référence de paiement a déjà été créditée.';
      end if;
      if p_credit_source = 'welcome'
        and exists (
          select 1 from public.gdj_wallet_credits
          where wallet_account_id = v_account.id and credit_source = 'welcome'
        ) then
        raise exception 'Le bonus de bienvenue a déjà été attribué à ce portefeuille.';
      end if;
      if p_credit_source = 'subscription'
        and exists (
          select 1 from public.gdj_wallet_credits
          where wallet_account_id = v_account.id
            and credit_source = 'subscription'
            and external_reference = v_external_reference
        ) then
        raise exception 'Ce bonus a déjà été attribué pour cet événement d''abonnement.';
      end if;
      raise exception 'Cette clé idempotente est déjà utilisée par une autre opération GDJ.';
    end if;

    if v_existing.wallet_account_id <> v_account.id
      or v_existing.amount_half_gdj <> v_amount_half
      or v_existing.credit_source <> p_credit_source
      or v_existing.reason <> v_reason
      or v_existing.external_reference is distinct from v_external_reference then
      raise exception 'Cette clé idempotente est déjà liée à un autre crédit GDJ.';
    end if;
    return jsonb_build_object(
      'credit_id', v_existing.id,
      'wallet_number', v_account.wallet_number,
      'amount_gdj', v_existing.amount_half_gdj / 2,
      'credit_source', v_existing.credit_source,
      'status', 'credited',
      'replayed', true
    );
  end if;

  insert into public.gdj_wallet_ledger (
    wallet_account_id, operation_id, entry_kind, amount_half_gdj,
    credit_id, credit_source, metadata
  )
  values (
    v_account.id, v_credit_id, 'credit', v_amount_half,
    v_credit_id, p_credit_source,
    jsonb_build_object('reason', v_reason, 'external_reference', v_external_reference)
  );

  return jsonb_build_object(
    'credit_id', v_credit_id,
    'wallet_number', v_account.wallet_number,
    'amount_gdj', p_amount_gdj,
    'credit_source', p_credit_source,
    'status', 'credited',
    'replayed', false
  );
end;
$$;

revoke all on function public.gdj_wallet_credit(text, bigint, text, text, text, text) from public, anon;
grant execute on function public.gdj_wallet_credit(text, bigint, text, text, text, text) to authenticated, service_role;

-- Extend the wallet summary with lifetime credited totals by source.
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
  v_credits_by_source jsonb;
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

  select coalesce(jsonb_object_agg(source, amount_gdj), '{}'::jsonb)
  into v_credits_by_source
  from (
    select credit_source as source, sum(amount_half_gdj)::numeric / 2 as amount_gdj
    from public.gdj_wallet_credits
    where wallet_account_id = v_account.id
    group by credit_source
  ) totals;

  select coalesce(jsonb_agg(to_jsonb(recent) order by recent.created_at desc, recent.id desc), '[]'::jsonb)
  into v_recent_entries
  from (
    select
      id, operation_id, entry_kind, amount_half_gdj, reservation_id,
      transfer_id, transfer_amount_half_gdj, fee_half_gdj,
      reverses_entry_id, credit_source, metadata, created_at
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
    'credited_by_source', v_credits_by_source,
    'recent_entries', v_recent_entries
  );
end;
$$;

revoke all on function public.gdj_get_wallet_summary() from public, anon;
grant execute on function public.gdj_get_wallet_summary() to authenticated;

-- Administrator-only read paths for credit control and audit.
create or replace function public.gdj_admin_recent_wallet_credits()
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

  select coalesce(jsonb_agg(to_jsonb(recent) order by recent.created_at desc), '[]'::jsonb)
  into v_rows
  from (
    select
      c.id,
      a.wallet_number,
      p.display_name,
      c.amount_half_gdj::numeric / 2 as amount_gdj,
      c.credit_source,
      c.external_reference,
      c.reason,
      c.created_at
    from public.gdj_wallet_credits c
    join public.gdj_wallet_accounts a on a.id = c.wallet_account_id
    left join public.user_profiles p on p.user_id = a.user_id
    order by c.created_at desc
    limit 50
  ) recent;

  return v_rows;
end;
$$;

revoke all on function public.gdj_admin_recent_wallet_credits() from public, anon;
grant execute on function public.gdj_admin_recent_wallet_credits() to authenticated;

comment on table public.gdj_wallet_credits is 'Crédits GDJ autorisés, idempotents et classés par origine.';
comment on function public.gdj_wallet_credit(text, bigint, text, text, text, text) is 'Crée un crédit GDJ après autorisation administrateur ou service_role ; ne valide pas lui-même un paiement externe.';
