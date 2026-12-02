-- Permit a subscription-covered project to be accepted at a zero invoice total.
-- The project entitlement is still consumed by the quote-decision trigger.
-- A paid-via-subscription invoice and factory outbox row are recorded without a wallet debit.

alter table public.gdj_factory_handoff_outbox
  alter column invoice_payment_id drop not null;

alter table public.client_invoices
  drop constraint if exists client_invoices_total_amount_check;
alter table public.client_invoices
  add constraint client_invoices_total_amount_check check (total_amount >= 0);

alter table public.client_project_launches
  drop constraint if exists client_project_launches_required_amount_check;
alter table public.client_project_launches
  add constraint client_project_launches_required_amount_check check (required_amount >= 0);

alter table public.client_project_launches
  drop constraint if exists client_project_launches_invoice_total_at_launch_check;
alter table public.client_project_launches
  add constraint client_project_launches_invoice_total_at_launch_check check (invoice_total_at_launch >= 0);

alter table public.client_project_launches
  drop constraint if exists client_project_launches_confirmed_amount_at_launch_check;
alter table public.client_project_launches
  add constraint client_project_launches_confirmed_amount_at_launch_check check (confirmed_amount_at_launch >= 0);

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
  v_request_id uuid;
  v_has_order_entitlement boolean := false;
begin
  if v_user_id is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  if p_quote_version_id is null or char_length(coalesce(p_message, '')) > 2000 then
    raise exception 'Version de devis ou commentaire invalide.';
  end if;
  select * into v_version from public.client_quote_versions
  where id = p_quote_version_id and client_user_id = v_user_id for update;
  if not found or v_version.published_at is null or v_version.valid_until < current_date then
    raise exception 'Ce devis est introuvable, non publié ou expiré.';
  end if;
  select q.request_id into v_request_id from public.client_quotes q
  where q.id = v_version.quote_id and q.client_user_id = v_user_id for update;
  if v_request_id is null then raise exception 'Le groupe de devis est introuvable.'; end if;
  if exists (
    select 1 from public.client_quote_versions newer
    where newer.quote_id = v_version.quote_id and newer.client_user_id = v_user_id
      and newer.published_at is not null and newer.version_number > v_version.version_number
  ) then raise exception 'Une version plus récente du devis est disponible.'; end if;
  select * into v_decision from public.client_quote_decisions
  where quote_version_id = v_version.id and client_user_id = v_user_id limit 1;
  v_decision_exists := found;
  if v_decision_exists and v_decision.decision <> 'accepted' then
    raise exception 'Une réponse existe déjà pour cette version. Attendez une nouvelle version du devis.';
  end if;
  select * into v_invoice from public.client_invoices where quote_version_id = v_version.id;
  if found then
    return jsonb_build_object('status','already_created','invoice_id',v_invoice.id,
      'invoice_number',v_invoice.invoice_number,'total_xof',v_invoice.total_amount,
      'total_gdj',v_invoice.total_amount*4,'payment_status',v_invoice.payment_status);
  end if;
  v_quote := coalesce(v_version.snapshot -> 'quote', v_version.snapshot);
  if coalesce((v_quote ->> 'customerCanAccept')::boolean,false) is not true then
    raise exception 'Le PCTD n’a pas autorisé l’acceptation de cette proposition.';
  end if;
  v_total_xof := nullif(v_quote ->> 'customerTotalXof','')::bigint;
  v_total_gdj := nullif(v_quote ->> 'customerTotalGdj','')::bigint;
  if v_total_xof is null or v_total_gdj is null or v_total_xof < 0
    or v_total_gdj <> v_total_xof*4 or v_version.total_amount <> v_total_xof then
    raise exception 'Le total FCFA/GDJ du snapshot PCTD est incohérent.';
  end if;
  if not v_decision_exists then
    insert into public.client_quote_decisions(quote_version_id,client_user_id,decision,message)
    values(v_version.id,v_user_id,'accepted',coalesce(p_message,''));
  end if;
  if v_total_xof = 0 then
    if v_quote -> 'subscriptionCoverage' is null
      or coalesce(v_quote ->> 'commercialMode','') not in ('packaged_product','custom_modular') then
      raise exception 'Un devis à zéro doit être entièrement couvert par un droit de projet valide.';
    end if;
    select exists (
      select 1 from public.client_project_order_entitlements e
      where e.request_id = v_request_id and e.user_id = v_user_id and e.quote_version_id = v_version.id
    ) into v_has_order_entitlement;
    if not v_has_order_entitlement then
      raise exception 'Le droit de commande inclus n’a pas pu être réservé. Le devis doit être recalculé.';
    end if;
  end if;
  v_invoice_number := 'MK-' || to_char(now(),'YYYYMMDD') || '-' ||
    lpad(nextval('public.gdj_invoice_number_seq')::text,6,'0');
  insert into public.client_invoices(
    quote_version_id,client_user_id,invoice_number,description,currency,total_amount,
    due_date,created_by,gdj_payment_enabled,payment_status,paid_at
  ) values (
    v_version.id,v_user_id,v_invoice_number,
    case when v_total_xof=0 then 'Projet pris en charge par abonnement MerKora' else 'Projet MerKora' end,
    'XOF',v_total_xof,case when v_total_xof=0 then null else current_date+15 end,
    v_user_id,v_total_xof>0,case when v_total_xof=0 then 'paid' else 'unpaid' end,
    case when v_total_xof=0 then now() else null end
  ) returning * into v_invoice;
  if v_total_xof = 0 then
    insert into public.client_project_launches(
      request_id,client_user_id,quote_version_id,invoice_id,launched_by,
      required_amount,invoice_total_at_launch,confirmed_amount_at_launch
    ) values(v_request_id,v_user_id,v_version.id,v_invoice.id,v_user_id,0,0,0);
    insert into public.gdj_factory_handoff_outbox(invoice_payment_id,invoice_id,client_user_id,status)
    values(null,v_invoice.id,v_user_id,'pending');
    update public.gdj_factory_handoff_outbox o
    set launch_mode = r.factory_launch_mode,
        dispatch_budget_approved_at = r.factory_dispatch_budget_approved_at,
        dispatch_budget_approved_by = r.factory_dispatch_budget_approved_by,
        dispatch_budget_limit_xof = r.factory_dispatch_budget_limit_xof
    from public.client_requests r
    where o.invoice_id = v_invoice.id and r.id = v_request_id;
  end if;
  return jsonb_build_object(
    'status',case when v_total_xof=0 then 'subscription_covered' else 'invoice_created' end,
    'decision','accepted','invoice_id',v_invoice.id,'invoice_number',v_invoice.invoice_number,
    'total_xof',v_total_xof,'total_gdj',v_total_gdj,
    'payment_status',case when v_total_xof=0 then 'paid' else 'unpaid' end,
    'project_launch_recorded',v_total_xof=0
  );
end;
$$;
