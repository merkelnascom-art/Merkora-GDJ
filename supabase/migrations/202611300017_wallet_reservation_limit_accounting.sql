-- Ensure reservation settlement/release participates in the same per-user lock.
-- Settling a same-day reservation must not count it twice; settling an older
-- reservation counts as an outflow for the current day.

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
  v_same_day_reservation_active boolean := false;
begin
  if new.entry_kind not in ('spend', 'transfer_out', 'reserve', 'spend_reserved', 'release') then
    return new;
  end if;

  select a.user_id into v_user_id
  from public.gdj_wallet_accounts a
  where a.id = new.wallet_account_id;

  if v_user_id is null then
    raise exception 'Compte GDJ introuvable pour le contrôle des plafonds.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

  -- Releasing a reservation changes the amount currently reserved, but is not
  -- itself an outflow. The lock ensures subsequent operations see the release.
  if new.entry_kind = 'release' then
    return new;
  end if;

  select l.max_single_outflow_half_gdj, l.daily_outflow_limit_half_gdj
    into v_max_single, v_daily_limit
  from public.merkora_wallet_limits l
  where l.user_id = v_user_id;

  if not found then
    return new;
  end if;

  if new.entry_kind in ('spend', 'transfer_out', 'reserve')
     and v_max_single is not null
     and new.amount_half_gdj > v_max_single then
    raise exception 'Cette opération dépasse ton plafond GDJ par opération.';
  end if;

  if v_daily_limit is not null then
    v_day_start := (
      pg_catalog.date_trunc('day', pg_catalog.now() at time zone 'UTC')
      at time zone 'UTC'
    );

    if new.entry_kind = 'spend_reserved' then
      select exists (
        select 1
        from public.gdj_wallet_ledger reservation
        where reservation.wallet_account_id = new.wallet_account_id
          and reservation.reservation_id = new.reservation_id
          and reservation.entry_kind = 'reserve'
          and reservation.created_at >= v_day_start
          and not exists (
            select 1
            from public.gdj_wallet_ledger resolution
            where resolution.wallet_account_id = reservation.wallet_account_id
              and resolution.reservation_id = reservation.reservation_id
              and resolution.entry_kind in ('release', 'spend_reserved')
          )
      ) into v_same_day_reservation_active;

      -- The active same-day reservation was already included in daily usage
      -- and passed the cap when it was created. The settlement only converts
      -- that reserved amount into an actual spend.
      if v_same_day_reservation_active then
        return new;
      end if;
    end if;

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
  'Contrôle les plafonds GDJ avec verrouillage par utilisateur et prise en compte exacte des dépenses, réservations, règlements et libérations.';
