-- Correct recurring MerKora tariffs that were seeded before fixed-price handling.
-- Only untouched version-1 seed rows are updated; administrator-edited tariffs are preserved.
select set_config(
  'app.pctd_change_reason',
  'Recurring subscription, hosting and infrastructure rates are fixed and must not be multiplied by project complexity.',
  true
);

update public.pctd_tariff_rules
set complexity_multipliers = '{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb
where status = 'active'
  and version = 1
  and updated_by is null
  and unit_label in ('mois', 'an', 'unité')
  and complexity_multipliers = '{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb;
