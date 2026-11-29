-- Preserve the entry journey for every cloud dossier.
-- Existing records are classified as DRT because the first cloud dossier flow
-- was introduced for the DRT conversation; new writes carry an explicit journey.

alter table public.user_project_dossiers
  add column if not exists journey text not null default 'drt';

do $body$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_project_dossiers'::regclass
      and conname = 'user_project_dossiers_journey_check'
  ) then
    alter table public.user_project_dossiers
      add constraint user_project_dossiers_journey_check
      check (journey in ('catalogue', 'idp', 'drt'));
  end if;
end;
$body$;

create index if not exists user_project_dossiers_owner_journey_updated_idx
  on public.user_project_dossiers (user_id, journey, updated_at desc);

comment on column public.user_project_dossiers.journey is
  'Parcours d’origine du dossier : catalogue, idp ou drt.';

