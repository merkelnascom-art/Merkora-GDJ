create or replace function public.gdj_sync_subscription_mockup_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quota smallint;
begin
  select r.mockups_per_project into v_quota
  from public.pctd_subscription_plan_rules r
  where r.plan_id = new.plan_id;
  if v_quota is not null then
    new.prototypes_per_project := v_quota;
  end if;
  return new;
end;
$$;

drop trigger if exists gdj_sync_subscription_mockup_quota on public.client_subscriptions;
create trigger gdj_sync_subscription_mockup_quota
before insert or update of plan_id on public.client_subscriptions
for each row execute function public.gdj_sync_subscription_mockup_quota();

update public.client_subscriptions s
set prototypes_per_project = r.mockups_per_project
from public.pctd_subscription_plan_rules r
where r.plan_id = s.plan_id
  and s.prototypes_per_project is distinct from r.mockups_per_project;
