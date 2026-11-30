-- Serialize concurrent wallet outflows and calculate daily usage across a user's wallet.
-- Outstanding reservations count until released or spent; spend_reserved is counted as a real outflow.
-- No existing ledger entries or balances are modified.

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
  v_day_start timestamptz;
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

  -- One transaction at a time per user prevents simultaneous operations from
  -- both observing the same daily balance and exceeding the configured limit.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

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
    v_day_start := (
      pg_catalog.date_trunc('day', pg_catalog.now() at time zone 'UTC')
      at time zone 'UTC'
    );

    select coalesce(sum(
      case
        when e.entry_kind in ('spend', 'transfer_out', 'spend_reserved')
          then e.amount_half_gdj
        when e.entry_kind = 'reserve'
          and not exists (
            select 1
            from public.gdj_wallet_ledger resolution
            where resolution.wallet_account_id = e.wallet_account_id
              and resolution.reservation_id = e.reservation_id
              and resolution.entry_kind in ('release', 'spend_reserved')
          )
          then e.amount_half_gdj
        else 0
      end
    ), 0)
      into v_daily_used
    from public.gdj_wallet_ledger e
    join public.gdj_wallet_accounts a on a.id = e.wallet_account_id
    where a.user_id = v_user_id
      and e.created_at >= v_day_start
      and e.entry_kind in ('spend', 'transfer_out', 'spend_reserved', 'reserve');

    if v_daily_used + new.amount_half_gdj > v_daily_limit then
      raise exception 'Cette opération dépasserait ton plafond quotidien GDJ.';
    end if;
  end if;

  return new;
end;
$$;

comment on function private.enforce_merkora_wallet_limits() is
  'Contrôle les plafonds par opération et par jour, avec verrouillage transactionnel par utilisateur et prise en compte des réservations actives.';
