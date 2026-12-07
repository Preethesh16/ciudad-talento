#!/usr/bin/env bash
set -euo pipefail
name="ciudad-platform-test-$$"
docker run --rm --network none --name "$name" -e POSTGRES_HOST_AUTH_METHOD=trust -d postgres:17-alpine >/dev/null
trap 'docker stop "$name" >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 30); do
  if docker exec "$name" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 0.3
done
run=(docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U postgres)
"${run[@]}" <<'SQL' >/dev/null
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema storage;
grant usage on schema public,auth,storage to anon,authenticated,service_role;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as
$$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (bucket_id text, name text);
alter table storage.objects enable row level security;
grant select,insert,update,delete on storage.objects to authenticated;
create function storage.foldername(path text) returns text[] language sql as
$$ select string_to_array(path, '/') $$;
SQL
"${run[@]}" <supabase/migrations/001_platform.sql >/dev/null
"${run[@]}" <supabase/migrations/002_atlas.sql >/dev/null
"${run[@]}" <<'SQL' >/dev/null
insert into auth.users values ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002');
insert into public.companies(id,name,website,country_code)
values ('10000000-0000-0000-0000-000000000011','Fixture','https://fixture.example','IN');
insert into public.job_sources(id,company_id,provider,board_key)
values ('10000000-0000-0000-0000-000000000021','10000000-0000-0000-0000-000000000011','ashby','fixture');

set role service_role;
do $$
declare board constant uuid := '10000000-0000-0000-0000-000000000021';
begin
  if not public.claim_job_source(board, date '2026-12-07') then raise exception 'first claim rejected'; end if;
  if public.claim_job_source(board, date '2026-12-07') then raise exception 'duplicate claim accepted'; end if;
  perform public.publish_job_snapshot(board, date '2026-12-07',
    '[{"external_id":"job-a","title":"Fixture Engineer","description":"Programming","url":"https://fixture.example/jobs/a"}]'::jsonb);
  if not exists(select from public.jobs where external_id='job-a' and active) then raise exception 'job not published'; end if;
  if not public.claim_job_source(board, date '2026-12-08') then raise exception 'next-day claim rejected'; end if;
  if not exists(select from public.jobs where external_id='job-a' and active) then raise exception 'claim closed jobs'; end if;
  perform public.publish_job_snapshot(board, date '2026-12-08','[]'::jsonb);
  if exists(select from public.jobs where external_id='job-a' and active) then raise exception 'expired job still active'; end if;
end $$;
reset role;

set role authenticated;
set request.jwt.claims = '{"app_metadata":{"provider":"google"}}';
set request.jwt.claim.sub = '10000000-0000-0000-0000-000000000001';
insert into public.profiles(user_id,display_name) values (auth.uid(),'Fixture member');
insert into public.resumes(id,user_id,filename,object_path,extracted_text)
values ('10000000-0000-0000-0000-000000000031',auth.uid(),'fixture.txt',auth.uid()||'/fixture.txt','Private fixture body');
insert into storage.objects(bucket_id,name) values ('private-resumes',auth.uid()||'/fixture.txt');
set request.jwt.claim.sub = '10000000-0000-0000-0000-000000000002';
do $$
begin
  if exists(select from public.profiles) then raise exception 'cross-user profile visible'; end if;
  if exists(select from public.resumes) then raise exception 'cross-user résumé visible'; end if;
  if exists(select from storage.objects) then raise exception 'cross-user object visible'; end if;
  begin
    insert into public.resume_versions(user_id,resume_id,document)
    values (auth.uid(),'10000000-0000-0000-0000-000000000031','{}');
    raise exception 'cross-user résumé version inserted';
  exception when foreign_key_violation then null;
  end;
  begin
    perform public.claim_job_source('10000000-0000-0000-0000-000000000021',current_date);
    raise exception 'ordinary account can claim an ingestion job';
  exception when insufficient_privilege then null;
  end;
end $$;
SQL
echo 'Passed database checks for private profiles, files, résumé version ownership, and daily snapshot behavior.'
