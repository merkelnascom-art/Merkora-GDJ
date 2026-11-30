-- MerKora GDJ: compact public wallet references.
-- Existing wallet account IDs and all financial ledger entries remain unchanged.
-- Only the human-facing wallet reference is regenerated in the isolated test schema.

alter table public.gdj_wallet_accounts
  alter column wallet_number set default (
    'G'
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5))
    || 'D'
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4))
    || 'J'
  );

with generated_references as (
  select
    id,
    upper(replace(gen_random_uuid()::text, '-', '')) as token
  from public.gdj_wallet_accounts
)
update public.gdj_wallet_accounts as accounts
set wallet_number =
  'G' || substr(generated_references.token, 1, 5)
  || 'D' || substr(generated_references.token, 6, 4)
  || 'J'
from generated_references
where accounts.id = generated_references.id;
