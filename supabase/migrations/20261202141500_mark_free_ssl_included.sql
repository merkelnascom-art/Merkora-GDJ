-- The SSL certificate is a free included infrastructure item, not a zero-priced billable action.
select set_config('app.pctd_change_reason', 'Clarify the master tariff: standard SSL certificate is included at no additional charge.', true);
update public.pctd_tariff_rules
set billing_mode = 'included'
where rule_key = 'INF-010' and unit_price_xof = 0 and status = 'active';
