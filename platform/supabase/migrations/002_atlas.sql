-- Published directory entries contain only information intended for public discovery.
-- Private profiles, résumés and outreach remain in their existing owner-scoped tables.
create table public.atlas_listings (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{0,99}$'),
  company_id uuid not null unique references public.companies(id) on delete cascade,
  published boolean not null default false,
  profile jsonb not null check (
    jsonb_typeof(profile)='object' and
    profile ?& array['name','city','sector','summary','founder','role','website','careers','sources'] and
    jsonb_typeof(profile->'sources')='array' and
    char_length(profile::text)<48000
  )
);
alter table public.atlas_listings enable row level security;
revoke all on public.atlas_listings from public,anon,authenticated;
grant select on public.atlas_listings to anon,authenticated;
grant all on public.atlas_listings to service_role;
create policy read_published_atlas on public.atlas_listings for select to anon,authenticated using (published);

alter table public.job_sources add column careers_url text check (careers_url like 'https://%');
alter table public.job_sources drop constraint job_sources_provider_check;
alter table public.job_sources add constraint job_sources_provider_check
  check (provider in ('ashby','greenhouse') or (provider='career_page' and careers_url is not null));
