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
 if encode(extensions.digest(p_code || v_row.code_salt,'sha256'),'hex')=v_row.code_hash then
  update public.merkora_account_closure_codes set consumed_at=now() where id=v_row.id;
  return true;
 end if;
 update public.merkora_account_closure_codes set attempts=attempts+1 where id=v_row.id;
 return false;
end;
$$;
revoke all on function public.merkora_verify_account_closure_code(text) from public,anon;
grant execute on function public.merkora_verify_account_closure_code(text) to authenticated;
