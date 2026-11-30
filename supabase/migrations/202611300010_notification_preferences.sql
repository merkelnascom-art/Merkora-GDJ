-- Per-user MerKora notification preferences. Additive migration; no existing data is removed.
create table if not exists public.merkora_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferences jsonb not null default '{"financial":true,"security":true,"projects":true,"subscription":true,"inApp":true}'::jsonb
    check (jsonb_typeof(preferences) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.merkora_notification_preferences enable row level security;
revoke all on public.merkora_notification_preferences from anon, public;
grant select, insert, update on public.merkora_notification_preferences to authenticated;

drop policy if exists merkora_notification_preferences_owner on public.merkora_notification_preferences;
create policy merkora_notification_preferences_owner
  on public.merkora_notification_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

comment on table public.merkora_notification_preferences is
  'Préférences de notification par utilisateur. Les alertes critiques de sécurité ne sont pas neutralisées par ces préférences.';
