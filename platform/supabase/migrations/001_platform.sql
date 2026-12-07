create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  target_role text not null default '',
  interests text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  filename text not null,
  object_path text not null unique,
  extracted_text text not null check (char_length(extracted_text) between 1 and 100000),
  created_at timestamptz not null default now(),
  unique (id, user_id),
  check (split_part(object_path, '/', 1) = user_id::text)
);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  website text not null unique check (website like 'https://%'),
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  profile_url text check (profile_url like 'https://%')
);

create table public.founders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  role text not null,
  background text not null default '',
  source_url text not null check (source_url like 'https://%'),
  checked_at timestamptz not null default now(),
  unique (id, company_id),
  unique (company_id, name, source_url)
);

create table public.business_contacts (
  id uuid primary key default gen_random_uuid(),
  founder_id uuid not null references public.founders(id) on delete cascade,
  email text not null,
  source_url text not null check (source_url like 'https://%'),
  published_purpose text not null,
  verification text not null check (verification in ('published','domain_mx','confirmed')),
  checked_at timestamptz not null default now(),
  unique (founder_id, email)
);

create table public.job_sources (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  provider text not null check (provider in ('ashby','greenhouse')),
  board_key text not null check (board_key ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$'),
  enabled boolean not null default true,
  last_attempt_on date,
  last_success_at timestamptz,
  last_error text,
  unique (provider, board_key),
  unique (id, company_id)
);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null,
  company_id uuid not null,
  external_id text not null,
  title text not null,
  location text not null default '',
  employment_type text,
  description text not null,
  url text not null check (url like 'https://%'),
  published_at timestamptz,
  last_seen_at timestamptz not null default now(),
  active boolean not null default true,
  unique (source_id, external_id),
  foreign key (source_id, company_id)
    references public.job_sources(id, company_id) on delete cascade
);

create index jobs_company_active_idx on public.jobs(company_id, title) where active;
create index founders_company_idx on public.founders(company_id);

create table public.resume_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resume_id uuid not null,
  job_id uuid references public.jobs(id) on delete set null,
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (resume_id, user_id) references public.resumes(id, user_id) on delete cascade
);

create table public.outreach (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  founder_id uuid references public.founders(id) on delete set null,
  job_id uuid references public.jobs(id) on delete set null,
  subject text not null,
  body text not null,
  status text not null default 'draft' check (status in ('draft','test_sent','sent','replied','follow_up')),
  updated_at timestamptz not null default now()
);

do $$
declare entity text;
begin
  foreach entity in array array['profiles','resumes','resume_versions','outreach'] loop
    execute format('alter table public.%I enable row level security', entity);
    execute format('revoke all on table public.%I from anon, authenticated', entity);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', entity);
    execute format('grant all on table public.%I to service_role', entity);
    execute format(
      'create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = user_id and (select auth.jwt()->''app_metadata''->>''provider'') = ''google'') with check ((select auth.uid()) = user_id and (select auth.jwt()->''app_metadata''->>''provider'') = ''google'')',
      entity
    );
  end loop;
  foreach entity in array array['companies','founders','business_contacts','jobs','job_sources'] loop
    execute format('alter table public.%I enable row level security', entity);
    execute format('revoke all on table public.%I from anon, authenticated', entity);
    execute format('grant all on table public.%I to service_role', entity);
  end loop;
  foreach entity in array array['companies','founders','business_contacts','jobs'] loop
    execute format('grant select on public.%I to authenticated', entity);
    execute format('create policy catalog_read on public.%I for select to authenticated using ((select auth.jwt()->''app_metadata''->>''provider'') = ''google'')', entity);
  end loop;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('private-resumes', 'private-resumes', false, 5242880, array['application/pdf','text/plain']);

create policy private_resume_objects on storage.objects
for all to authenticated
using (bucket_id = 'private-resumes' and (storage.foldername(name))[1] = (select auth.uid())::text and (select auth.jwt()->'app_metadata'->>'provider') = 'google')
with check (bucket_id = 'private-resumes' and (storage.foldername(name))[1] = (select auth.uid())::text and (select auth.jwt()->'app_metadata'->>'provider') = 'google');

create function public.claim_job_source(p_source_id uuid, p_day date)
returns boolean language sql set search_path = ''
as $$
  with claim as (
    update public.job_sources
      set last_attempt_on = p_day, last_error = null
      where id = p_source_id and enabled and (last_attempt_on is null or last_attempt_on < p_day)
      returning id
  )
  select exists(select 1 from claim);
$$;

create function public.publish_job_snapshot(p_source_id uuid, p_day date, p_rows jsonb)
returns void language plpgsql set search_path = ''
as $$
declare
  company uuid;
  batch_time timestamptz := clock_timestamp();
begin
  select company_id into company
    from public.job_sources
    where id = p_source_id and enabled and last_attempt_on = p_day
    for update;
  if company is null then
    raise exception 'The source claim is no longer current';
  end if;

  insert into public.jobs (source_id, company_id, external_id, title, location, employment_type, description, url, published_at, last_seen_at, active)
    select p_source_id, company, row.external_id, row.title, coalesce(row.location, ''), row.employment_type,
      row.description, row.url, row.published_at, batch_time, true
    from jsonb_to_recordset(p_rows) as row(external_id text, title text, location text, employment_type text, description text, url text, published_at timestamptz)
  on conflict (source_id, external_id) do update
    set title = excluded.title, location = excluded.location, employment_type = excluded.employment_type,
      description = excluded.description, url = excluded.url, published_at = excluded.published_at,
      last_seen_at = excluded.last_seen_at, active = true;

  update public.jobs
    set active = false
    where source_id = p_source_id and active and last_seen_at < batch_time;

  update public.job_sources set last_success_at = batch_time, last_error = null where id = p_source_id;
end;
$$;

revoke execute on function public.claim_job_source(uuid, date) from public, anon, authenticated;
revoke execute on function public.publish_job_snapshot(uuid, date, jsonb) from public, anon, authenticated;
grant execute on function public.claim_job_source(uuid, date) to service_role;
grant execute on function public.publish_job_snapshot(uuid, date, jsonb) to service_role;
