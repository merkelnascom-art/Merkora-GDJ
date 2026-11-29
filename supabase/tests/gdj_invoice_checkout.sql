-- Read-only schema contract check for the GDJ invoice checkout draft.
-- Run only after converting/applying the reviewed migration in an authorized local DB.
-- This test does not create, update or delete business rows.

begin;

do $$
begin
  if to_regclass('public.client_invoices') is null then
    raise exception 'client_invoices is missing';
  end if;
  if to_regclass('public.gdj_invoice_payments') is null then
    raise exception 'gdj_invoice_payments is missing';
  end if;
  if to_regclass('public.gdj_factory_handoff_outbox') is null then
    raise exception 'gdj_factory_handoff_outbox is missing';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'client_invoices'
      and column_name = 'gdj_payment_enabled'
  ) then raise exception 'client_invoices.gdj_payment_enabled is missing'; end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'client_invoices'
      and column_name = 'payment_status'
  ) then raise exception 'client_invoices.payment_status is missing'; end if;

  if to_regprocedure('public.pctd_accept_quote_and_create_invoice(uuid,text)') is null then
    raise exception 'pctd_accept_quote_and_create_invoice(uuid,text) is missing';
  end if;
  if to_regprocedure('public.pctd_save_quote_draft(jsonb,jsonb,jsonb)') is null then
    raise exception 'pctd_save_quote_draft(jsonb,jsonb,jsonb) is missing';
  end if;
  if to_regprocedure('public.pctd_publish_quote_draft(uuid)') is null then
    raise exception 'pctd_publish_quote_draft(uuid) is missing';
  end if;
  if to_regprocedure('public.pctd_accept_quote_and_create_invoice(uuid,text)') is null then
    raise exception 'pctd_accept_quote_and_create_invoice(uuid,text) is missing';
  end if;
  if to_regprocedure('public.gdj_pay_client_invoice(uuid,uuid)') is null then
    raise exception 'gdj_pay_client_invoice(uuid,uuid) is missing';
  end if;

  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'gdj_invoice_payments'
      and c.relrowsecurity
  ) then raise exception 'gdj_invoice_payments must have RLS enabled'; end if;

  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'gdj_factory_handoff_outbox'
      and c.relrowsecurity
  ) then raise exception 'gdj_factory_handoff_outbox must have RLS enabled'; end if;
end;
$$;

rollback;
