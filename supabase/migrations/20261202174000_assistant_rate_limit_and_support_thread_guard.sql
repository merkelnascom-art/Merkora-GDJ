-- Protect public assistant usage and make support thread timestamps server-managed.
create table if not exists public.merkora_assistant_rate_limits (
 ip_hash text primary key check (length(ip_hash)=64),
 window_started_at timestamptz not null default now(),
 request_count integer not null default 0 check (request_count>=0)
);
alter table public.merkora_assistant_rate_limits enable row level security;
revoke all on public.merkora_assistant_rate_limits from public,anon,authenticated;

create or replace function public.merkora_consume_assistant_quota(p_ip_hash text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_count integer;
begin
 if p_ip_hash !~ '^[0-9a-f]{64}$' then return false; end if;
 insert into public.merkora_assistant_rate_limits(ip_hash,window_started_at,request_count)
 values(p_ip_hash,now(),1)
 on conflict(ip_hash) do update set
  window_started_at=case when public.merkora_assistant_rate_limits.window_started_at < now()-interval '1 hour' then now() else public.merkora_assistant_rate_limits.window_started_at end,
  request_count=case when public.merkora_assistant_rate_limits.window_started_at < now()-interval '1 hour' then 1 else public.merkora_assistant_rate_limits.request_count+1 end
 returning request_count into v_count;
 return v_count<=30;
end;
$$;
revoke all on function public.merkora_consume_assistant_quota(text) from public;
grant execute on function public.merkora_consume_assistant_quota(text) to anon,authenticated;

drop policy if exists merkora_support_threads_owner_update on public.merkora_support_threads;
create or replace function private.touch_merkora_support_thread()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 update public.merkora_support_threads set updated_at=now() where id=new.thread_id;
 return new;
end;
$$;
revoke all on function private.touch_merkora_support_thread() from public,anon,authenticated;
drop trigger if exists merkora_support_message_touch_thread on public.merkora_support_messages;
create trigger merkora_support_message_touch_thread after insert on public.merkora_support_messages
 for each row execute function private.touch_merkora_support_thread();
