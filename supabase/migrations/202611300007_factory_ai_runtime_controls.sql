-- MerKora GDJ runtime controls.
-- AI orchestration is OFF by default. Enabling it never launches work or spends money;
-- payment, admin launch authorization and external-budget approval remain separate gates.

create table if not exists public.merkora_runtime_settings (
  setting_key text primary key check (setting_key = 'global'),
  factory_ai_enabled boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  change_reason text not null default 'Désactivé par défaut.',
  updated_at timestamptz not null default now()
);

insert into public.merkora_runtime_settings (setting_key, factory_ai_enabled, change_reason)
values ('global', false, 'Désactivé par défaut.')
on conflict (setting_key) do nothing;

create table if not exists public.merkora_runtime_setting_events (
  id uuid primary key default gen_random_uuid(),
  setting_key text not null references public.merkora_runtime_settings(setting_key) on delete restrict,
  previous_factory_ai_enabled boolean not null,
  new_factory_ai_enabled boolean not null,
  change_reason text not null check (char_length(change_reason) between 8 and 500),
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.merkora_runtime_settings enable row level security;
alter table public.merkora_runtime_setting_events enable row level security;
revoke all on public.merkora_runtime_settings from public, anon, authenticated;
revoke all on public.merkora_runtime_setting_events from public, anon, authenticated;
grant select on public.merkora_runtime_settings to service_role;
grant select on public.merkora_runtime_setting_events to service_role;

create or replace function public.gdj_get_factory_ai_status()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_setting public.merkora_runtime_settings%rowtype;
begin
  if auth.uid() is null or not public.is_merkora_admin() then
    raise exception 'authorized_admin_required' using errcode = '42501';
  end if;

  select * into v_setting
  from public.merkora_runtime_settings
  where setting_key = 'global';

  return jsonb_build_object(
    'enabled', coalesce(v_setting.factory_ai_enabled, false),
    'updatedAt', v_setting.updated_at,
    'updatedBy', v_setting.updated_by,
    'reason', coalesce(v_setting.change_reason, 'Désactivé par défaut.')
  );
end;
$$;

create or replace function public.gdj_admin_set_factory_ai_enabled(
  p_enabled boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_previous boolean;
  v_updated public.merkora_runtime_settings%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if auth.uid() is null or not public.is_merkora_admin() then
    raise exception 'authorized_admin_required' using errcode = '42501';
  end if;
  if p_enabled is null then
    raise exception 'factory_ai_enabled_required' using errcode = '22023';
  end if;
  if char_length(v_reason) < 8 or char_length(v_reason) > 500 then
    raise exception 'factory_ai_change_reason_invalid' using errcode = '22023';
  end if;

  select factory_ai_enabled into v_previous
  from public.merkora_runtime_settings
  where setting_key = 'global'
  for update;

  v_previous := coalesce(v_previous, false);

  insert into public.merkora_runtime_settings (
    setting_key, factory_ai_enabled, updated_by, change_reason, updated_at
  )
  values ('global', p_enabled, auth.uid(), v_reason, now())
  on conflict (setting_key) do update
    set factory_ai_enabled = excluded.factory_ai_enabled,
        updated_by = excluded.updated_by,
        change_reason = excluded.change_reason,
        updated_at = excluded.updated_at
  returning * into v_updated;

  if v_previous is distinct from p_enabled then
    insert into public.merkora_runtime_setting_events (
      setting_key, previous_factory_ai_enabled, new_factory_ai_enabled,
      change_reason, changed_by
    )
    values ('global', v_previous, p_enabled, v_reason, auth.uid());
  end if;

  return jsonb_build_object(
    'enabled', v_updated.factory_ai_enabled,
    'updatedAt', v_updated.updated_at,
    'updatedBy', v_updated.updated_by,
    'reason', v_updated.change_reason
  );
end;
$$;

revoke all on function public.gdj_get_factory_ai_status() from public, anon;
revoke all on function public.gdj_admin_set_factory_ai_enabled(boolean, text) from public, anon;
grant execute on function public.gdj_get_factory_ai_status() to authenticated;
grant execute on function public.gdj_admin_set_factory_ai_enabled(boolean, text) to authenticated;
