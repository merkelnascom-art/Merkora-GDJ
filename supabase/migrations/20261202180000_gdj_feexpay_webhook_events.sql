create table if not exists public.gdj_feexpay_webhook_events (
  id uuid primary key default gen_random_uuid(),
  delivery_id text not null,
  reference text not null,
  order_id text,
  event_type text not null,
  status text not null,
  amount_xof bigint not null check (amount_xof > 0),
  callback_info jsonb,
  first_name text,
  last_name text,
  email text,
  phone_number text,
  network text,
  provider_date timestamptz,
  reason text,
  raw_payload jsonb not null,
  received_at timestamptz not null default now(),
  constraint gdj_feexpay_delivery_id_unique unique (delivery_id)
);

create unique index if not exists gdj_feexpay_reference_event_status_unique
  on public.gdj_feexpay_webhook_events (reference, event_type, status);

create index if not exists gdj_feexpay_events_received_at_idx
  on public.gdj_feexpay_webhook_events (received_at desc);

alter table public.gdj_feexpay_webhook_events enable row level security;
revoke all on public.gdj_feexpay_webhook_events from public, anon, authenticated;
grant all on public.gdj_feexpay_webhook_events to service_role;
