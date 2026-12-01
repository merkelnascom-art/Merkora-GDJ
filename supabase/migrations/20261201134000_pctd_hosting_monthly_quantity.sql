-- Hosting and monthly maintenance are billed by the explicitly selected number of months.
select set_config(
  'app.pctd_change_reason',
  'Tarification variable par durée pour hébergement et maintenance mensuelle',
  true
);

update public.pctd_tariff_rules
set billing_mode = 'variable',
    domain_ids = null
where rule_key in ('INF-003','INF-004','INF-012','INF-013')
  and status = 'active'
  and billing_mode = 'fixed';
