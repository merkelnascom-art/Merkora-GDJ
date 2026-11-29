-- Isolated-test bootstrap for the pre-existing MerKora client request,
-- versioned quote, invoice, payment review and project launch workflow.
-- Schema only: no customer rows or auth users are copied.
-- Definitions mirror the audited legacy schema; RLS is enabled throughout.

create table if not exists public.client_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  user_email text not null,
  project_id text not null check (char_length(project_id) between 3 and 160),
  project_title text not null check (char_length(project_title) between 1 and 160),
  payload jsonb not null default '{}'::jsonb,
  admin_status text not null default 'to_review'
    check (admin_status in ('to_review','verified','changes_requested','negotiation','accepted','in_progress','delivered','rejected')),
  admin_note text not null default '' check (char_length(admin_note) <= 1200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.client_quotes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.client_requests(id) on delete restrict,
  client_user_id uuid not null references auth.users(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.client_quote_versions (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.client_quotes(id) on delete restrict,
  client_user_id uuid not null references auth.users(id) on delete restrict,
  version_number integer not null check (version_number > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  currency text not null default 'XOF' check (currency ~ '^[A-Z]{3}$'),
  total_amount bigint not null check (total_amount >= 0),
  valid_until date not null,
  published_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (quote_id, version_number),
  check (published_at is null or valid_until >= (published_at at time zone 'UTC')::date)
);

create table if not exists public.client_quote_decisions (
  id uuid primary key default gen_random_uuid(),
  quote_version_id uuid not null references public.client_quote_versions(id) on delete restrict,
  client_user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  decision text not null check (decision in ('accepted','declined','changes_requested','negotiation')),
  message text not null default '' check (char_length(message) <= 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.client_invoices (
  id uuid primary key default gen_random_uuid(),
  quote_version_id uuid not null unique references public.client_quote_versions(id) on delete restrict,
  client_user_id uuid not null references auth.users(id) on delete restrict,
  invoice_number text not null unique check (char_length(invoice_number) between 3 and 64),
  description text not null default '' check (char_length(description) <= 2000),
  currency text not null default 'XOF' check (currency ~ '^[A-Z]{3}$'),
  total_amount bigint not null check (total_amount > 0),
  due_date date,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.client_payment_declarations (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.client_invoices(id) on delete restrict,
  client_user_id uuid not null references auth.users(id) on delete restrict,
  amount bigint not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash','mtn_momo','moov_money','celtiis_cash','bank_transfer','other')),
  paid_at timestamptz not null,
  transaction_reference text not null default '' check (char_length(transaction_reference) <= 160),
  client_note text not null default '' check (char_length(client_note) <= 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.client_payment_reviews (
  id uuid primary key default gen_random_uuid(),
  payment_declaration_id uuid not null unique references public.client_payment_declarations(id) on delete restrict,
  invoice_id uuid not null references public.client_invoices(id) on delete restrict,
  client_user_id uuid not null references auth.users(id) on delete restrict,
  status text not null check (status in ('confirmed','rejected')),
  review_note text not null default '' check (char_length(review_note) <= 1000),
  reviewed_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.client_project_launches (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.client_requests(id) on delete restrict,
  client_user_id uuid not null references auth.users(id) on delete restrict,
  quote_version_id uuid not null references public.client_quote_versions(id) on delete restrict,
  invoice_id uuid not null references public.client_invoices(id) on delete restrict,
  launched_by uuid not null references auth.users(id) on delete restrict,
  required_amount bigint not null check (required_amount > 0),
  invoice_total_at_launch bigint not null check (invoice_total_at_launch > 0),
  confirmed_amount_at_launch bigint not null check (confirmed_amount_at_launch > 0),
  launch_message text not null default 'Votre projet a officiellement commencé. Vous pouvez suivre son avancement depuis votre espace client.'
    check (char_length(launch_message) between 1 and 1200),
  launched_at timestamptz not null default now(),
  check (required_amount <= invoice_total_at_launch),
  check (confirmed_amount_at_launch >= required_amount),
  check (confirmed_amount_at_launch <= invoice_total_at_launch)
);

create index if not exists client_requests_user_created_idx on public.client_requests(user_id, created_at desc);
create index if not exists client_quote_versions_client_created_idx on public.client_quote_versions(client_user_id, created_at desc);
create index if not exists client_invoices_client_created_idx on public.client_invoices(client_user_id, created_at desc);
create index if not exists client_payment_declarations_invoice_idx on public.client_payment_declarations(invoice_id, created_at desc);

alter table public.client_requests enable row level security;
alter table public.client_quotes enable row level security;
alter table public.client_quote_versions enable row level security;
alter table public.client_quote_decisions enable row level security;
alter table public.client_invoices enable row level security;
alter table public.client_payment_declarations enable row level security;
alter table public.client_payment_reviews enable row level security;
alter table public.client_project_launches enable row level security;

create policy client_requests_select_own_or_admin on public.client_requests
for select to authenticated using (user_id = (select auth.uid()) or public.is_merkora_admin());
create policy client_requests_insert_own on public.client_requests
for insert to authenticated with check (user_id = (select auth.uid()));
create policy client_requests_update_admin on public.client_requests
for update to authenticated using (public.is_merkora_admin())
with check (public.is_merkora_admin() and (
  admin_status <> 'in_progress' or exists (
    select 1 from public.client_project_launches l
    where l.request_id = client_requests.id and l.client_user_id = client_requests.user_id
  )
));

create policy client_quotes_select_own_or_admin on public.client_quotes
for select to authenticated using (client_user_id = (select auth.uid()) or public.is_merkora_admin());
create policy client_quotes_insert_admin on public.client_quotes
for insert to authenticated with check (
  public.is_merkora_admin() and created_by = (select auth.uid()) and exists (
    select 1 from public.client_requests r where r.id = public.client_quotes.request_id and r.user_id = public.client_quotes.client_user_id
  )
);

create policy client_quote_versions_select_own_published_or_admin on public.client_quote_versions
for select to authenticated using (
  (client_user_id = (select auth.uid()) and published_at is not null) or public.is_merkora_admin()
);
create policy client_quote_versions_insert_admin on public.client_quote_versions
for insert to authenticated with check (
  public.is_merkora_admin() and created_by = (select auth.uid()) and exists (
    select 1 from public.client_quotes q where q.id = public.client_quote_versions.quote_id and q.client_user_id = public.client_quote_versions.client_user_id
  )
);

create policy client_quote_decisions_select_own_or_admin on public.client_quote_decisions
for select to authenticated using (client_user_id = (select auth.uid()) or public.is_merkora_admin());
create policy client_quote_decisions_insert_own_published on public.client_quote_decisions
for insert to authenticated with check (
  client_user_id = (select auth.uid()) and exists (
    select 1 from public.client_quote_versions v where v.id = quote_version_id
      and v.client_user_id = (select auth.uid()) and v.published_at is not null and v.valid_until >= current_date
  )
);

create policy client_invoices_select_own_or_admin on public.client_invoices
for select to authenticated using (client_user_id = (select auth.uid()) or public.is_merkora_admin());
create policy client_invoices_insert_admin_accepted_quote on public.client_invoices
for insert to authenticated with check (
  public.is_merkora_admin() and created_by = (select auth.uid()) and exists (
    select 1 from public.client_quote_versions v
    join public.client_quote_decisions d on d.quote_version_id = v.id
    where v.id = public.client_invoices.quote_version_id and v.client_user_id = public.client_invoices.client_user_id
      and v.published_at is not null and d.client_user_id = public.client_invoices.client_user_id and d.decision = 'accepted'
  )
);

create policy client_payment_declarations_select_own_or_admin on public.client_payment_declarations
for select to authenticated using (client_user_id = (select auth.uid()) or public.is_merkora_admin());
create policy client_payment_declarations_insert_own on public.client_payment_declarations
for insert to authenticated with check (
  client_user_id = (select auth.uid()) and exists (
    select 1 from public.client_invoices i where i.id = invoice_id and i.client_user_id = (select auth.uid())
  )
);

create policy client_payment_reviews_select_own_or_admin on public.client_payment_reviews
for select to authenticated using (client_user_id = (select auth.uid()) or public.is_merkora_admin());
create policy client_payment_reviews_insert_admin on public.client_payment_reviews
for insert to authenticated with check (
  public.is_merkora_admin() and reviewed_by = (select auth.uid()) and exists (
    select 1 from public.client_payment_declarations p
    where p.id = public.client_payment_reviews.payment_declaration_id and p.invoice_id = public.client_payment_reviews.invoice_id and p.client_user_id = public.client_payment_reviews.client_user_id
  )
);

create policy client_project_launches_select_own_or_admin on public.client_project_launches
for select to authenticated using (client_user_id = (select auth.uid()) or public.is_merkora_admin());
create policy client_project_launches_insert_admin on public.client_project_launches
for insert to authenticated with check (
  public.is_merkora_admin() and launched_by = (select auth.uid()) and exists (
    select 1
    from public.client_invoices i
    join public.client_quote_versions v on v.id = i.quote_version_id
    join public.client_quotes q on q.id = v.quote_id
    join public.client_requests r on r.id = q.request_id
    where i.id = public.client_project_launches.invoice_id and i.client_user_id = public.client_project_launches.client_user_id
      and v.id = public.client_project_launches.quote_version_id and v.client_user_id = public.client_project_launches.client_user_id and v.published_at is not null
      and q.request_id = public.client_project_launches.request_id and r.user_id = public.client_project_launches.client_user_id
      and i.total_amount = public.client_project_launches.invoice_total_at_launch
      and exists (select 1 from public.client_quote_decisions d where d.quote_version_id = public.client_project_launches.quote_version_id and d.client_user_id = public.client_project_launches.client_user_id and d.decision = 'accepted')
      and public.client_project_launches.required_amount <= (
        select coalesce(sum(p.amount),0) from public.client_payment_reviews pr
        join public.client_payment_declarations p on p.id = pr.payment_declaration_id
        where pr.invoice_id = client_project_launches.invoice_id
          and pr.client_user_id = client_project_launches.client_user_id and pr.status = 'confirmed'
          and p.invoice_id = client_project_launches.invoice_id and p.client_user_id = client_project_launches.client_user_id
      )
      and public.client_project_launches.confirmed_amount_at_launch = (
        select coalesce(sum(p.amount),0) from public.client_payment_reviews pr
        join public.client_payment_declarations p on p.id = pr.payment_declaration_id
        where pr.invoice_id = client_project_launches.invoice_id
          and pr.client_user_id = client_project_launches.client_user_id and pr.status = 'confirmed'
          and p.invoice_id = client_project_launches.invoice_id and p.client_user_id = client_project_launches.client_user_id
      )
  )
);

comment on table public.client_requests is 'Client-submitted MerKora project and quote responses; RLS restricts client access and administrative access to the configured admin identity.';
comment on table public.client_quote_versions is 'Append-only quote snapshots. Draft snapshots have published_at NULL; published versions are visible to the owning client.';
comment on table public.client_invoices is 'Invoices linked to one exact accepted quote version. Additive schema; append-only for application roles.';
