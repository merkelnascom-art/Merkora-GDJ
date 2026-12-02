create table if not exists public.gdj_monniz_payment_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  purpose text not null check (purpose in ('wallet_topup','invoice')),
  wallet_account_id uuid references public.gdj_wallet_accounts(id) on delete restrict,
  invoice_id uuid references public.client_invoices(id) on delete restrict,
  amount_xof bigint not null check (amount_xof >= 250),
  amount_gdj bigint not null check (amount_gdj = amount_xof * 4),
  payer_name text not null check (char_length(btrim(payer_name)) between 2 and 160),
  external_reference text not null check (char_length(btrim(external_reference)) between 3 and 200),
  status text not null default 'pending_review' check (status in ('pending_review','approved','rejected')),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  credit_id uuid references public.gdj_wallet_credits(id) on delete restrict,
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  constraint gdj_monniz_request_target check (
    (purpose='wallet_topup' and wallet_account_id is not null and invoice_id is null)
    or (purpose='invoice' and wallet_account_id is null and invoice_id is not null)
  ),
  constraint gdj_monniz_request_review_shape check (
    (status='pending_review' and reviewed_by is null and reviewed_at is null and credit_id is null)
    or (status='approved' and reviewed_by is not null and reviewed_at is not null)
    or (status='rejected' and reviewed_by is not null and reviewed_at is not null and credit_id is null)
  )
);
create unique index if not exists gdj_monniz_external_reference_once on public.gdj_monniz_payment_requests (lower(btrim(external_reference)));
create unique index if not exists gdj_monniz_one_open_invoice_request on public.gdj_monniz_payment_requests(invoice_id) where purpose='invoice' and status='pending_review';
create index if not exists gdj_monniz_user_history_idx on public.gdj_monniz_payment_requests(user_id,created_at desc);
alter table public.gdj_monniz_payment_requests enable row level security;
drop policy if exists gdj_monniz_select_own on public.gdj_monniz_payment_requests;
create policy gdj_monniz_select_own on public.gdj_monniz_payment_requests for select to authenticated using ((select auth.uid())=user_id);
revoke insert,update,delete on public.gdj_monniz_payment_requests from anon,authenticated;
grant select on public.gdj_monniz_payment_requests to authenticated;
grant all on public.gdj_monniz_payment_requests to service_role;
create table if not exists public.gdj_monniz_invoice_payments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.gdj_monniz_payment_requests(id) on delete restrict,
  invoice_id uuid not null references public.client_invoices(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  external_reference text not null unique,
  amount_xof bigint not null, amount_gdj bigint not null, payer_name text not null,
  created_at timestamptz not null default now()
);
alter table public.gdj_monniz_invoice_payments enable row level security;
drop policy if exists gdj_monniz_invoice_payments_select_own on public.gdj_monniz_invoice_payments;
create policy gdj_monniz_invoice_payments_select_own on public.gdj_monniz_invoice_payments for select to authenticated using ((select auth.uid())=user_id);
revoke insert,update,delete on public.gdj_monniz_invoice_payments from anon,authenticated;
grant select on public.gdj_monniz_invoice_payments to authenticated;
grant all on public.gdj_monniz_invoice_payments to service_role;
create or replace function public.gdj_submit_monniz_payment(p_purpose text,p_amount_xof bigint,p_payer_name text,p_external_reference text,p_idempotency_key text,p_invoice_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_wallet public.gdj_wallet_accounts%rowtype; v_invoice public.client_invoices%rowtype; v_existing public.gdj_monniz_payment_requests%rowtype; v_id uuid:=gen_random_uuid(); v_name text:=nullif(btrim(p_payer_name),''); v_ref text:=nullif(btrim(p_external_reference),''); v_key text:=nullif(btrim(p_idempotency_key),'');
begin
if v_user is null then raise exception 'Authentification requise.' using errcode='42501'; end if;
if p_purpose not in ('wallet_topup','invoice') then raise exception 'Type de paiement invalide.'; end if;
if p_amount_xof is null or p_amount_xof<250 or p_amount_xof>1000000000 then raise exception 'Montant invalide.'; end if;
if v_name is null or char_length(v_name) not between 2 and 160 then raise exception 'Nom du payeur obligatoire.'; end if;
if v_ref is null or char_length(v_ref) not between 3 and 200 then raise exception 'Référence Monniz obligatoire.'; end if;
if v_key is null or char_length(v_key) not between 8 and 160 then raise exception 'Clé de demande invalide.'; end if;
select * into v_existing from public.gdj_monniz_payment_requests where idempotency_key=v_key for update;
if found then
 if v_existing.user_id<>v_user or v_existing.purpose<>p_purpose or v_existing.amount_xof<>p_amount_xof or v_existing.payer_name<>v_name or v_existing.external_reference<>v_ref or v_existing.invoice_id is distinct from p_invoice_id then raise exception 'Cette clé de demande est déjà associée à un autre paiement.'; end if;
 return jsonb_build_object('request_id',v_existing.id,'status',v_existing.status,'replayed',true);
end if;
if p_purpose='wallet_topup' then
 if p_invoice_id is not null then raise exception 'Facture inattendue.'; end if;
 select * into v_wallet from public.gdj_wallet_accounts where user_id=v_user and status='active' for update;
 if not found then raise exception 'Portefeuille GDJ actif introuvable.'; end if;
 insert into public.gdj_monniz_payment_requests(id,user_id,purpose,wallet_account_id,amount_xof,amount_gdj,payer_name,external_reference,idempotency_key) values(v_id,v_user,'wallet_topup',v_wallet.id,p_amount_xof,p_amount_xof*4,v_name,v_ref,v_key);
else
 if p_invoice_id is null then raise exception 'Facture obligatoire.'; end if;
 select * into v_invoice from public.client_invoices where id=p_invoice_id and client_user_id=v_user for update;
 if not found then raise exception 'Facture introuvable.'; end if;
 if v_invoice.payment_status<>'unpaid' or v_invoice.currency<>'XOF' or v_invoice.total_amount<>p_amount_xof then raise exception 'Le montant ou le statut de la facture ne correspond pas.'; end if;
 insert into public.gdj_monniz_payment_requests(id,user_id,purpose,invoice_id,amount_xof,amount_gdj,payer_name,external_reference,idempotency_key) values(v_id,v_user,'invoice',p_invoice_id,p_amount_xof,p_amount_xof*4,v_name,v_ref,v_key);
end if;
return jsonb_build_object('request_id',v_id,'status','pending_review','replayed',false);
end; $$;
revoke all on function public.gdj_submit_monniz_payment(text,bigint,text,text,text,uuid) from public,anon;
grant execute on function public.gdj_submit_monniz_payment(text,bigint,text,text,text,uuid) to authenticated;
create or replace function public.gdj_admin_pending_monniz_payments()
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_rows jsonb;
begin
if auth.uid() is null or not public.is_merkora_admin() then raise exception 'Accès administrateur requis.' using errcode='42501'; end if;
select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at asc),'[]'::jsonb) into v_rows from (
select r.id,r.purpose,r.amount_xof,r.amount_gdj,r.payer_name,r.external_reference,r.status,r.created_at,p.display_name,a.wallet_number,i.invoice_number
from public.gdj_monniz_payment_requests r left join public.user_profiles p on p.user_id=r.user_id left join public.gdj_wallet_accounts a on a.id=r.wallet_account_id left join public.client_invoices i on i.id=r.invoice_id
where r.status='pending_review' order by r.created_at asc limit 100) q;
return v_rows; end; $$;
revoke all on function public.gdj_admin_pending_monniz_payments() from public,anon;
grant execute on function public.gdj_admin_pending_monniz_payments() to authenticated;
create or replace function public.gdj_admin_review_monniz_payment(p_request_id uuid,p_decision text,p_review_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_request public.gdj_monniz_payment_requests%rowtype; v_credit jsonb; v_note text:=nullif(btrim(p_review_note),''); v_invoice public.client_invoices%rowtype;
begin
if auth.uid() is null or not public.is_merkora_admin() then raise exception 'Accès administrateur requis.' using errcode='42501'; end if;
if p_decision not in ('approve','reject') then raise exception 'Décision invalide.'; end if;
if p_decision='reject' and (v_note is null or char_length(v_note) not between 5 and 500) then raise exception 'Un motif de refus de 5 à 500 caractères est obligatoire.'; end if;
select * into v_request from public.gdj_monniz_payment_requests where id=p_request_id for update;
if not found then raise exception 'Demande Monniz introuvable.'; end if;
if v_request.status<>'pending_review' then raise exception 'Cette demande a déjà été traitée.'; end if;
if p_decision='reject' then update public.gdj_monniz_payment_requests set status='rejected',review_note=v_note,reviewed_by=auth.uid(),reviewed_at=now() where id=v_request.id; return jsonb_build_object('status','rejected','request_id',v_request.id); end if;
if v_request.purpose='wallet_topup' then
v_credit:=public.gdj_wallet_credit((select wallet_number from public.gdj_wallet_accounts where id=v_request.wallet_account_id),v_request.amount_gdj,'purchased','monniz-payment:'||v_request.id::text,'Recharge Monniz vérifiée manuellement par un administrateur.','MONNIZ:'||v_request.external_reference);
update public.gdj_monniz_payment_requests set status='approved',credit_id=(v_credit->>'credit_id')::uuid,review_note=v_note,reviewed_by=auth.uid(),reviewed_at=now() where id=v_request.id;
return jsonb_build_object('status','approved','purpose','wallet_topup','credit',v_credit);
end if;
select * into v_invoice from public.client_invoices where id=v_request.invoice_id and client_user_id=v_request.user_id for update;
if not found or v_invoice.payment_status<>'unpaid' or v_invoice.total_amount<>v_request.amount_xof then raise exception 'La facture a changé ou ne peut plus être réglée.'; end if;
update public.client_invoices set payment_status='paid',paid_at=now() where id=v_invoice.id and payment_status='unpaid';
if not found then raise exception 'La facture a déjà été réglée.'; end if;
insert into public.gdj_monniz_invoice_payments(request_id,invoice_id,user_id,external_reference,amount_xof,amount_gdj,payer_name) values(v_request.id,v_invoice.id,v_request.user_id,v_request.external_reference,v_request.amount_xof,v_request.amount_gdj,v_request.payer_name);
update public.gdj_monniz_payment_requests set status='approved',review_note=v_note,reviewed_by=auth.uid(),reviewed_at=now() where id=v_request.id;
return jsonb_build_object('status','approved','purpose','invoice','invoice_id',v_invoice.id);
end; $$;
revoke all on function public.gdj_admin_review_monniz_payment(uuid,text,text) from public,anon;
grant execute on function public.gdj_admin_review_monniz_payment(uuid,text,text) to authenticated;
