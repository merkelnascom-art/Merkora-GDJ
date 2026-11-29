-- Trigger-only IDP audit function must not be exposed as an RPC.
-- Trigger execution remains available after revoking direct role execution.
revoke all on function public.idp_record_request_event() from public, anon, authenticated;
