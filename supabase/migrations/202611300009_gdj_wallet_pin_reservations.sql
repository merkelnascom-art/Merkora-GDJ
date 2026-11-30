-- Require the same wallet PIN for reserve/settle RPCs exposed to authenticated users.
do $$
declare
  v_def text;
begin
  v_def := pg_get_functiondef('public.gdj_wallet_reserve(numeric,uuid,uuid,jsonb)'::regprocedure);
  v_def := replace(v_def,
    'public.gdj_wallet_reserve(p_amount_gdj numeric, p_reservation_id uuid, p_operation_id uuid, p_metadata jsonb DEFAULT ''{}''::jsonb)',
    'public.gdj_wallet_reserve(p_amount_gdj numeric, p_reservation_id uuid, p_operation_id uuid, p_pin text, p_metadata jsonb DEFAULT ''{}''::jsonb)');
  v_def := replace(v_def,
    '  if p_reservation_id is null or p_operation_id is null then',
    '  if not private.gdj_wallet_pin_check(p_pin) then return jsonb_build_object(''status'', ''pin_invalid''); end if;' || chr(10) ||
    '  if p_reservation_id is null or p_operation_id is null then');
  execute v_def;
  revoke all on function public.gdj_wallet_reserve(numeric,uuid,uuid,jsonb) from public, anon, authenticated;
  revoke all on function public.gdj_wallet_reserve(numeric,uuid,uuid,text,jsonb) from public, anon;
  grant execute on function public.gdj_wallet_reserve(numeric,uuid,uuid,text,jsonb) to authenticated;

  v_def := pg_get_functiondef('public.gdj_wallet_settle_reservation(uuid,numeric,uuid,jsonb)'::regprocedure);
  v_def := replace(v_def,
    'public.gdj_wallet_settle_reservation(p_reservation_id uuid, p_amount_gdj numeric, p_operation_id uuid, p_metadata jsonb DEFAULT ''{}''::jsonb)',
    'public.gdj_wallet_settle_reservation(p_reservation_id uuid, p_amount_gdj numeric, p_operation_id uuid, p_pin text, p_metadata jsonb DEFAULT ''{}''::jsonb)');
  v_def := replace(v_def,
    '  if p_reservation_id is null or p_operation_id is null then',
    '  if not private.gdj_wallet_pin_check(p_pin) then return jsonb_build_object(''status'', ''pin_invalid''); end if;' || chr(10) ||
    '  if p_reservation_id is null or p_operation_id is null then');
  execute v_def;
  revoke all on function public.gdj_wallet_settle_reservation(uuid,numeric,uuid,jsonb) from public, anon, authenticated;
  revoke all on function public.gdj_wallet_settle_reservation(uuid,numeric,uuid,text,jsonb) from public, anon;
  grant execute on function public.gdj_wallet_settle_reservation(uuid,numeric,uuid,text,jsonb) to authenticated;
end;
$$;
