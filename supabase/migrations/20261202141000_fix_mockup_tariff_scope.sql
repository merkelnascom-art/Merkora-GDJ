-- Keep the customer-facing tariff aligned with the shared master catalogue scope.
select set_config('app.pctd_change_reason', 'Align VIS-001 with the master tariff scope; the screen association is enforced by the server action, not by narrowing tariff eligibility.', true);
update public.pctd_tariff_rules
set module_ids = null
where rule_key = 'VIS-001' and capability_id = 'VIS-001';
