-- Enforce at most one open closure request per account.
-- This closes the race between simultaneous request submissions.
create unique index if not exists merkora_account_closure_one_open_request_uidx
  on public.merkora_account_closure_requests(user_id)
  where status in ('requested', 'reviewing');
