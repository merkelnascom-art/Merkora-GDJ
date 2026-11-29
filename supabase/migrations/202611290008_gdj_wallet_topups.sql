-- MerKora GDJ manual Celtiis/MTN top-ups.
-- Additive only: no table reset, data deletion or payment provider integration.
-- Payment proof is manually checked by a MerKora administrator before any credit.

create table if not exists public.gdj_wallet_topup_requests (
  id uuid primary key default gen_random_uuid(),
  wallet_account_id uuid not null references public.gdj_wallet_accounts(id) on delete restrict,
  requested_by uuid not null references auth.users(id) on delete restrict,
  payment_method text not null check (payment_method in ('celtiis', 'mtn')),
  amount_xof bigint not null check (amount_xof >= 250),
  amount_gdj bigint not null check (amount_gdj = amount_xof * 4),
  external_reference text check (external_reference is null or char_length(btrim(external_reference)) between 1 and 200),
  proof_object_path text check (proof_object_path is null or char_length(proof_object_path) between 1 and 500),
  status text not null default 'pending_review' check (status in ('pending_review', 'approved', 'rejected')),
  credit_id uuid references public.gdj_wallet_credits(id) on delete restrict,
  review_note text check (review_note is null or char_length(review_note) <= 500),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  idempotency_key text not null unique check (char_length(btrim(idempotency_key)) between 8 and 160),
  created_at timestamptz not null default now(),
  constraint gdj_wallet_topup_evidence_required check (
    external_reference is not null or proof_object_path is not null
  ),
  constraint gdj_wallet_topup_review_shape check (
    (status = 'pending_review' and credit_id is null and reviewed_by is null and reviewed_at is null)
    or (status = 'approved' and credit_id is not null and reviewed_by is not null and reviewed_at is not null)
    or (status = 'rejected' and credit_id is null and reviewed_by is not null and reviewed_at is not null)
  )
);

create unique index if not exists gdj_wallet_topup_payment_reference_once_idx
  on public.gdj_wallet_topup_requests (payment_method, external_reference)
  where external_reference is not null;
create index if not exists gdj_wallet_topup_pending_created_idx
  on public.gdj_wallet_topup_requests (created_at asc)
  where status = 'pending_review';
create index if not exists gdj_wallet_topup_account_created_idx
  on public.gdj_wallet_topup_requests (wallet_account_id, created_at desc);

alter table public.gdj_wallet_topup_requests enable row level security;
drop policy if exists gdj_wallet_topup_select_own on public.gdj_wallet_topup_requests;
create policy gdj_wallet_topup_select_own
on public.gdj_wallet_topup_requests for select to authenticated
using (requested_by = (select auth.uid()));
revoke insert, update, delete on public.gdj_wallet_topup_requests from authenticated;
grant select on public.gdj_wallet_topup_requests to authenticated;
grant all on public.gdj_wallet_topup_requests to service_role;

-- Private receipt storage. The first path segment must be the authenticated user ID.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gdj-wallet-topup-proofs', 'gdj-wallet-topup-proofs', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists gdj_topup_proof_upload_own on storage.objects;
create policy gdj_topup_proof_upload_own
on storage.objects for insert to authenticated
with check (
  bucket_id = 'gdj-wallet-topup-proofs'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
drop policy if exists gdj_topup_proof_read_own_or_admin on storage.objects;
create policy gdj_topup_proof_read_own_or_admin
on storage.objects for select to authenticated
using (
  bucket_id = 'gdj-wallet-topup-proofs'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or public.is_merkora_admin()
  )
);
drop policy if exists gdj_topup_proof_delete_own_pending on storage.objects;
create policy gdj_topup_proof_delete_own_pending
on storage.objects for delete to authenticated
using (
  bucket_id = 'gdj-wallet-topup-proofs'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and not exists (
    select 1 from public.gdj_wallet_topup_requests r
    where r.proof_object_path = name
      and r.status <> 'pending_review'
  )
);

create or replace function public.gdj_submit_wallet_topup(
  p_payment_method text,
  p_amount_xof bigint,
  p_idempotency_key text,
  p_external_reference text default null,
  p_proof_object_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_account public.gdj_wallet_accounts%rowtype;
  v_existing public.gdj_wallet_topup_requests%rowtype;
  v_id uuid := gen_random_uuid();
  v_reference text := nullif(btrim(p_external_reference), '');
  v_proof text := nullif(btrim(p_proof_object_path), '');
begin
  if v_user_id is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_payment_method is null or p_payment_method not in ('celtiis', 'mtn') then
    raise exception 'Le moyen de paiement doit être Celtiis ou MTN.';
  end if;
  if p_amount_xof is null or p_amount_xof < 250 or p_amount_xof > 1125000000000000 then
    raise exception 'La recharge doit être d’au moins 250 FCFA et rester dans la limite autorisée.';
  end if;
  if p_idempotency_key is null or char_length(btrim(p_idempotency_key)) not between 8 and 160 then
    raise exception 'Une clé de demande unique et valide est obligatoire.';
  end if;
  if v_reference is null and v_proof is null then
    raise exception 'Une référence de transaction ou une preuve de paiement est obligatoire.';
  end if;
  if v_reference is not null and char_length(v_reference) > 200 then
    raise exception 'La référence de paiement est trop longue.';
  end if;
  if v_proof is not null and (
    char_length(v_proof) > 500
    or split_part(v_proof, '/', 1) <> v_user_id::text
  ) then
    raise exception 'La preuve de paiement ne correspond pas à votre espace.';
  end if;

  select * into v_account
  from public.gdj_wallet_accounts
  where user_id = v_user_id
  for update;
  if not found or v_account.status <> 'active' then
    raise exception 'Votre portefeuille GDJ est introuvable ou indisponible.';
  end if;

  -- A retry after a network timeout must return the original request, never create
  -- a second pending request. The same key cannot be reused with changed payment data.
  select * into v_existing
  from public.gdj_wallet_topup_requests
  where idempotency_key = btrim(p_idempotency_key)
  for update;
  if found then
    if v_existing.requested_by <> v_user_id
      or v_existing.payment_method <> p_payment_method
      or v_existing.amount_xof <> p_amount_xof
      or v_existing.external_reference is distinct from v_reference then
      raise exception 'Cette clé de demande est déjà liée à une autre recharge.';
    end if;
    return jsonb_build_object(
      'request_id', v_existing.id,
      'payment_method', v_existing.payment_method,
      'amount_xof', v_existing.amount_xof,
      'amount_gdj', v_existing.amount_gdj,
      'status', v_existing.status,
      'proof_object_path', v_existing.proof_object_path,
      'replayed', true
    );
  end if;

  insert into public.gdj_wallet_topup_requests (
    id, wallet_account_id, requested_by, payment_method, amount_xof, amount_gdj,
    external_reference, proof_object_path, idempotency_key
  )
  values (
    v_id, v_account.id, v_user_id, p_payment_method, p_amount_xof, p_amount_xof * 4,
    v_reference, v_proof, btrim(p_idempotency_key)
  );

  return jsonb_build_object(
    'request_id', v_id,
    'payment_method', p_payment_method,
    'amount_xof', p_amount_xof,
    'amount_gdj', p_amount_xof * 4,
    'status', 'pending_review',
    'proof_object_path', v_proof,
    'replayed', false
  );
end;
$$;

revoke all on function public.gdj_submit_wallet_topup(text, bigint, text, text, text) from public, anon;
grant execute on function public.gdj_submit_wallet_topup(text, bigint, text, text, text) to authenticated;

create or replace function public.gdj_admin_pending_wallet_topups()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_rows jsonb;
begin
  if auth.uid() is null or not public.is_merkora_admin() then
    raise exception 'Accès administrateur requis.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at asc), '[]'::jsonb)
  into v_rows
  from (
    select r.id, a.wallet_number, p.display_name, r.payment_method,
      r.amount_xof, r.amount_gdj, r.external_reference, r.proof_object_path,
      r.status, r.review_note, r.created_at
    from public.gdj_wallet_topup_requests r
    join public.gdj_wallet_accounts a on a.id = r.wallet_account_id
    left join public.user_profiles p on p.user_id = r.requested_by
    where r.status = 'pending_review'
    order by r.created_at asc
    limit 100
  ) q;
  return v_rows;
end;
$$;
revoke all on function public.gdj_admin_pending_wallet_topups() from public, anon;
grant execute on function public.gdj_admin_pending_wallet_topups() to authenticated;

create or replace function public.gdj_admin_review_wallet_topup(
  p_request_id uuid,
  p_decision text,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.gdj_wallet_topup_requests%rowtype;
  v_credit jsonb;
  v_reference text;
  v_note text := nullif(btrim(p_review_note), '');
begin
  if auth.uid() is null or not public.is_merkora_admin() then
    raise exception 'Accès administrateur requis.' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'Décision de recharge invalide.';
  end if;
  if p_decision = 'reject' and (v_note is null or char_length(v_note) < 5 or char_length(v_note) > 500) then
    raise exception 'Un motif de refus de 5 à 500 caractères est obligatoire.';
  end if;

  select * into v_request
  from public.gdj_wallet_topup_requests
  where id = p_request_id
  for update;
  if not found then raise exception 'Demande de recharge introuvable.'; end if;
  if v_request.status <> 'pending_review' then
    raise exception 'Cette demande a déjà été traitée.';
  end if;

  if p_decision = 'approve' then
    if v_request.external_reference is null and v_request.proof_object_path is not null
      and not exists (
        select 1 from storage.objects
        where bucket_id = 'gdj-wallet-topup-proofs'
          and name = v_request.proof_object_path
      ) then
      raise exception 'Le reçu joint est introuvable dans le stockage privé.';
    end if;
    v_reference := coalesce(
      case when v_request.external_reference is not null
        then upper(v_request.payment_method) || ':' || v_request.external_reference
        else null end,
      'preuve-manuel:' || v_request.id::text
    );
    v_credit := public.gdj_wallet_credit(
      (select a.wallet_number from public.gdj_wallet_accounts a where a.id = v_request.wallet_account_id),
      v_request.amount_gdj,
      'purchased',
      'wallet-topup:' || v_request.id::text,
      'Recharge ' || upper(v_request.payment_method) || ' vérifiée manuellement par un administrateur.',
      v_reference
    );
    update public.gdj_wallet_topup_requests
    set status = 'approved', credit_id = (v_credit->>'credit_id')::uuid,
      review_note = v_note, reviewed_by = auth.uid(), reviewed_at = now()
    where id = v_request.id;
    return jsonb_build_object('status', 'approved', 'credit', v_credit);
  end if;

  update public.gdj_wallet_topup_requests
  set status = 'rejected', review_note = v_note,
    reviewed_by = auth.uid(), reviewed_at = now()
  where id = v_request.id;
  return jsonb_build_object('status', 'rejected', 'request_id', v_request.id);
end;
$$;
revoke all on function public.gdj_admin_review_wallet_topup(uuid, text, text) from public, anon;
grant execute on function public.gdj_admin_review_wallet_topup(uuid, text, text) to authenticated;

comment on table public.gdj_wallet_topup_requests is
  'Demandes de recharge manuelle Celtiis/MTN. Une demande ne crédite jamais le portefeuille avant validation administrative.';
