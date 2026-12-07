import {readCareerPage} from './career-page.js';
import { createClient } from '@supabase/supabase-js';
import { calendarDay, fetchJobs } from './job-feeds.js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, REFRESH_TIME_ZONE } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error('The refresh worker requires server-only Supabase credentials');
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth:{ autoRefreshToken:false, persistSession:false }
});
const day = calendarDay(new Date(), REFRESH_TIME_ZONE || 'UTC');
let after;
let failed = 0;

while (true) {
  let query = db.from('job_sources').select('id,provider,board_key,careers_url').eq('enabled',true).order('id').limit(100);
  if (after) query = query.gt('id', after);
  const {data:sources,error:listError} = await query;
  if (listError) throw listError;
  if (!sources.length) break;
  for (const source of sources) {
    const {data:claimed,error:claimError} = await db.rpc('claim_job_source',{p_source_id:source.id,p_day:day});
    if (claimError) { failed++; console.error(source.id, 'Claim failed'); continue; }
    if (!claimed) continue;
    try {
      const rows = source.provider==='career_page'?await readCareerPage(source.careers_url):await fetchJobs(source);
      const {error} = await db.rpc('publish_job_snapshot',{p_source_id:source.id,p_day:day,p_rows:rows});
      if (error) throw error;
      console.info(source.provider, source.id, rows.length, 'published records');
    } catch (error) {
      failed++;
      const reason = String(error.message ?? 'Refresh failed').slice(0, 200);
      await db.from('job_sources').update({last_error:reason}).eq('id',source.id).eq('last_attempt_on',day);
      console.error(source.id, reason);
    }
  }
  after=sources.at(-1).id;
}
if (failed) process.exitCode=1;
