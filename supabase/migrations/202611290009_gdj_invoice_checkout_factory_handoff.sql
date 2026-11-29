-- MerKora GDJ invoice checkout and hybrid factory handoff.
-- Additive migration. Review and test in a disposable/local Supabase project before applying.
-- This file is committed to the feature branch only; it has NOT been applied to the connected project.

-- 1) Existing FCFA invoices remain on their historical payment path.
-- Only invoices created by the new accepted-PCTD-quote RPC are GDJ-payable.
alter table public.client_invoices
  add column if not exists gdj_payment_enabled boolean not null default false,
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists paid_at timestamptz;

alter table public.client_invoices
  drop constraint if exists client_invoices_payment_status_check;
alter table public.client_invoices
  add constraint client_invoices_payment_status_check
  check (payment_status in ('unpaid', 'paid', 'void'));

create sequence if not exists public.gdj_invoice_number_seq;

create table if not exists public.gdj_invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null unique references public.client_invoices(id) on delete restrict,
  client_user_id uuid not null references auth.users(id) on delete restrict,
  wallet_account_id uuid not null references public.gdj_wallet_accounts(id) on delete restrict,
  ledger_entry_id uuid not null unique references public.gdj_wallet_ledger(id) on delete restrict,
  operation_id uuid not null unique,
  payment_reference text not null unique
    check (char_length(payment_reference) between 8 and 80),
  amount_xof bigint not null check (amount_xof > 0),
  amount_gdj bigint not null check (amount_gdj = amount_xof * 4),
  status text not null default 'paid' check (status = 'paid'),
  created_at timestamptz not null default now()
);

create index if not exists gdj_invoice_payments_client_created_idx
  on public.gdj_invoice_payments (client_user_id, created_at desc);

alter table public.gdj_invoice_payments
  add column if not exists line_count integer not null default 0
  check (line_count >= 0);

create table if not exists public.gdj_invoice_payment_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_payment_id uuid not null references public.gdj_invoice_payments(id) on delete restrict,
  line_index integer not null check (line_index >= 1),
  quote_line_id text not null check (length(btrim(quote_line_id)) between 1 and 160),
  label text not null check (length(btrim(label)) between 1 and 300),
  tariff_rule_id text not null check (length(btrim(tariff_rule_id)) between 1 and 160),
  ledger_entry_id uuid not null unique references public.gdj_wallet_ledger(id) on delete restrict,
  operation_id uuid not null unique,
  payment_reference text not null unique,
  amount_xof bigint not null check (amount_xof > 0),
  amount_gdj bigint not null check (amount_gdj = amount_xof * 4),
  created_at timestamptz not null default now(),
  unique (invoice_payment_id, line_index),
  unique (invoice_payment_id, quote_line_id)
);

create index if not exists gdj_invoice_payment_lines_payment_idx
  on public.gdj_invoice_payment_lines (invoice_payment_id, line_index);

alter table public.gdj_invoice_payment_lines enable row level security;
revoke all on public.gdj_invoice_payment_lines from anon, authenticated;
grant select on public.gdj_invoice_payment_lines to authenticated;
grant all on public.gdj_invoice_payment_lines to service_role;

drop policy if exists gdj_invoice_payment_lines_select_own on public.gdj_invoice_payment_lines;
create policy gdj_invoice_payment_lines_select_own
on public.gdj_invoice_payment_lines for select to authenticated
using (
  exists (
    select 1 from public.gdj_invoice_payments p
    where p.id = invoice_payment_id
      and (p.client_user_id = (select auth.uid()) or public.is_merkora_admin())
  )
);


alter table public.gdj_invoice_payments enable row level security;
revoke all on public.gdj_invoice_payments from anon, authenticated;
grant select on public.gdj_invoice_payments to authenticated;
grant all on public.gdj_invoice_payments to service_role;

drop policy if exists gdj_invoice_payments_select_own on public.gdj_invoice_payments;
create policy gdj_invoice_payments_select_own
on public.gdj_invoice_payments for select to authenticated
using (client_user_id = (select auth.uid()) or public.is_merkora_admin());

-- Durable outbox: payment confirmation and factory handoff are separate facts.
-- A worker may claim this row only after checking the exact approved plan,
-- scope digest, client consent, project ownership and execution authorization.
create table if not exists public.gdj_factory_handoff_outbox (
  id uuid primary key default gen_random_uuid(),
  invoice_payment_id uuid not null unique
    references public.gdj_invoice_payments(id) on delete restrict,
  invoice_id uuid not null references public.client_invoices(id) on delete restrict,
  client_user_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending', 'queued', 'awaiting_prerequisites', 'failed', 'completed')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text check (last_error is null or char_length(last_error) <= 1000),
  factory_job_id uuid,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

alter table public.gdj_factory_handoff_outbox enable row level security;
revoke all on public.gdj_factory_handoff_outbox from anon, authenticated;
grant select on public.gdj_factory_handoff_outbox to authenticated;
grant all on public.gdj_factory_handoff_outbox to service_role;

drop policy if exists gdj_factory_handoff_select_own on public.gdj_factory_handoff_outbox;
create policy gdj_factory_handoff_select_own
on public.gdj_factory_handoff_outbox for select to authenticated
using (client_user_id = (select auth.uid()) or public.is_merkora_admin());

-- Contractual history is append-only. Corrections create a new version/decision.
create or replace function public.pctd_reject_quote_history_mutation()
returns trigger language plpgsql set search_path = ''
as $pctd_history$
begin
  raise exception 'L’historique des devis et des décisions client est immuable. Créez une nouvelle version ou une nouvelle décision.';
end;
$pctd_history$;

revoke all on function public.pctd_reject_quote_history_mutation() from public, anon, authenticated;

drop trigger if exists client_quote_versions_append_only on public.client_quote_versions;
create trigger client_quote_versions_append_only
before update or delete on public.client_quote_versions
for each row execute function public.pctd_reject_quote_history_mutation();

drop trigger if exists client_quote_decisions_append_only on public.client_quote_decisions;
create trigger client_quote_decisions_append_only
before update or delete on public.client_quote_decisions
for each row execute function public.pctd_reject_quote_history_mutation();

create or replace function public.pctd_create_invoice_from_accepted_quote(
  p_quote_version_id uuid,
  p_due_date date default (current_date + 15),
  p_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := auth.uid();
  v_version public.client_quote_versions%rowtype;
  v_quote jsonb;
  v_total_xof bigint;
  v_total_gdj bigint;
  v_invoice public.client_invoices%rowtype;
  v_invoice_number text;
begin
  if v_admin_id is null or not public.is_merkora_admin() then
    raise exception 'Accès administrateur requis.' using errcode = '42501';
  end if;
  if p_quote_version_id is null then
    raise exception 'La version du devis est obligatoire.';
  end if;

  select * into v_version
  from public.client_quote_versions
  where id = p_quote_version_id
  for update;
  if not found or v_version.published_at is null or v_version.valid_until < current_date then
    raise exception 'Le devis publié est introuvable ou expiré.';
  end if;
  perform 1 from public.client_quotes q
  where q.id = v_version.quote_id and q.client_user_id = v_version.client_user_id
  for update;
  if not found then raise exception 'Le groupe de devis est introuvable.'; end if;
  if not exists (
    select 1 from public.client_quote_decisions d
    where d.quote_version_id = v_version.id
      and d.client_user_id = v_version.client_user_id
      and d.decision = 'accepted'
  ) then
    raise exception 'Le client doit accepter exactement cette version du devis.';
  end if;
  if exists (
    select 1 from public.client_quote_versions newer
    where newer.quote_id = v_version.quote_id
      and newer.client_user_id = v_version.client_user_id
      and newer.published_at is not null
      and newer.version_number > v_version.version_number
  ) then
    raise exception 'Une version plus récente du devis doit être acceptée.';
  end if;

  select * into v_invoice
  from public.client_invoices
  where quote_version_id = v_version.id;
  if found then
    return jsonb_build_object('status', 'already_created', 'invoice_id', v_invoice.id,
      'invoice_number', v_invoice.invoice_number, 'total_xof', v_invoice.total_amount,
      'total_gdj', v_invoice.total_amount * 4);
  end if;

  v_quote := coalesce(v_version.snapshot -> 'quote', v_version.snapshot);
  if coalesce((v_quote ->> 'customerCanAccept')::boolean, false) is not true then
    raise exception 'Le PCTD n’a pas autorisé la facturation de cette proposition.';
  end if;
  v_total_xof := nullif(v_quote ->> 'customerTotalXof', '')::bigint;
  v_total_gdj := nullif(v_quote ->> 'customerTotalGdj', '')::bigint;
  if v_total_xof is null or v_total_gdj is null
    or v_total_xof <= 0 or v_total_gdj <> v_total_xof * 4
    or v_version.total_amount <> v_total_xof then
    raise exception 'Le total FCFA/GDJ du snapshot PCTD est incohérent.';
  end if;

  v_invoice_number := 'MK-' || to_char(now(), 'YYYYMMDD') || '-' ||
    lpad(nextval('public.gdj_invoice_number_seq')::text, 6, '0');

  insert into public.client_invoices (
    quote_version_id, client_user_id, invoice_number, description,
    currency, total_amount, due_date, created_by,
    gdj_payment_enabled, payment_status
  ) values (
    v_version.id, v_version.client_user_id, v_invoice_number,
    coalesce(nullif(btrim(p_description), ''), 'Projet MerKora'),
    'XOF', v_total_xof, p_due_date, v_admin_id, true, 'unpaid'
  ) returning * into v_invoice;

  return jsonb_build_object('status', 'created', 'invoice_id', v_invoice.id,
    'invoice_number', v_invoice.invoice_number, 'total_xof', v_total_xof,
    'total_gdj', v_total_gdj, 'payment_status', 'unpaid');
end;
$$;

revoke all on function public.pctd_create_invoice_from_accepted_quote(uuid, date, text) from public, anon;
grant execute on function public.pctd_create_invoice_from_accepted_quote(uuid, date, text) to authenticated;

-- Client acceptance and invoice creation are one transaction. The accepted
-- version is immutable; an existing accepted decision is replay-safe.
create or replace function public.pctd_accept_quote_and_create_invoice(
  p_quote_version_id uuid,
  p_message text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_version public.client_quote_versions%rowtype;
  v_decision public.client_quote_decisions%rowtype;
  v_invoice public.client_invoices%rowtype;
  v_quote jsonb;
  v_total_xof bigint;
  v_total_gdj bigint;
  v_invoice_number text;
  v_decision_exists boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_quote_version_id is null or char_length(coalesce(p_message, '')) > 2000 then
    raise exception 'Version de devis ou commentaire invalide.';
  end if;

  select * into v_version
  from public.client_quote_versions
  where id = p_quote_version_id and client_user_id = v_user_id
  for update;
  if not found or v_version.published_at is null or v_version.valid_until < current_date then
    raise exception 'Ce devis est introuvable, non publié ou expiré.';
  end if;
  perform 1 from public.client_quotes q
  where q.id = v_version.quote_id and q.client_user_id = v_user_id
  for update;
  if not found then raise exception 'Le groupe de devis est introuvable.'; end if;
  if exists (
    select 1 from public.client_quote_versions newer
    where newer.quote_id = v_version.quote_id
      and newer.client_user_id = v_user_id
      and newer.published_at is not null
      and newer.version_number > v_version.version_number
  ) then
    raise exception 'Une version plus récente du devis est disponible.';
  end if;

  select * into v_decision
  from public.client_quote_decisions
  where quote_version_id = v_version.id and client_user_id = v_user_id
  limit 1;
  v_decision_exists := found;
  if v_decision_exists and v_decision.decision <> 'accepted' then
    raise exception 'Une réponse existe déjà pour cette version. Attendez une nouvelle version du devis.';
  end if;

  select * into v_invoice
  from public.client_invoices
  where quote_version_id = v_version.id;
  if found then
    return jsonb_build_object('status', 'already_created', 'invoice_id', v_invoice.id,
      'invoice_number', v_invoice.invoice_number, 'total_xof', v_invoice.total_amount,
      'total_gdj', v_invoice.total_amount * 4, 'payment_status', v_invoice.payment_status);
  end if;

  v_quote := coalesce(v_version.snapshot -> 'quote', v_version.snapshot);
  if coalesce((v_quote ->> 'customerCanAccept')::boolean, false) is not true then
    raise exception 'Le PCTD n’a pas autorisé l’acceptation de cette proposition.';
  end if;
  v_total_xof := nullif(v_quote ->> 'customerTotalXof', '')::bigint;
  v_total_gdj := nullif(v_quote ->> 'customerTotalGdj', '')::bigint;
  if v_total_xof is null or v_total_gdj is null
    or v_total_xof <= 0 or v_total_gdj <> v_total_xof * 4
    or v_version.total_amount <> v_total_xof then
    raise exception 'Le total FCFA/GDJ du snapshot PCTD est incohérent.';
  end if;

  if not v_decision_exists then
    insert into public.client_quote_decisions (
      quote_version_id, client_user_id, decision, message
    ) values (
      v_version.id, v_user_id, 'accepted', coalesce(p_message, '')
    );
  end if;

  v_invoice_number := 'MK-' || to_char(now(), 'YYYYMMDD') || '-' ||
    lpad(nextval('public.gdj_invoice_number_seq')::text, 6, '0');

  insert into public.client_invoices (
    quote_version_id, client_user_id, invoice_number, description,
    currency, total_amount, due_date, created_by,
    gdj_payment_enabled, payment_status
  ) values (
    v_version.id, v_user_id, v_invoice_number, 'Projet MerKora',
    'XOF', v_total_xof, current_date + 15, v_user_id, true, 'unpaid'
  ) returning * into v_invoice;

  return jsonb_build_object(
    'status', 'invoice_created',
    'decision', 'accepted',
    'invoice_id', v_invoice.id,
    'invoice_number', v_invoice.invoice_number,
    'total_xof', v_total_xof,
    'total_gdj', v_total_gdj,
    'payment_status', 'unpaid'
  );
end;
$$;

revoke all on function public.pctd_accept_quote_and_create_invoice(uuid, text) from public, anon;
grant execute on function public.pctd_accept_quote_and_create_invoice(uuid, text) to authenticated;

create or replace function public.gdj_pay_client_invoice(
  p_invoice_id uuid,
  p_operation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_invoice public.client_invoices%rowtype;
  v_wallet public.gdj_wallet_accounts%rowtype;
  v_existing public.gdj_invoice_payments%rowtype;
  v_total_xof bigint;
  v_total_gdj bigint;
  v_required_half bigint;
  v_available_half bigint;
  v_spend jsonb;
  v_ledger_entry_id uuid;
  v_payment_id uuid;
  v_line record;
  v_line_record jsonb;
  v_line_entries jsonb := '[]'::jsonb;
  v_line_index integer := 0;
  v_line_xof bigint;
  v_line_gdj bigint;
  v_line_spend jsonb;
  v_line_ledger_entry_id uuid;
  v_line_operation_id uuid;
  v_first_ledger_entry_id uuid;
  v_line_total_xof bigint := 0;
  v_line_total_gdj bigint := 0;
  v_payment_reference text;
  v_quote_snapshot jsonb;
  v_quote_total_xof bigint;
  v_quote_total_gdj bigint;
  v_request_id uuid;
  v_existing_launch public.client_project_launches%rowtype;
  v_handoff_status text;
  v_factory_job_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_invoice_id is null or p_operation_id is null then
    raise exception 'Facture et référence de transaction obligatoires.';
  end if;

  select * into v_invoice
  from public.client_invoices
  where id = p_invoice_id and client_user_id = v_user_id
  for update;
  if not found then raise exception 'Facture introuvable pour ce compte.'; end if;

  select * into v_existing from public.gdj_invoice_payments
  where operation_id = p_operation_id;
  if found then
    if v_existing.invoice_id <> v_invoice.id then
      raise exception 'Cette référence est déjà associée à une autre facture.';
    end if;
    select status, factory_job_id into v_handoff_status, v_factory_job_id
    from public.gdj_factory_handoff_outbox
    where invoice_payment_id = v_existing.id;
    return jsonb_build_object('status', 'already_paid', 'payment_reference', v_existing.payment_reference,
      'amount_gdj', v_existing.amount_gdj, 'amount_xof', v_existing.amount_xof,
      'payment_id', v_existing.id,
      'factory_handoff_status', coalesce(v_handoff_status, 'pending'),
      'factory_job_id', v_factory_job_id);
  end if;

  select * into v_existing from public.gdj_invoice_payments
  where invoice_id = v_invoice.id;
  if found then
    select status, factory_job_id into v_handoff_status, v_factory_job_id
    from public.gdj_factory_handoff_outbox
    where invoice_payment_id = v_existing.id;
    return jsonb_build_object('status', 'already_paid', 'payment_reference', v_existing.payment_reference,
      'amount_gdj', v_existing.amount_gdj, 'amount_xof', v_existing.amount_xof,
      'payment_id', v_existing.id,
      'factory_handoff_status', coalesce(v_handoff_status, 'pending'),
      'factory_job_id', v_factory_job_id);
  end if;

  if not v_invoice.gdj_payment_enabled or v_invoice.payment_status <> 'unpaid' then
    if v_invoice.payment_status = 'paid' then
      return jsonb_build_object('status', 'already_paid');
    end if;
    raise exception 'Cette facture n’est pas payable en GDJ.';
  end if;

  if not exists (
    select 1
    from public.client_quote_versions v
    join public.client_quote_decisions d
      on d.quote_version_id = v.id and d.client_user_id = v.client_user_id
    where v.id = v_invoice.quote_version_id
      and v.client_user_id = v_user_id
      and v.published_at is not null
      and d.decision = 'accepted'
  ) then
    raise exception 'Le devis correspondant doit avoir été publié et accepté.';
  end if;

  -- An accepted snapshot remains payable after its display validity date or a later quote version.
  select coalesce(v.snapshot -> 'quote', v.snapshot)
  into v_quote_snapshot
  from public.client_quote_versions v
  where v.id = v_invoice.quote_version_id
    and v.client_user_id = v_user_id
    and v.published_at is not null;

  v_total_xof := v_invoice.total_amount;
  v_total_gdj := v_total_xof * 4;
  v_quote_total_xof := nullif(v_quote_snapshot ->> 'customerTotalXof', '')::bigint;
  v_quote_total_gdj := nullif(v_quote_snapshot ->> 'customerTotalGdj', '')::bigint;
  if v_total_xof <= 0 or v_total_gdj <= 0
    or coalesce((v_quote_snapshot ->> 'customerCanAccept')::boolean, false) is not true
    or v_quote_total_xof is distinct from v_total_xof
    or v_quote_total_gdj is distinct from v_total_gdj
    or coalesce(nullif(v_quote_snapshot ->> 'externalCostsXof', '')::bigint, 0) <> 0 then
    raise exception 'Le montant de facture ne correspond pas au snapshot accepté ou contient des coûts fournisseurs externes non facturables.';
  end if;
  v_required_half := v_total_gdj * 2;

  select * into v_wallet
  from public.gdj_wallet_accounts
  where user_id = v_user_id
  for update;
  if not found or v_wallet.status <> 'active' then
    raise exception 'Votre portefeuille GDJ est indisponible.';
  end if;

  select coalesce(sum(case
    when entry_kind in ('credit', 'transfer_in', 'release', 'restore') then amount_half_gdj
    when entry_kind in ('spend', 'reserve', 'transfer_out') then -amount_half_gdj
    else 0 end), 0)
  into v_available_half
  from public.gdj_wallet_ledger
  where wallet_account_id = v_wallet.id;

  if v_available_half < v_required_half then
    return jsonb_build_object(
      'status', 'insufficient_balance',
      'invoice_total_gdj', v_total_gdj,
      'available_gdj', v_available_half / 2,
      'shortfall_gdj', (v_required_half - v_available_half) / 2,
      'top_up_xof', greatest(250, ceil(((v_required_half - v_available_half)::numeric / 2) / 4)),
      'surplus_after_top_up_gdj',
        (greatest(250, ceil(((v_required_half - v_available_half)::numeric / 2) / 4)) * 4)
          - ((v_required_half - v_available_half) / 2)
    );
  end if;

  v_payment_reference := 'GDJ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20));
  if exists (
    select 1 from public.gdj_wallet_ledger l
    where l.wallet_account_id = v_wallet.id
      and l.operation_id = p_operation_id
  ) then
    raise exception 'Cette référence GDJ est déjà utilisée par une autre opération ; une réconciliation est nécessaire.';
  end if;

  -- One atomic wallet debit per priced quote line. Any failure rolls back every
  -- line debit and the invoice payment because this function runs in one transaction.
  for v_line in
    select value from jsonb_array_elements(coalesce(v_quote_snapshot -> 'lines', '[]'::jsonb))
  loop
    if v_line.value ->> 'status' = 'priced' then
      v_line_xof := nullif(v_line.value ->> 'amountXof', '')::bigint;
      v_line_gdj := nullif(v_line.value ->> 'amountGdj', '')::bigint;
      if v_line_xof is null or v_line_xof <= 0
        or v_line_gdj is distinct from v_line_xof * 4
        or nullif(v_line.value ->> 'tariffRuleId', '') is null then
        raise exception 'Une ligne du devis accepté possède un montant ou un tarif invalide.';
      end if;
      v_line_index := v_line_index + 1;
      v_line_operation_id := gen_random_uuid();
      v_line_spend := public.gdj_wallet_spend(
        v_line_gdj,
        v_line_operation_id,
        jsonb_build_object(
          'kind', 'client_invoice_line_payment',
          'invoice_id', v_invoice.id,
          'invoice_number', v_invoice.invoice_number,
          'payment_reference', v_payment_reference || '-L' || lpad(v_line_index::text, 3, '0'),
          'quote_line_id', v_line.value ->> 'itemId',
          'tariff_rule_id', v_line.value ->> 'tariffRuleId',
          'line_label', v_line.value ->> 'label',
          'line_index', v_line_index
        )
      );
      v_line_ledger_entry_id := nullif(v_line_spend ->> 'entry_id', '')::uuid;
      if v_line_ledger_entry_id is null then
        raise exception 'Le débit GDJ de la ligne % n’a pas retourné de référence de registre.', v_line_index;
      end if;
      if v_first_ledger_entry_id is null then
        v_first_ledger_entry_id := v_line_ledger_entry_id;
      end if;
      v_line_total_xof := v_line_total_xof + v_line_xof;
      v_line_total_gdj := v_line_total_gdj + v_line_gdj;
      v_line_entries := v_line_entries || jsonb_build_array(jsonb_build_object(
        'line_index', v_line_index,
        'quote_line_id', v_line.value ->> 'itemId',
        'label', v_line.value ->> 'label',
        'tariff_rule_id', v_line.value ->> 'tariffRuleId',
        'ledger_entry_id', v_line_ledger_entry_id,
        'operation_id', v_line_operation_id,
        'payment_reference', v_payment_reference || '-L' || lpad(v_line_index::text, 3, '0'),
        'amount_xof', v_line_xof,
        'amount_gdj', v_line_gdj
      ));
    elsif v_line.value ->> 'status' = 'included' then
      if coalesce(nullif(v_line.value ->> 'amountXof', '')::bigint, 0) <> 0
        or coalesce(nullif(v_line.value ->> 'amountGdj', '')::bigint, 0) <> 0 then
        raise exception 'Une ligne incluse ne peut pas contenir de montant.';
      end if;
    else
      raise exception 'Le devis contient une ligne non tarifée ou à vérifier ; le paiement est bloqué.';
    end if;
  end loop;

  if v_line_index = 0 or v_line_total_xof <> v_total_xof or v_line_total_gdj <> v_total_gdj then
    raise exception 'La somme des lignes tarifées ne correspond pas au total de la facture.';
  end if;

  v_ledger_entry_id := v_first_ledger_entry_id;
  insert into public.gdj_invoice_payments (
    invoice_id, client_user_id, wallet_account_id, ledger_entry_id,
    operation_id, payment_reference, amount_xof, amount_gdj, status, line_count
  ) values (
    v_invoice.id, v_user_id, v_wallet.id, v_ledger_entry_id,
    p_operation_id, v_payment_reference, v_total_xof, v_total_gdj, 'paid', v_line_index
  ) returning id into v_payment_id;

  for v_line_record in
    select value from jsonb_array_elements(v_line_entries)
  loop
    insert into public.gdj_invoice_payment_lines (
      invoice_payment_id, line_index, quote_line_id, label, tariff_rule_id,
      ledger_entry_id, operation_id, payment_reference, amount_xof, amount_gdj
    ) values (
      v_payment_id,
      (v_line_record ->> 'line_index')::integer,
      v_line_record ->> 'quote_line_id',
      v_line_record ->> 'label',
      v_line_record ->> 'tariff_rule_id',
      (v_line_record ->> 'ledger_entry_id')::uuid,
      (v_line_record ->> 'operation_id')::uuid,
      v_line_record ->> 'payment_reference',
      (v_line_record ->> 'amount_xof')::bigint,
      (v_line_record ->> 'amount_gdj')::bigint
    );
  end loop;

  update public.client_invoices
  set payment_status = 'paid', paid_at = now()
  where id = v_invoice.id and client_user_id = v_user_id;

  insert into public.gdj_factory_handoff_outbox (
    invoice_payment_id, invoice_id, client_user_id, status
  ) values (
    v_payment_id, v_invoice.id, v_user_id, 'pending'
  );

  -- The deployed worker requires a confirmed commercial launch row before
  -- it can verify/claim a queued factory job. Keep it atomic with the debit.
  select q.request_id into v_request_id
  from public.client_quote_versions v
  join public.client_quotes q on q.id = v.quote_id
  where v.id = v_invoice.quote_version_id
    and v.client_user_id = v_user_id
    and q.client_user_id = v_user_id
  for update of q;
  if v_request_id is null then
    raise exception 'La demande d’origine du devis est introuvable ; lancement bloqué.';
  end if;

  select * into v_existing_launch
  from public.client_project_launches
  where request_id = v_request_id
  for update;
  if found then
    if v_existing_launch.invoice_id <> v_invoice.id
      or v_existing_launch.quote_version_id <> v_invoice.quote_version_id
      or v_existing_launch.client_user_id <> v_user_id then
      raise exception 'Cette demande possède déjà un lancement lié à une autre facture.';
    end if;
  else
    insert into public.client_project_launches (
      request_id, client_user_id, quote_version_id, invoice_id, launched_by,
      required_amount, invoice_total_at_launch, confirmed_amount_at_launch
    ) values (
      v_request_id, v_user_id, v_invoice.quote_version_id, v_invoice.id, v_user_id,
      v_total_xof, v_total_xof, v_total_xof
    );
  end if;

  update public.gdj_factory_handoff_outbox o
  set launch_mode = r.factory_launch_mode,
      dispatch_budget_approved_at = r.factory_dispatch_budget_approved_at,
      dispatch_budget_approved_by = r.factory_dispatch_budget_approved_by,
      dispatch_budget_limit_xof = r.factory_dispatch_budget_limit_xof
  from public.client_requests r
  where o.invoice_payment_id = v_payment_id
    and r.id = v_request_id;

  return jsonb_build_object(
    'status', 'paid',
    'payment_id', v_payment_id,
    'payment_reference', v_payment_reference,
    'invoice_id', v_invoice.id,
    'amount_xof', v_total_xof,
    'amount_gdj', v_total_gdj,
    'lines_paid', v_line_index,
    'factory_handoff_status', 'pending',
    'project_launch_recorded', true
  );
end;
$$;

revoke all on function public.gdj_pay_client_invoice(uuid, uuid) from public, anon;
grant execute on function public.gdj_pay_client_invoice(uuid, uuid) to authenticated;

-- Required before activation:
-- * convert this draft into a CLI-generated numbered migration;
-- * review actual client_invoices / wallet ledger columns against the live schema;
-- * the atomic quote-acceptance + invoice creation endpoint is included below;
-- * connect the outbox to a verified, authorized factory worker before automatic launch;
-- * test on the free local Supabase stack, never by creating a paid branch;
-- * do not apply to the live project without explicit approval.


-- Save an immutable PCTD quote draft and its deterministic evaluation atomically.
create or replace function public.pctd_save_quote_draft(
  p_quote_group jsonb,
  p_quote_version jsonb,
  p_evaluation jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := auth.uid();
  v_request_id uuid;
  v_client_id uuid;
  v_group_id uuid;
  v_existing_group public.client_quotes%rowtype;
  v_expected_version integer;
  v_version_id uuid;
  v_evaluation_id uuid;
  v_snapshot jsonb;
  v_quote jsonb;
  v_total_xof bigint;
  v_total_gdj bigint;
begin
  if v_admin_id is null or not public.is_merkora_admin() then
    raise exception 'Accès administrateur requis.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_quote_group) <> 'object'
    or jsonb_typeof(p_quote_version) <> 'object'
    or jsonb_typeof(p_evaluation) <> 'object' then
    raise exception 'Les trois documents PCTD doivent être des objets JSON.';
  end if;

  v_request_id := (p_quote_group ->> 'request_id')::uuid;
  v_client_id := (p_quote_group ->> 'client_user_id')::uuid;
  v_group_id := (p_quote_group ->> 'id')::uuid;
  v_version_id := (p_quote_version ->> 'id')::uuid;
  v_evaluation_id := (p_evaluation ->> 'id')::uuid;
  if v_request_id is null or v_client_id is null or v_group_id is null
    or v_version_id is null or v_evaluation_id is null then
    raise exception 'Identifiants du dossier, du devis et de l’évaluation obligatoires.';
  end if;

  perform 1 from public.client_requests r
  where r.id = v_request_id and r.user_id = v_client_id
  for update;
  if not found then raise exception 'La demande client ne correspond pas au propriétaire du devis.'; end if;

  select * into v_existing_group
  from public.client_quotes
  where request_id = v_request_id
  for update;
  if found then
    if v_existing_group.id <> v_group_id or v_existing_group.client_user_id <> v_client_id then
      raise exception 'Cette demande possède déjà un autre groupe de devis.';
    end if;
  else
    insert into public.client_quotes (id, request_id, client_user_id, created_by)
    values (v_group_id, v_request_id, v_client_id, v_admin_id);
  end if;

  select coalesce(max(version_number), 0) + 1 into v_expected_version
  from public.client_quote_versions
  where quote_id = v_group_id;
  if (p_quote_version ->> 'version_number')::integer <> v_expected_version
    or (p_quote_version ->> 'quote_id')::uuid <> v_group_id
    or (p_quote_version ->> 'client_user_id')::uuid <> v_client_id
    or nullif(p_quote_version ->> 'published_at', '') is not null then
    raise exception 'La version de brouillon ne correspond pas à la prochaine version attendue.';
  end if;

  v_snapshot := p_quote_version -> 'snapshot';
  v_quote := coalesce(v_snapshot -> 'quote', v_snapshot);
  v_total_xof := nullif(v_quote ->> 'customerTotalXof', '')::bigint;
  v_total_gdj := nullif(v_quote ->> 'customerTotalGdj', '')::bigint;
  if v_total_xof is null or v_total_gdj is null
    or v_total_xof <> (p_quote_version ->> 'total_amount')::bigint
    or v_total_gdj <> v_total_xof * 4 then
    raise exception 'Le snapshot PCTD doit conserver le total client FCFA/GDJ.';
  end if;

  insert into public.client_quote_versions (
    id, quote_id, client_user_id, version_number, snapshot,
    currency, total_amount, valid_until, published_at, created_by
  ) values (
    v_version_id, v_group_id, v_client_id, v_expected_version, v_snapshot,
    'XOF', v_total_xof, (p_quote_version ->> 'valid_until')::date, null, v_admin_id
  );

  insert into public.pctd_quote_evaluations (
    id, journey, source_type, source_id, client_user_id,
    scope_snapshot, tariff_snapshot, calculation_snapshot,
    tariff_set_version, currency, total_amount_xof, status, quote_version_id
  ) values (
    v_evaluation_id,
    p_evaluation ->> 'journey',
    p_evaluation ->> 'source_type',
    p_evaluation ->> 'source_id',
    v_client_id,
    p_evaluation -> 'scope_snapshot',
    p_evaluation -> 'tariff_snapshot',
    p_evaluation -> 'calculation_snapshot',
    p_evaluation ->> 'tariff_set_version',
    'XOF',
    v_total_xof,
    p_evaluation ->> 'status',
    v_version_id
  );

  return jsonb_build_object(
    'status', 'draft_saved',
    'quote_id', v_group_id,
    'quote_version_id', v_version_id,
    'evaluation_id', v_evaluation_id,
    'version_number', v_expected_version,
    'customer_total_xof', v_total_xof,
    'customer_total_gdj', v_total_gdj
  );
end;
$$;

revoke all on function public.pctd_save_quote_draft(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.pctd_save_quote_draft(jsonb, jsonb, jsonb) to authenticated;

-- Publish by inserting a new immutable version. The draft remains untouched.
create or replace function public.pctd_publish_quote_draft(p_quote_version_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := auth.uid();
  v_draft public.client_quote_versions%rowtype;
  v_existing_publication public.client_quote_versions%rowtype;
  v_evaluation public.pctd_quote_evaluations%rowtype;
  v_snapshot jsonb;
  v_quote jsonb;
  v_latest integer;
  v_published_id uuid := gen_random_uuid();
  v_published_number integer;
begin
  if v_admin_id is null or not public.is_merkora_admin() then
    raise exception 'Accès administrateur requis.' using errcode = '42501';
  end if;
  select * into v_draft
  from public.client_quote_versions
  where id = p_quote_version_id
  for update;
  if not found then raise exception 'Brouillon de devis introuvable.'; end if;
  perform 1 from public.client_quotes q
  where q.id = v_draft.quote_id and q.client_user_id = v_draft.client_user_id
  for update;
  if not found then raise exception 'Le groupe de devis est introuvable.'; end if;

  if v_draft.published_at is not null then
    return jsonb_build_object('status', 'already_published',
      'quote_version_id', v_draft.id, 'version_number', v_draft.version_number);
  end if;

  select * into v_existing_publication
  from public.client_quote_versions
  where quote_id = v_draft.quote_id
    and published_at is not null
    and snapshot = v_draft.snapshot
    and version_number > v_draft.version_number
  order by version_number desc
  limit 1;
  if found then
    return jsonb_build_object('status', 'already_published',
      'quote_version_id', v_existing_publication.id,
      'version_number', v_existing_publication.version_number);
  end if;

  select coalesce(max(version_number), 0) into v_latest
  from public.client_quote_versions
  where quote_id = v_draft.quote_id;
  if v_latest <> v_draft.version_number then
    raise exception 'Un brouillon plus récent existe. Publiez la dernière version uniquement.';
  end if;

  v_snapshot := v_draft.snapshot;
  v_quote := coalesce(v_snapshot -> 'quote', v_snapshot);
  if coalesce((v_quote ->> 'customerCanAccept')::boolean, false) is not true then
    raise exception 'Un devis provisoire ou incomplet ne peut pas être publié.';
  end if;

  select * into v_evaluation
  from public.pctd_quote_evaluations
  where quote_version_id = v_draft.id
  order by created_at desc
  limit 1;
  if not found or v_evaluation.status <> 'ready' then
    raise exception 'Une évaluation PCTD valide est obligatoire avant publication.';
  end if;

  v_published_number := v_latest + 1;
  insert into public.client_quote_versions (
    id, quote_id, client_user_id, version_number, snapshot,
    currency, total_amount, valid_until, published_at, created_by
  ) values (
    v_published_id, v_draft.quote_id, v_draft.client_user_id,
    v_published_number, v_draft.snapshot, v_draft.currency,
    v_draft.total_amount, v_draft.valid_until, now(), v_admin_id
  );

  insert into public.pctd_quote_evaluations (
    journey, source_type, source_id, client_user_id,
    scope_snapshot, tariff_snapshot, calculation_snapshot,
    tariff_set_version, currency, total_amount_xof, status, quote_version_id
  ) values (
    v_evaluation.journey, v_evaluation.source_type, v_evaluation.source_id,
    v_evaluation.client_user_id, v_evaluation.scope_snapshot,
    v_evaluation.tariff_snapshot, v_evaluation.calculation_snapshot,
    v_evaluation.tariff_set_version, v_evaluation.currency,
    v_evaluation.total_amount_xof, v_evaluation.status, v_published_id
  );

  return jsonb_build_object(
    'status', 'published',
    'quote_id', v_draft.quote_id,
    'quote_version_id', v_published_id,
    'version_number', v_published_number,
    'published_at', now(),
    'total_xof', v_draft.total_amount,
    'total_gdj', v_draft.total_amount * 4
  );
end;
$$;

revoke all on function public.pctd_publish_quote_draft(uuid) from public, anon;
grant execute on function public.pctd_publish_quote_draft(uuid) to authenticated;


-- 2) Hybrid factory handoff control plane (draft only; not applied to Supabase).
-- Existing paid invoices remain immutable. The request's launch mode is explicit:
-- NULL means not yet classified; no automatic dispatch may be inferred.
alter table public.client_requests
  add column if not exists factory_launch_mode text
    check (factory_launch_mode in ('automatic', 'staff_required')),
  add column if not exists factory_dispatch_budget_approved_at timestamptz,
  add column if not exists factory_dispatch_budget_approved_by uuid references auth.users(id) on delete restrict,
  add column if not exists factory_dispatch_budget_limit_xof bigint
    check (factory_dispatch_budget_limit_xof is null or factory_dispatch_budget_limit_xof > 0);

alter table public.gdj_factory_handoff_outbox
  drop constraint if exists gdj_factory_handoff_outbox_status_check;

alter table public.gdj_factory_handoff_outbox
  add constraint gdj_factory_handoff_outbox_status_check
  check (status in (
    'pending',
    'preparing',
    'awaiting_prerequisites',
    'awaiting_staff',
    'awaiting_cost_authorization',
    'queued',
    'awaiting_approval',
    'dispatched',
    'dispatch_unknown',
    'completed',
    'failed_retryable',
    'blocked'
  ));

alter table public.gdj_factory_handoff_outbox
  add column if not exists launch_mode text
    check (launch_mode in ('automatic', 'staff_required')),
  add column if not exists claim_token uuid,
  add column if not exists lease_expires_at timestamptz,
  add column if not exists last_attempt_at timestamptz,
  add column if not exists dispatched_at timestamptz,
  add column if not exists dispatch_run_id text,
  add column if not exists dispatch_unknown_at timestamptz,
  add column if not exists dispatch_budget_approved_at timestamptz,
  add column if not exists dispatch_budget_approved_by uuid references auth.users(id) on delete restrict,
  add column if not exists dispatch_budget_limit_xof bigint
    check (dispatch_budget_limit_xof is null or dispatch_budget_limit_xof > 0),
  add column if not exists last_error_code text
    check (last_error_code is null or char_length(last_error_code) <= 100);

create index if not exists gdj_factory_handoff_claim_idx
  on public.gdj_factory_handoff_outbox (status, lease_expires_at, created_at);

-- Snapshot the explicitly configured mode from the originating request when
-- the atomic invoice-payment transaction creates the outbox record.
update public.gdj_factory_handoff_outbox o
set launch_mode = r.factory_launch_mode,
    dispatch_budget_approved_at = r.factory_dispatch_budget_approved_at,
    dispatch_budget_approved_by = r.factory_dispatch_budget_approved_by,
    dispatch_budget_limit_xof = r.factory_dispatch_budget_limit_xof
from public.client_invoices i
join public.client_quote_versions v on v.id = i.quote_version_id
join public.client_quotes q on q.id = v.quote_id
join public.client_requests r on r.id = q.request_id
where o.invoice_id = i.id
  and (o.launch_mode is null or o.dispatch_budget_approved_at is null);

-- The outbox claim is a compare-and-set lease. It is service-role-only and
-- SECURITY INVOKER: the service role is the only principal allowed to execute.
create or replace function public.gdj_claim_factory_handoff(
  p_outbox_id uuid,
  p_claim_token uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_outbox public.gdj_factory_handoff_outbox%rowtype;
begin
  if p_outbox_id is null or p_claim_token is null then
    raise exception 'outbox_id_and_claim_token_required' using errcode = '22023';
  end if;

  update public.gdj_factory_handoff_outbox o
  set status = 'preparing',
      attempts = o.attempts + 1,
      claim_token = p_claim_token,
      lease_expires_at = now() + interval '3 minutes',
      last_attempt_at = now(),
      last_error = null,
      last_error_code = null
  where o.id = p_outbox_id
    and o.attempts < 8
    and (
      o.status in (
        'pending', 'failed_retryable', 'awaiting_prerequisites',
        'awaiting_staff', 'awaiting_cost_authorization'
      )
      or (o.status = 'preparing' and o.lease_expires_at < now())
    )
  returning o.* into v_outbox;

  if not found then
    return jsonb_build_object('claimed', false, 'status', 'not_claimable');
  end if;

  return jsonb_build_object(
    'claimed', true,
    'outbox_id', v_outbox.id,
    'invoice_payment_id', v_outbox.invoice_payment_id,
    'invoice_id', v_outbox.invoice_id,
    'client_user_id', v_outbox.client_user_id,
    'launch_mode', v_outbox.launch_mode,
    'dispatch_budget_approved_at', v_outbox.dispatch_budget_approved_at,
    'dispatch_budget_approved_by', v_outbox.dispatch_budget_approved_by,
    'dispatch_budget_limit_xof', v_outbox.dispatch_budget_limit_xof,
    'attempts', v_outbox.attempts,
    'claim_token', v_outbox.claim_token,
    'lease_expires_at', v_outbox.lease_expires_at
  );
end;
$$;

revoke all on function public.gdj_claim_factory_handoff(uuid, uuid) from public, anon, authenticated;
grant execute on function public.gdj_claim_factory_handoff(uuid, uuid) to service_role;

-- Finalize only the exact lease owner. dispatch_unknown is intentionally
-- non-retryable until GitHub Actions has been reconciled to avoid duplicate runs.
create or replace function public.gdj_finish_factory_handoff(
  p_outbox_id uuid,
  p_claim_token uuid,
  p_status text,
  p_factory_job_id uuid default null,
  p_dispatch_run_id text default null,
  p_error_code text default null,
  p_error text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_outbox public.gdj_factory_handoff_outbox%rowtype;
  v_allowed constant text[] := array[
    'awaiting_prerequisites', 'awaiting_staff', 'awaiting_cost_authorization',
    'queued', 'dispatched', 'dispatch_unknown', 'completed',
    'failed_retryable', 'blocked'
  ];
begin
  if p_outbox_id is null or p_claim_token is null
    or p_status is null or not (p_status = any(v_allowed)) then
    raise exception 'invalid_factory_handoff_transition' using errcode = '22023';
  end if;

  update public.gdj_factory_handoff_outbox o
  set status = p_status,
      factory_job_id = coalesce(p_factory_job_id, o.factory_job_id),
      dispatch_run_id = coalesce(p_dispatch_run_id, o.dispatch_run_id),
      dispatched_at = case when p_status = 'dispatched' then coalesce(o.dispatched_at, now()) else o.dispatched_at end,
      dispatch_unknown_at = case when p_status = 'dispatch_unknown' then coalesce(o.dispatch_unknown_at, now()) else o.dispatch_unknown_at end,
      last_error_code = left(p_error_code, 100),
      last_error = left(p_error, 1000),
      processed_at = case when p_status in ('dispatched', 'completed', 'blocked') then now() else null end,
      claim_token = null,
      lease_expires_at = null
  where o.id = p_outbox_id
    and o.status = 'preparing'
    and o.claim_token = p_claim_token
  returning o.* into v_outbox;

  if not found then
    return jsonb_build_object('updated', false, 'status', 'claim_lost');
  end if;

  return jsonb_build_object(
    'updated', true,
    'status', v_outbox.status,
    'factory_job_id', v_outbox.factory_job_id,
    'dispatched_at', v_outbox.dispatched_at
  );
end;
$$;

revoke all on function public.gdj_finish_factory_handoff(uuid, uuid, text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.gdj_finish_factory_handoff(uuid, uuid, text, uuid, text, text, text) to service_role;

-- Only an administrator may classify a request and explicitly authorize an
-- external Sandbox budget. The amount is a declared ceiling/approval record;
-- it is not a live billing meter or a guarantee of the provider's final charge.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.gdj_admin_configure_factory_launch(
  p_request_id uuid,
  p_launch_mode text,
  p_confirm_external_budget boolean default false,
  p_dispatch_budget_limit_xof bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := auth.uid();
  v_request public.client_requests%rowtype;
  v_updated integer := 0;
begin
  if v_admin_id is null or not public.is_merkora_admin() then
    raise exception 'Accès administrateur requis.' using errcode = '42501';
  end if;
  if p_request_id is null or p_launch_mode is null or p_launch_mode not in ('automatic', 'staff_required')
    or p_confirm_external_budget is null then
    raise exception 'Demande ou mode de lancement invalide.' using errcode = '22023';
  end if;
  if p_confirm_external_budget is true and
    (p_dispatch_budget_limit_xof is null or p_dispatch_budget_limit_xof <= 0) then
    raise exception 'Un plafond de budget positif est obligatoire pour autoriser le Sandbox.' using errcode = '22023';
  end if;
  if p_confirm_external_budget is false and p_dispatch_budget_limit_xof is not null then
    raise exception 'Le plafond de dépense doit être omis sans confirmation explicite.' using errcode = '22023';
  end if;

  select * into v_request
  from public.client_requests
  where id = p_request_id
  for update;
  if not found then raise exception 'Demande client introuvable.' using errcode = 'P0002'; end if;

  update public.client_requests
  set factory_launch_mode = p_launch_mode,
      factory_dispatch_budget_approved_at = case when p_confirm_external_budget then now() else null end,
      factory_dispatch_budget_approved_by = case when p_confirm_external_budget then v_admin_id else null end,
      factory_dispatch_budget_limit_xof = case when p_confirm_external_budget then p_dispatch_budget_limit_xof else null end
  where id = p_request_id;

  update public.gdj_factory_handoff_outbox o
  set launch_mode = p_launch_mode,
      dispatch_budget_approved_at = case when p_confirm_external_budget then now() else null end,
      dispatch_budget_approved_by = case when p_confirm_external_budget then v_admin_id else null end,
      dispatch_budget_limit_xof = case when p_confirm_external_budget then p_dispatch_budget_limit_xof else null end,
      status = case
        when o.status in ('awaiting_prerequisites', 'awaiting_staff', 'awaiting_cost_authorization')
          then 'pending'
        else o.status
      end
  from public.client_invoices i
  join public.client_quote_versions v on v.id = i.quote_version_id
  join public.client_quotes q on q.id = v.quote_id
  where o.invoice_id = i.id
    and q.request_id = p_request_id
    and o.status not in ('dispatched', 'dispatch_unknown', 'completed', 'blocked');
  get diagnostics v_updated = row_count;

  return jsonb_build_object(
    'configured', true,
    'request_id', p_request_id,
    'launch_mode', p_launch_mode,
    'external_budget_authorized', p_confirm_external_budget,
    'updated_outbox_count', v_updated
  );
end;
$$;

revoke all on function private.gdj_admin_configure_factory_launch(uuid, text, boolean, bigint) from public, anon;
grant execute on function private.gdj_admin_configure_factory_launch(uuid, text, boolean, bigint) to authenticated;

-- Dispatcher activation requires the Edge Function deployment and verified secrets.


-- PostgREST entrypoint. The actual privileged operation remains in the
-- non-exposed private schema and re-checks the authenticated administrator.
create or replace function public.gdj_admin_configure_factory_launch(
  p_request_id uuid,
  p_launch_mode text,
  p_confirm_external_budget boolean default false,
  p_dispatch_budget_limit_xof bigint default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.gdj_admin_configure_factory_launch(
    p_request_id,
    p_launch_mode,
    p_confirm_external_budget,
    p_dispatch_budget_limit_xof
  );
$$;

revoke all on function public.gdj_admin_configure_factory_launch(uuid, text, boolean, bigint) from public, anon;
grant execute on function public.gdj_admin_configure_factory_launch(uuid, text, boolean, bigint) to authenticated;


-- The dispatcher uses the existing atomic job/task RPC under service_role.
-- This grant does not expose the RPC to browser or authenticated client roles.
grant execute on function public.create_factory_job_with_tasks(jsonb, jsonb) to service_role;
