-- MerKora GDJ: public wallet reference + six-digit wallet PIN.
-- Additive only: legacy wallet_number and all financial history are preserved.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create sequence if not exists public.gdj_wallet_reference_seq
  as integer minvalue 0 maxvalue 999999 start 0 cycle;

alter table public.gdj_wallet_accounts
  add column if not exists gdj_reference text;

create unique index if not exists gdj_wallet_accounts_gdj_reference_uidx
  on public.gdj_wallet_accounts(gdj_reference)
  where gdj_reference is not null;

alter table public.gdj_wallet_accounts
  drop constraint if exists gdj_wallet_accounts_gdj_reference_format_check;
alter table public.gdj_wallet_accounts
  add constraint gdj_wallet_accounts_gdj_reference_format_check
  check (gdj_reference is null or gdj_reference ~ '^G[0-9]{3}D[0-9]{3}J$');

create or replace function private.gdj_assign_wallet_reference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number integer;
  v_candidate text;
begin
  if new.gdj_reference is not null then
    if new.gdj_reference !~ '^G[0-9]{3}D[0-9]{3}J$' then
      raise exception 'Référence GDJ invalide.';
    end if;
    return new;
  end if;
  loop
    v_number := nextval('public.gdj_wallet_reference_seq');
    v_candidate := 'G' || lpad((v_number / 1000)::text, 3, '0')
      || 'D' || lpad((v_number % 1000)::text, 3, '0') || 'J';
    exit when not exists (
      select 1 from public.gdj_wallet_accounts a where a.gdj_reference = v_candidate
    );
  end loop;
  new.gdj_reference := v_candidate;
  return new;
end;
$$;

drop trigger if exists gdj_assign_wallet_reference on public.gdj_wallet_accounts;
create trigger gdj_assign_wallet_reference
before insert or update of gdj_reference on public.gdj_wallet_accounts
for each row execute function private.gdj_assign_wallet_reference();

update public.gdj_wallet_accounts
set gdj_reference = null
where gdj_reference is null;

create table if not exists private.gdj_wallet_security (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null,
  failed_attempts smallint not null default 0 check (failed_attempts between 0 and 5),
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.gdj_wallet_security enable row level security;
revoke all on private.gdj_wallet_security from public, anon, authenticated, service_role;

create or replace function private.gdj_wallet_pin_check(p_pin text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_security private.gdj_wallet_security%rowtype;
  v_attempts smallint;
begin
  if v_user_id is null then return false; end if;
  select * into v_security
  from private.gdj_wallet_security
  where user_id = v_user_id
  for update;
  if not found then return false; end if;
  if v_security.locked_until is not null and v_security.locked_until > now() then
    return false;
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}$'
     or extensions.crypt(p_pin, v_security.pin_hash) <> v_security.pin_hash then
    v_attempts := least(v_security.failed_attempts + 1, 5);
    update private.gdj_wallet_security
    set failed_attempts = v_attempts,
        locked_until = case when v_attempts >= 5 then now() + interval '15 minutes' else null end,
        updated_at = now()
    where user_id = v_user_id;
    return false;
  end if;
  update private.gdj_wallet_security
  set failed_attempts = 0, locked_until = null, updated_at = now()
  where user_id = v_user_id;
  return true;
end;
$$;
revoke all on function private.gdj_wallet_pin_check(text) from public, anon, authenticated;

create or replace function public.gdj_wallet_pin_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_security private.gdj_wallet_security%rowtype;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  select * into v_security from private.gdj_wallet_security where user_id = v_user_id;
  return jsonb_build_object(
    'configured', found,
    'locked_until', case when found then v_security.locked_until else null end
  );
end;
$$;
revoke all on function public.gdj_wallet_pin_status() from public, anon;
grant execute on function public.gdj_wallet_pin_status() to authenticated;

create or replace function public.gdj_wallet_set_pin(p_new_pin text, p_current_pin text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_security private.gdj_wallet_security%rowtype;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  if p_new_pin is null or p_new_pin !~ '^[0-9]{6}$' then
    raise exception 'Le code portefeuille doit contenir exactement six chiffres.' using errcode = '22023';
  end if;
  perform 1 from public.gdj_wallet_accounts where user_id = v_user_id and status = 'active';
  if not found then raise exception 'Portefeuille GDJ actif introuvable.'; end if;

  select * into v_security from private.gdj_wallet_security where user_id = v_user_id for update;
  if found then
    if not private.gdj_wallet_pin_check(p_current_pin) then
      return jsonb_build_object('status', 'pin_invalid');
    end if;
    update private.gdj_wallet_security
    set pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf', 12)),
        failed_attempts = 0, locked_until = null, updated_at = now()
    where user_id = v_user_id;
  else
    insert into private.gdj_wallet_security(user_id, pin_hash)
    values (v_user_id, extensions.crypt(p_new_pin, extensions.gen_salt('bf', 12)));
  end if;
  return jsonb_build_object('status', 'configured');
end;
$$;
revoke all on function public.gdj_wallet_set_pin(text,text) from public, anon;
grant execute on function public.gdj_wallet_set_pin(text,text) to authenticated;

-- Preserve legacy wallet numbers, while returning the new public reference.
do $$
declare
  v_def text;
begin
  v_def := pg_get_functiondef('public.gdj_get_wallet_summary()'::regprocedure);
  v_def := replace(v_def,
    '''wallet_number'', v_account.wallet_number,',
    '''wallet_number'', v_account.wallet_number, ''gdj_reference'', v_account.gdj_reference,');
  if position('gdj_reference' in v_def) = 0 then raise exception 'Impossible de mettre à jour le résumé GDJ.'; end if;
  execute v_def;

  v_def := pg_get_functiondef('public.gdj_lookup_wallet_recipient(text)'::regprocedure);
  v_def := replace(v_def,
    'where wallet_number = upper(btrim(p_wallet_number))',
    'where (wallet_number = upper(btrim(p_wallet_number)) or gdj_reference = upper(btrim(p_wallet_number)))');
  v_def := replace(v_def,
    '''wallet_number'', v_account.wallet_number,',
    '''wallet_number'', v_account.gdj_reference, ''legacy_wallet_number'', v_account.wallet_number,');
  if position('gdj_reference' in v_def) = 0 then raise exception 'Impossible de mettre à jour la recherche de destinataire GDJ.'; end if;
  execute v_def;

  -- The transfer RPC accepts both the old identifier and the new G123D456J reference.
  v_def := pg_get_functiondef('public.gdj_transfer_gdj(text,bigint,text)'::regprocedure);
  v_def := replace(v_def,
    'public.gdj_transfer_gdj(p_recipient_wallet_number text, p_amount_gdj bigint, p_idempotency_key text)',
    'public.gdj_transfer_gdj(p_recipient_wallet_number text, p_amount_gdj bigint, p_idempotency_key text, p_pin text)');
  v_def := replace(v_def,
    'where wallet_number = upper(btrim(p_recipient_wallet_number));',
    'where (wallet_number = upper(btrim(p_recipient_wallet_number)) or gdj_reference = upper(btrim(p_recipient_wallet_number)));');
  v_def := replace(v_def, 'v_recipient.wallet_number', 'v_recipient.gdj_reference');
  v_def := replace(v_def,
    '  v_amount_half := p_amount_gdj * 2;',
    '  if not private.gdj_wallet_pin_check(p_pin) then return jsonb_build_object(''status'', ''pin_invalid''); end if;' || chr(10) ||
    '  v_amount_half := p_amount_gdj * 2;');
  execute v_def;
  revoke all on function public.gdj_transfer_gdj(text,bigint,text) from public, anon, authenticated;
  revoke all on function public.gdj_transfer_gdj(text,bigint,text,text) from public, anon;
  grant execute on function public.gdj_transfer_gdj(text,bigint,text,text) to authenticated;

  -- The shared debit primitive requires a PIN. All user-initiated callers below
  -- are upgraded to pass it; the old three-argument entry point is disabled.
  v_def := pg_get_functiondef('public.gdj_wallet_spend(numeric,uuid,jsonb)'::regprocedure);
  v_def := replace(v_def,
    'public.gdj_wallet_spend(p_amount_gdj numeric, p_operation_id uuid, p_metadata jsonb DEFAULT ''{}''::jsonb)',
    'public.gdj_wallet_spend(p_amount_gdj numeric, p_operation_id uuid, p_pin text, p_metadata jsonb DEFAULT ''{}''::jsonb)');
  v_def := replace(v_def,
    '  if p_operation_id is null then',
    '  if not private.gdj_wallet_pin_check(p_pin) then return jsonb_build_object(''status'', ''pin_invalid''); end if;' || chr(10) ||
    '  if p_operation_id is null then');
  execute v_def;
  revoke all on function public.gdj_wallet_spend(numeric,uuid,jsonb) from public, anon, authenticated;
  revoke all on function public.gdj_wallet_spend(numeric,uuid,text,jsonb) from public, anon, authenticated;

  -- Invoice checkout: pass the PIN into every line-level debit and preserve the
  -- failed-attempt counter by returning a result rather than raising an exception.
  v_def := pg_get_functiondef('public.gdj_pay_client_invoice(uuid,uuid)'::regprocedure);
  v_def := replace(v_def,
    'public.gdj_pay_client_invoice(p_invoice_id uuid, p_operation_id uuid)',
    'public.gdj_pay_client_invoice(p_invoice_id uuid, p_operation_id uuid, p_pin text)');
  v_def := replace(v_def,
    '        v_line_operation_id,' || chr(10) || '        jsonb_build_object(',
    '        v_line_operation_id,' || chr(10) || '        p_pin,' || chr(10) || '        jsonb_build_object(');
  v_def := replace(v_def,
    '      v_line_ledger_entry_id := nullif(v_line_spend ->> ''entry_id'', '''')::uuid;',
    '      if v_line_spend ->> ''status'' = ''pin_invalid'' then return jsonb_build_object(''status'', ''pin_invalid''); end if;' || chr(10) ||
    '      v_line_ledger_entry_id := nullif(v_line_spend ->> ''entry_id'', '''')::uuid;');
  execute v_def;
  revoke all on function public.gdj_pay_client_invoice(uuid,uuid) from public, anon, authenticated;
  revoke all on function public.gdj_pay_client_invoice(uuid,uuid,text) from public, anon;
  grant execute on function public.gdj_pay_client_invoice(uuid,uuid,text) to authenticated;

  -- Subscription purchase.
  v_def := pg_get_functiondef('public.gdj_purchase_subscription(text,text,uuid,text)'::regprocedure);
  v_def := replace(v_def,
    'public.gdj_purchase_subscription(p_plan_id text, p_billing_period text, p_operation_id uuid, p_organization_name text DEFAULT NULL::text)',
    'public.gdj_purchase_subscription(p_plan_id text, p_billing_period text, p_operation_id uuid, p_pin text, p_organization_name text DEFAULT NULL::text)');
  v_def := replace(v_def,
    'v_price_gdj, p_operation_id,' || chr(10) || '    jsonb_build_object(',
    'v_price_gdj, p_operation_id, p_pin,' || chr(10) || '    jsonb_build_object(');
  v_def := replace(v_def,
    '  v_ledger_entry_id := nullif(v_spend ->> ''entry_id'', '''')::uuid;',
    '  if v_spend ->> ''status'' = ''pin_invalid'' then return jsonb_build_object(''status'', ''pin_invalid''); end if;' || chr(10) ||
    '  v_ledger_entry_id := nullif(v_spend ->> ''entry_id'', '''')::uuid;');
  execute v_def;
  revoke all on function public.gdj_purchase_subscription(text,text,uuid,text) from public, anon, authenticated;
  revoke all on function public.gdj_purchase_subscription(text,text,uuid,text,text) from public, anon;
  grant execute on function public.gdj_purchase_subscription(text,text,uuid,text,text) to authenticated;

  -- Subscription renewal.
  v_def := pg_get_functiondef('public.gdj_renew_subscription(uuid)'::regprocedure);
  v_def := replace(v_def,
    'public.gdj_renew_subscription(p_operation_id uuid)',
    'public.gdj_renew_subscription(p_operation_id uuid, p_pin text)');
  v_def := replace(v_def,
    'v_subscription.price_gdj, p_operation_id,' || chr(10) || '    jsonb_build_object(',
    'v_subscription.price_gdj, p_operation_id, p_pin,' || chr(10) || '    jsonb_build_object(');
  v_def := replace(v_def,
    '  v_ledger_entry_id := nullif(v_spend ->> ''entry_id'', '''')::uuid;',
    '  if v_spend ->> ''status'' = ''pin_invalid'' then return jsonb_build_object(''status'', ''pin_invalid''); end if;' || chr(10) ||
    '  v_ledger_entry_id := nullif(v_spend ->> ''entry_id'', '''')::uuid;');
  execute v_def;
  revoke all on function public.gdj_renew_subscription(uuid) from public, anon, authenticated;
  revoke all on function public.gdj_renew_subscription(uuid,text) from public, anon;
  grant execute on function public.gdj_renew_subscription(uuid,text) to authenticated;
end;
$$;

comment on column public.gdj_wallet_accounts.gdj_reference is
  'Référence publique MerKora GDJ au format G123D456J ; wallet_number reste conservé pour compatibilité historique.';
comment on table private.gdj_wallet_security is
  'Hash bcrypt du PIN portefeuille à six chiffres, compteurs anti-bruteforce et verrouillage temporaire. Aucun PIN en clair.';
