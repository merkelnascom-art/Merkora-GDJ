-- Transactional GDJ spending, reservation, settlement and compensation.
-- Additive only. No existing balance or customer data is rewritten.
-- All amounts are exact multiples of 0.5 GDJ stored as integer half-GDJ units.

create or replace function public.gdj_wallet_spend(
  p_amount_gdj numeric,
  p_operation_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_account public.gdj_wallet_accounts%rowtype;
  v_existing public.gdj_wallet_ledger%rowtype;
  v_amount_half bigint;
  v_available_half bigint;
begin
  if v_user_id is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_operation_id is null then
    raise exception 'Une référence unique de dépense est obligatoire.';
  end if;
  if p_amount_gdj is null or p_amount_gdj <= 0
    or p_amount_gdj > 4500000000000000
    or p_amount_gdj * 2 <> trunc(p_amount_gdj * 2) then
    raise exception 'Le montant doit être positif, dans la limite autorisée et multiple de 0,5 GDJ.';
  end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'Les informations de dépense doivent être un objet JSON.';
  end if;
  v_amount_half := (p_amount_gdj * 2)::bigint;

  select * into v_account
  from public.gdj_wallet_accounts
  where user_id = v_user_id
  for update;
  if not found or v_account.status <> 'active' then
    raise exception 'Votre portefeuille GDJ est introuvable ou indisponible.';
  end if;

  select * into v_existing
  from public.gdj_wallet_ledger
  where wallet_account_id = v_account.id and operation_id = p_operation_id;
  if found then
    if v_existing.entry_kind <> 'spend' or v_existing.amount_half_gdj <> v_amount_half then
      raise exception 'Cette référence de dépense est déjà utilisée pour une autre opération.';
    end if;
    return jsonb_build_object('status', 'completed', 'entry_id', v_existing.id,
      'amount_gdj', p_amount_gdj, 'replayed', true);
  end if;

  select coalesce(sum(case
    when entry_kind in ('credit', 'transfer_in', 'release', 'restore') then amount_half_gdj
    when entry_kind in ('spend', 'reserve', 'transfer_out') then -amount_half_gdj
    else 0
  end), 0)
  into v_available_half
  from public.gdj_wallet_ledger
  where wallet_account_id = v_account.id;

  if v_available_half < v_amount_half then
    raise exception 'Solde GDJ insuffisant.';
  end if;

  insert into public.gdj_wallet_ledger (
    wallet_account_id, operation_id, entry_kind, amount_half_gdj, metadata
  ) values (
    v_account.id, p_operation_id, 'spend', v_amount_half, p_metadata
  ) returning * into v_existing;

  return jsonb_build_object('status', 'completed', 'entry_id', v_existing.id,
    'amount_gdj', p_amount_gdj, 'replayed', false);
end;
$$;

create or replace function public.gdj_wallet_reserve(
  p_amount_gdj numeric,
  p_reservation_id uuid,
  p_operation_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_account public.gdj_wallet_accounts%rowtype;
  v_existing public.gdj_wallet_ledger%rowtype;
  v_amount_half bigint;
  v_available_half bigint;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  if p_reservation_id is null or p_operation_id is null then
    raise exception 'Les références de réservation et d’opération sont obligatoires.';
  end if;
  if p_amount_gdj is null or p_amount_gdj <= 0
    or p_amount_gdj > 4500000000000000
    or p_amount_gdj * 2 <> trunc(p_amount_gdj * 2) then
    raise exception 'Le montant réservé doit être positif et multiple de 0,5 GDJ.';
  end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'Les informations de réservation doivent être un objet JSON.';
  end if;
  v_amount_half := (p_amount_gdj * 2)::bigint;

  select * into v_account from public.gdj_wallet_accounts
  where user_id = v_user_id for update;
  if not found or v_account.status <> 'active' then
    raise exception 'Votre portefeuille GDJ est introuvable ou indisponible.';
  end if;

  select * into v_existing from public.gdj_wallet_ledger
  where wallet_account_id = v_account.id and operation_id = p_operation_id;
  if found then
    if v_existing.entry_kind <> 'reserve'
      or v_existing.amount_half_gdj <> v_amount_half
      or v_existing.reservation_id <> p_reservation_id then
      raise exception 'Cette référence est déjà utilisée pour une autre réservation.';
    end if;
    return jsonb_build_object('status', 'reserved', 'entry_id', v_existing.id,
      'reservation_id', p_reservation_id, 'amount_gdj', p_amount_gdj, 'replayed', true);
  end if;

  select coalesce(sum(case
    when entry_kind in ('credit', 'transfer_in', 'release', 'restore') then amount_half_gdj
    when entry_kind in ('spend', 'reserve', 'transfer_out') then -amount_half_gdj
    else 0 end), 0)
  into v_available_half
  from public.gdj_wallet_ledger where wallet_account_id = v_account.id;

  if v_available_half < v_amount_half then raise exception 'Solde GDJ insuffisant pour réserver cette prestation.'; end if;

  insert into public.gdj_wallet_ledger (
    wallet_account_id, operation_id, entry_kind, amount_half_gdj, reservation_id, metadata
  ) values (v_account.id, p_operation_id, 'reserve', v_amount_half, p_reservation_id, p_metadata)
  returning * into v_existing;

  return jsonb_build_object('status', 'reserved', 'entry_id', v_existing.id,
    'reservation_id', p_reservation_id, 'amount_gdj', p_amount_gdj, 'replayed', false);
end;
$$;

create or replace function public.gdj_wallet_settle_reservation(
  p_reservation_id uuid,
  p_amount_gdj numeric,
  p_operation_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_account public.gdj_wallet_accounts%rowtype;
  v_existing public.gdj_wallet_ledger%rowtype;
  v_amount_half bigint;
  v_held_half bigint;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  if p_reservation_id is null or p_operation_id is null then raise exception 'Les références de réservation et d’opération sont obligatoires.'; end if;
  if p_amount_gdj is null or p_amount_gdj <= 0
    or p_amount_gdj > 4500000000000000
    or p_amount_gdj * 2 <> trunc(p_amount_gdj * 2) then
    raise exception 'Le montant réglé doit être positif et multiple de 0,5 GDJ.';
  end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then raise exception 'Les informations doivent être un objet JSON.'; end if;
  v_amount_half := (p_amount_gdj * 2)::bigint;

  select * into v_account from public.gdj_wallet_accounts where user_id = v_user_id for update;
  if not found or v_account.status <> 'active' then raise exception 'Votre portefeuille GDJ est introuvable ou indisponible.'; end if;

  select * into v_existing from public.gdj_wallet_ledger
  where wallet_account_id = v_account.id and operation_id = p_operation_id;
  if found then
    if v_existing.entry_kind <> 'spend_reserved'
      or v_existing.amount_half_gdj <> v_amount_half
      or v_existing.reservation_id <> p_reservation_id then
      raise exception 'Cette référence est déjà utilisée pour une autre opération.';
    end if;
    return jsonb_build_object('status', 'completed', 'entry_id', v_existing.id,
      'reservation_id', p_reservation_id, 'amount_gdj', p_amount_gdj, 'replayed', true);
  end if;

  select coalesce(sum(case
    when entry_kind = 'reserve' then amount_half_gdj
    when entry_kind in ('release', 'spend_reserved') then -amount_half_gdj
    else 0 end), 0)
  into v_held_half
  from public.gdj_wallet_ledger
  where wallet_account_id = v_account.id and reservation_id = p_reservation_id;

  if v_held_half < v_amount_half then raise exception 'Le montant à régler dépasse les GDJ encore réservés.'; end if;

  insert into public.gdj_wallet_ledger (
    wallet_account_id, operation_id, entry_kind, amount_half_gdj, reservation_id, metadata
  ) values (v_account.id, p_operation_id, 'spend_reserved', v_amount_half, p_reservation_id, p_metadata)
  returning * into v_existing;

  return jsonb_build_object('status', 'completed', 'entry_id', v_existing.id,
    'reservation_id', p_reservation_id, 'amount_gdj', p_amount_gdj, 'replayed', false);
end;
$$;

create or replace function public.gdj_wallet_release_reservation(
  p_reservation_id uuid,
  p_amount_gdj numeric,
  p_operation_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_account public.gdj_wallet_accounts%rowtype;
  v_existing public.gdj_wallet_ledger%rowtype;
  v_amount_half bigint;
  v_held_half bigint;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  if p_reservation_id is null or p_operation_id is null then raise exception 'Les références de réservation et d’opération sont obligatoires.'; end if;
  if p_amount_gdj is null or p_amount_gdj <= 0
    or p_amount_gdj > 4500000000000000
    or p_amount_gdj * 2 <> trunc(p_amount_gdj * 2) then
    raise exception 'Le montant libéré doit être positif et multiple de 0,5 GDJ.';
  end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then raise exception 'Les informations doivent être un objet JSON.'; end if;
  v_amount_half := (p_amount_gdj * 2)::bigint;

  select * into v_account from public.gdj_wallet_accounts where user_id = v_user_id for update;
  if not found then raise exception 'Votre portefeuille GDJ est introuvable.'; end if;

  select * into v_existing from public.gdj_wallet_ledger
  where wallet_account_id = v_account.id and operation_id = p_operation_id;
  if found then
    if v_existing.entry_kind <> 'release'
      or v_existing.amount_half_gdj <> v_amount_half
      or v_existing.reservation_id <> p_reservation_id then
      raise exception 'Cette référence est déjà utilisée pour une autre opération.';
    end if;
    return jsonb_build_object('status', 'released', 'entry_id', v_existing.id,
      'reservation_id', p_reservation_id, 'amount_gdj', p_amount_gdj, 'replayed', true);
  end if;

  select coalesce(sum(case
    when entry_kind = 'reserve' then amount_half_gdj
    when entry_kind in ('release', 'spend_reserved') then -amount_half_gdj
    else 0 end), 0)
  into v_held_half
  from public.gdj_wallet_ledger
  where wallet_account_id = v_account.id and reservation_id = p_reservation_id;

  if v_held_half < v_amount_half then raise exception 'Le montant à libérer dépasse les GDJ encore réservés.'; end if;

  insert into public.gdj_wallet_ledger (
    wallet_account_id, operation_id, entry_kind, amount_half_gdj, reservation_id, metadata
  ) values (v_account.id, p_operation_id, 'release', v_amount_half, p_reservation_id, p_metadata)
  returning * into v_existing;

  return jsonb_build_object('status', 'released', 'entry_id', v_existing.id,
    'reservation_id', p_reservation_id, 'amount_gdj', p_amount_gdj, 'replayed', false);
end;
$$;

-- Refunds are compensating entries and are restricted to MerKora admins/backend.
create or replace function public.gdj_wallet_restore_spend(
  p_spend_entry_id uuid,
  p_amount_gdj numeric,
  p_operation_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(auth.role(), '');
  v_user_id uuid := auth.uid();
  v_spend public.gdj_wallet_ledger%rowtype;
  v_account public.gdj_wallet_accounts%rowtype;
  v_existing public.gdj_wallet_ledger%rowtype;
  v_amount_half bigint;
  v_restored_half bigint;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_role <> 'service_role'
    and (v_user_id is null or not public.is_merkora_admin()) then
    raise exception 'Accès administrateur requis pour restaurer une dépense.' using errcode = '42501';
  end if;
  if p_spend_entry_id is null or p_operation_id is null then raise exception 'Les références de dépense et de restauration sont obligatoires.'; end if;
  if p_amount_gdj is null or p_amount_gdj <= 0
    or p_amount_gdj > 4500000000000000
    or p_amount_gdj * 2 <> trunc(p_amount_gdj * 2) then
    raise exception 'Le montant restauré doit être positif et multiple de 0,5 GDJ.';
  end if;
  if v_reason is null or char_length(v_reason) < 5 or char_length(v_reason) > 500 then
    raise exception 'Le motif de restauration doit contenir de 5 à 500 caractères.';
  end if;
  v_amount_half := (p_amount_gdj * 2)::bigint;

  select * into v_spend from public.gdj_wallet_ledger where id = p_spend_entry_id;
  if not found or v_spend.entry_kind not in ('spend', 'spend_reserved') then
    raise exception 'Écriture de dépense introuvable ou non restaurable.';
  end if;

  select * into v_account from public.gdj_wallet_accounts where id = v_spend.wallet_account_id for update;
  if not found then raise exception 'Portefeuille GDJ introuvable.'; end if;

  select * into v_existing from public.gdj_wallet_ledger
  where wallet_account_id = v_account.id and operation_id = p_operation_id;
  if found then
    if v_existing.entry_kind <> 'restore'
      or v_existing.amount_half_gdj <> v_amount_half
      or v_existing.reverses_entry_id <> p_spend_entry_id then
      raise exception 'Cette référence est déjà utilisée pour une autre restauration.';
    end if;
    return jsonb_build_object('status', 'restored', 'entry_id', v_existing.id,
      'amount_gdj', p_amount_gdj, 'replayed', true);
  end if;

  select coalesce(sum(amount_half_gdj), 0) into v_restored_half
  from public.gdj_wallet_ledger
  where wallet_account_id = v_account.id
    and entry_kind = 'restore'
    and reverses_entry_id = p_spend_entry_id;

  if v_restored_half + v_amount_half > v_spend.amount_half_gdj then
    raise exception 'Le montant restauré dépasse la dépense initiale.';
  end if;

  insert into public.gdj_wallet_ledger (
    wallet_account_id, operation_id, entry_kind, amount_half_gdj,
    reverses_entry_id, metadata
  ) values (
    v_account.id, p_operation_id, 'restore', v_amount_half,
    p_spend_entry_id, jsonb_build_object('reason', v_reason)
  ) returning * into v_existing;

  return jsonb_build_object('status', 'restored', 'entry_id', v_existing.id,
    'amount_gdj', p_amount_gdj, 'replayed', false);
end;
$$;

revoke all on function public.gdj_wallet_spend(numeric, uuid, jsonb) from public, anon;
revoke all on function public.gdj_wallet_reserve(numeric, uuid, uuid, jsonb) from public, anon;
revoke all on function public.gdj_wallet_settle_reservation(uuid, numeric, uuid, jsonb) from public, anon;
revoke all on function public.gdj_wallet_release_reservation(uuid, numeric, uuid, jsonb) from public, anon;
revoke all on function public.gdj_wallet_restore_spend(uuid, numeric, uuid, text) from public, anon;
grant execute on function public.gdj_wallet_spend(numeric, uuid, jsonb) to authenticated, service_role;
grant execute on function public.gdj_wallet_reserve(numeric, uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.gdj_wallet_settle_reservation(uuid, numeric, uuid, jsonb) to authenticated, service_role;
grant execute on function public.gdj_wallet_release_reservation(uuid, numeric, uuid, jsonb) to authenticated, service_role;
grant execute on function public.gdj_wallet_restore_spend(uuid, numeric, uuid, text) to authenticated, service_role;

comment on function public.gdj_wallet_spend(numeric, uuid, jsonb) is
  'Débite des GDJ disponibles avec contrôle du solde et idempotence.';
comment on function public.gdj_wallet_reserve(numeric, uuid, uuid, jsonb) is
  'Réserve des GDJ disponibles avant une prestation payante.';
comment on function public.gdj_wallet_settle_reservation(uuid, numeric, uuid, jsonb) is
  'Convertit une réservation en dépense définitive.';
comment on function public.gdj_wallet_release_reservation(uuid, numeric, uuid, jsonb) is
  'Libère les GDJ réservés lorsqu’une prestation est annulée ou échoue.';
comment on function public.gdj_wallet_restore_spend(uuid, numeric, uuid, text) is
  'Ajoute une écriture compensatoire de remboursement, limitée à l’administrateur/backend.';
