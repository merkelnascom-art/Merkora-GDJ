-- Keep the customer-facing tariff aligned with the shared master catalogue scope.
update public.pctd_tariff_rules
set module_ids = null
where rule_key = 'VIS-001' and capability_id = 'VIS-001';
