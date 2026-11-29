-- MerKora GDJ welcome and referral rewards.
-- Welcome: 2,000 GDJ on wallet creation.
-- Referral: 1,000 GDJ for the referred account and 1,000 GDJ for the referrer.
-- Both referral credits are free promotional credits; no wallet debit is performed.
-- All grants are atomic, idempotent and recorded as immutable wallet credits/ledger entries.

create table if not exists public.gdj_referral_codes (
  user_id uuid primary key references auth.users(id) on delete restrict,
  code text not null unique check (code ~ '^[A-Z0-9]{8,16}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.gdj_referral_relationships (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null references auth.users(id) on delete restrict,
  referred_user_id uuid not null unique references auth.users(id) on delete restrict,
  referral_code text not null references public.gdj_referral_codes(code) on update restrict on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'awarded', 'rejected')),
  created_at timestamptz not null default now(),
  awarded_at timestamptz,
  constraint gdj_referral_not_self check (referrer_user_id <> referred_user_id)
);

create index if not exists gdj_referral_relationships_referrer_idx
  on public.gdj_referral_relationships (referrer_user_id, created_at desc);

create table if not exists public.gdj_referral_rewards (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null references public.gdj_referral_relationships(id) on delete restrict,
  recipient_user_id uuid not null references auth.users(id) on delete restrict,
  recipient_role text not null check (recipient_role in ('referrer', 'referred')),
  wallet_credit_id uuid not null unique references public.gdj_wallet_credits(id) on delete restrict,
  amount_gdj integer not null default 1000 check (amount_gdj = 1000),
  created_at timestamptz not null default now(),
  unique (relationship_id, recipient_role),
  unique (relationship_id, recipient_user_id)
);

create unique index if not exists gdj_wallet_credits_referral_once_idx
  on public.gdj_wallet_credits (wallet_account_id, external_reference)
  where credit_source = 'referral' and external_reference is not null;

alter table public.gdj_referral_codes enable row level security;
alter table public.gdj_referral_relationships enable row level security;
alter table public.gdj_referral_rewards enable row level security;

revoke all on public.gdj_referral_codes, public.gdj_referral_relationships, public.gdj_referral_rewards from anon, authenticated;
grant select on public.gdj_referral_codes, public.gdj_referral_relationships, public.gdj_referral_rewards to authenticated;
grant all on public.gdj_referral_codes, public.gdj_referral_relationships, public.gdj_referral_rewards to service_role;

drop policy if exists gdj_referral_codes_read_own on public.gdj_referral_codes;
create policy gdj_referral_codes_read_own on public.gdj_referral_codes
for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists gdj_referral_relationships_read_related on public.gdj_referral_relationships;
create policy gdj_referral_relationships_read_related on public.gdj_referral_relationships
for select to authenticated using (
  referrer_user_id = (select auth.uid()) or referred_user_id = (select auth.uid())
);

drop policy if exists gdj_referral_rewards_read_own on public.gdj_referral_rewards;
create policy gdj_referral_rewards_read_own on public.gdj_referral_rewards
for select to authenticated using (
  recipient_user_id = (select auth.uid()) or public.is_merkora_admin()
);

create or replace function public.gdj_wallet_credit_system(
  p_wallet_account_id uuid,
  p_amount_gdj bigint,
  p_credit_source text,
  p_idempotency_key text,
  p_external_reference text,
  p_reason text,
  p_created_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_credit_id uuid;
  v_existing public.gdj_wallet_credits%rowtype;
  v_amount_half bigint;
begin
  if p_wallet_account_id is null or p_amount_gdj is null or p_amount_gdj < 1
    or p_credit_source not in ('welcome', 'referral') then
    raise exception 'Paramètres de crédit système invalides.';
  end if;
  if (p_credit_source = 'welcome' and p_amount_gdj <> 2000)
    or (p_credit_source = 'referral' and p_amount_gdj <> 1000) then
    raise exception 'Le montant de ce crédit promotionnel ne correspond pas au tarif officiel.';
  end if;
  if p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 8 and 160
    or p_reason is null or length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'Clé idempotente ou motif de crédit invalide.';
  end if;
  v_amount_half := p_amount_gdj * 2;

  insert into public.gdj_wallet_credits (
    wallet_account_id, amount_half_gdj, credit_source, idempotency_key,
    external_reference, reason, created_by
  ) values (
    p_wallet_account_id, v_amount_half, p_credit_source, btrim(p_idempotency_key),
    nullif(btrim(p_external_reference), ''), btrim(p_reason), p_created_by
  )
  on conflict do nothing
  returning id into v_credit_id;

  if v_credit_id is null then
    select * into v_existing
    from public.gdj_wallet_credits
    where idempotency_key = btrim(p_idempotency_key)
       or (credit_source = p_credit_source
         and wallet_account_id = p_wallet_account_id
         and external_reference is not distinct from nullif(btrim(p_external_reference), ''))
    limit 1;
    if not found
      or v_existing.wallet_account_id <> p_wallet_account_id
      or v_existing.amount_half_gdj <> v_amount_half
      or v_existing.credit_source <> p_credit_source
      or v_existing.external_reference is distinct from nullif(btrim(p_external_reference), '') then
      raise exception 'Le crédit promotionnel existe déjà avec des paramètres différents.';
    end if;
    return v_existing.id;
  end if;

  insert into public.gdj_wallet_ledger (
    wallet_account_id, operation_id, entry_kind, amount_half_gdj,
    credit_id, credit_source, metadata
  ) values (
    p_wallet_account_id, v_credit_id, 'credit', v_amount_half,
    v_credit_id, p_credit_source,
    jsonb_build_object(
      'kind', p_credit_source,
      'reason', btrim(p_reason),
      'external_reference', nullif(btrim(p_external_reference), '')
    )
  );

  return v_credit_id;
end;
$$;

revoke all on function public.gdj_wallet_credit_system(uuid, bigint, text, text, text, text, uuid)
  from public, anon, authenticated;

create or replace function public.gdj_wallet_award_welcome_on_wallet_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null then
    perform public.gdj_wallet_credit_system(
      new.id, 2000, 'welcome', 'welcome:' || new.id::text,
      null, 'Bonus de bienvenue MerKora GDJ : 2 000 GDJ offerts à la création du compte.',
      new.user_id
    );
  end if;
  return new;
end;
$$;

revoke all on function public.gdj_wallet_award_welcome_on_wallet_created() from public, anon, authenticated;
drop trigger if exists gdj_wallet_welcome_credit_on_create on public.gdj_wallet_accounts;
create trigger gdj_wallet_welcome_credit_on_create
after insert on public.gdj_wallet_accounts
for each row execute function public.gdj_wallet_award_welcome_on_wallet_created();

create or replace function public.gdj_get_or_create_referral_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_code text;
  v_candidate text;
  v_attempt integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  select code into v_code from public.gdj_referral_codes where user_id = v_user_id;
  if found then return v_code; end if;

  while v_attempt < 10 loop
    v_attempt := v_attempt + 1;
    v_candidate := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    insert into public.gdj_referral_codes (user_id, code)
    values (v_user_id, v_candidate)
    on conflict do nothing
    returning code into v_code;
    if v_code is not null then return v_code; end if;
    select code into v_code from public.gdj_referral_codes where user_id = v_user_id;
    if found then return v_code; end if;
  end loop;
  raise exception 'Impossible de créer un code de parrainage unique.';
end;
$$;

revoke all on function public.gdj_get_or_create_referral_code() from public, anon;
grant execute on function public.gdj_get_or_create_referral_code() to authenticated;

create or replace function public.gdj_award_referral_rewards(p_relationship_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_relationship public.gdj_referral_relationships%rowtype;
  v_referrer_wallet public.gdj_wallet_accounts%rowtype;
  v_referred_wallet public.gdj_wallet_accounts%rowtype;
  v_referrer_credit uuid;
  v_referred_credit uuid;
begin
  select * into v_relationship
  from public.gdj_referral_relationships
  where id = p_relationship_id
  for update;
  if not found then raise exception 'Parrainage introuvable.'; end if;
  if v_relationship.status = 'awarded' then
    return jsonb_build_object('status', 'already_awarded', 'referrer_bonus_gdj', 1000, 'referred_bonus_gdj', 1000);
  end if;

  select * into v_referrer_wallet from public.gdj_wallet_accounts
  where user_id = v_relationship.referrer_user_id and status = 'active';
  select * into v_referred_wallet from public.gdj_wallet_accounts
  where user_id = v_relationship.referred_user_id and status = 'active';
  if not found or v_referrer_wallet.id is null or v_referred_wallet.id is null then
    return jsonb_build_object('status', 'pending_wallet');
  end if;

  perform 1 from public.gdj_wallet_accounts
  where id in (v_referrer_wallet.id, v_referred_wallet.id)
  order by id for update;

  v_referrer_credit := public.gdj_wallet_credit_system(
    v_referrer_wallet.id, 1000, 'referral',
    'referral:' || v_relationship.id::text || ':referrer',
    v_relationship.id::text,
    'Bonus de parrainage MerKora GDJ : 1 000 GDJ pour le parrain, sans prélèvement.',
    v_relationship.referred_user_id
  );
  v_referred_credit := public.gdj_wallet_credit_system(
    v_referred_wallet.id, 1000, 'referral',
    'referral:' || v_relationship.id::text || ':referred',
    v_relationship.id::text,
    'Bonus de parrainage MerKora GDJ : 1 000 GDJ pour le filleul, sans prélèvement.',
    v_relationship.referred_user_id
  );

  insert into public.gdj_referral_rewards (
    relationship_id, recipient_user_id, recipient_role, wallet_credit_id, amount_gdj
  ) values
    (v_relationship.id, v_relationship.referrer_user_id, 'referrer', v_referrer_credit, 1000),
    (v_relationship.id, v_relationship.referred_user_id, 'referred', v_referred_credit, 1000)
  on conflict (relationship_id, recipient_role) do nothing;

  update public.gdj_referral_relationships
  set status = 'awarded', awarded_at = now()
  where id = v_relationship.id;

  return jsonb_build_object(
    'status', 'awarded',
    'referrer_bonus_gdj', 1000,
    'referred_bonus_gdj', 1000,
    'debit_gdj', 0
  );
end;
$$;

revoke all on function public.gdj_award_referral_rewards(uuid) from public, anon, authenticated;

create or replace function public.gdj_apply_referral_code(p_referral_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_referrer_user_id uuid;
  v_relationship public.gdj_referral_relationships%rowtype;
  v_email_confirmed_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_referral_code is null or length(btrim(p_referral_code)) not between 8 and 16 then
    raise exception 'Code de parrainage invalide.';
  end if;

  select user_id into v_referrer_user_id
  from public.gdj_referral_codes
  where code = upper(btrim(p_referral_code));
  if not found then raise exception 'Ce code de parrainage est introuvable.'; end if;
  if v_referrer_user_id = v_user_id then raise exception 'Tu ne peux pas utiliser ton propre code de parrainage.'; end if;

  select * into v_relationship
  from public.gdj_referral_relationships
  where referred_user_id = v_user_id
  for update;
  if found then
    if v_relationship.referrer_user_id <> v_referrer_user_id then
      raise exception 'Un autre code de parrainage est déjà associé à ce compte.';
    end if;
    if v_relationship.status = 'awarded' then
      return jsonb_build_object('status', 'already_awarded', 'referrer_bonus_gdj', 1000, 'referred_bonus_gdj', 1000, 'debit_gdj', 0);
    end if;
  else
    insert into public.gdj_referral_relationships (
      referrer_user_id, referred_user_id, referral_code, status
    ) values (
      v_referrer_user_id, v_user_id, upper(btrim(p_referral_code)), 'pending'
    ) returning * into v_relationship;
  end if;

  select email_confirmed_at into v_email_confirmed_at
  from auth.users where id = v_user_id;
  if v_email_confirmed_at is null then
    return jsonb_build_object('status', 'pending_email_confirmation', 'referrer_bonus_gdj', 0, 'referred_bonus_gdj', 0, 'debit_gdj', 0);
  end if;

  return public.gdj_award_referral_rewards(v_relationship.id);
end;
$$;

revoke all on function public.gdj_apply_referral_code(text) from public, anon;
grant execute on function public.gdj_apply_referral_code(text) to authenticated;

comment on table public.gdj_referral_relationships is 'Un seul parrain par compte filleul ; récompense accordée après vérification de l’adresse e-mail.';
comment on table public.gdj_referral_rewards is 'Crédits de parrainage de 1 000 GDJ pour le parrain et 1 000 GDJ pour le filleul, sans débit.';
