-- One-time in-app verification codes for account closure requests.
-- Codes are short-lived, one-use, and limited to five attempts.
create table if not exists public.merkora_account_closure_codes (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 code_salt text not null,
 code_hash text not null,
 expires_at timestamptz not null,
 attempts integer not null default 0 check (attempts between 0 and 5),
 consumed_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists merkora_closure_codes_user_created_idx
 on public.merkora_account_closure_codes(user_id,created_at desc);
alter table public.merkora_account_closure_codes enable row level security;
revoke all on public.merkora_account_closure_codes from public,anon,authenticated;

create or replace function public.merkora_issue_account_closure_code(p_code_salt text,p_code_hash text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_user uuid; v_id uuid;
begin
 v_user := auth.uid();
 if v_user is null or length(coalesce(p_code_salt,''))<24 or length(coalesce(p_code_hash,''))<>64 then
  raise exception 'Invalid verification request';
 end if;
 update public.merkora_account_closure_codes set consumed_at=now()
  where user_id=v_user and consumed_at is null;
 insert into public.merkora_account_closure_codes(user_id,code_salt,code_hash,expires_at)
  values(v_user,p_code_salt,p_code_hash,now()+interval '10 minutes') returning id into v_id;
 return v_id;
end;
$$;
revoke all on function public.merkora_issue_account_closure_code(text,text) from public,anon;
grant execute on function public.merkora_issue_account_closure_code(text,text) to authenticated;

create or replace function public.merkora_verify_account_closure_code(p_code text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_row public.merkora_account_closure_codes%rowtype;
begin
 if auth.uid() is null or p_code !~ '^[0-9]{6}$' then return false; end if;
 select * into v_row from public.merkora_account_closure_codes
  where user_id=auth.uid() and consumed_at is null
    and expires_at>now() and attempts<5
  order by created_at desc limit 1 for update;
 if not found then return false; end if;
 if encode(digest(p_code || v_row.code_salt,'sha256'),'hex')=v_row.code_hash then
  update public.merkora_account_closure_codes set consumed_at=now() where id=v_row.id;
  return true;
 end if;
 update public.merkora_account_closure_codes set attempts=attempts+1 where id=v_row.id;
 return false;
end;
$$;
revoke all on function public.merkora_verify_account_closure_code(text) from public,anon;
grant execute on function public.merkora_verify_account_closure_code(text) to authenticated;
