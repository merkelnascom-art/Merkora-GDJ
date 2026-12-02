-- Allow signed-in clients to read active tariff prices for automatic quote estimates.
-- Draft, archived, and administrative tariff management remain restricted to admins.
drop policy if exists pctd_tariff_rules_authenticated_active_select on public.pctd_tariff_rules;
create policy pctd_tariff_rules_authenticated_active_select
  on public.pctd_tariff_rules
  for select
  to authenticated
  using (status = 'active');
