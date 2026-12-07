import { convert } from 'html-to-text';

const maxBytes = 12 * 1024 * 1024;
const feedUrl = {
  ashby: (board) => `https://api.ashbyhq.com/posting-api/job-board/${board}`,
  greenhouse: (board) => `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`
};

function httpsUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid job URL');
  return url.href;
}

const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

function normalize(provider, row) {
  if (!row || typeof row !== 'object') throw new Error('Invalid job item');
  if (provider === 'ashby') {
    if(typeof row.isListed!=='boolean')throw new Error('Ashby job visibility is missing');
    if(!row.isListed)return null;
  }
  const ashby = provider === 'ashby';
  const url = httpsUrl(ashby ? row.jobUrl : row.absolute_url);
  const external_id = ashby ? new URL(url).pathname.split('/').filter(Boolean).at(-1) : String(row.id ?? '');
  const title = text(row.title, 300);
  if (!external_id || !title || external_id.length > 180) throw new Error('Job identifier or title missing');
  const fallback = ashby ? row.descriptionHtml : row.content;
  const description = text(ashby ? row.descriptionPlain : null, 60000)
    || text(convert(String(fallback ?? '').slice(0, 200000), {selectors:[{selector:'a', options:{ignoreHref:true}}]}), 60000);
  const date = ashby ? Date.parse(row.publishedAt ?? '') : NaN;
  return {
    external_id,
    title,
    location: text(ashby ? row.location : row.location?.name, 300),
    employment_type: text(ashby ? row.employmentType : null, 100) || null,
    description,
    url,
    published_at: Number.isNaN(date) ? null : new Date(date).toISOString()
  };
}

export async function fetchJobs(source, fetcher = fetch) {
  const endpoint = feedUrl[source.provider];
  if (!endpoint || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(source.board_key)) {
    throw new Error('Unsupported job source');
  }
  const response = await fetcher(endpoint(source.board_key), {
    redirect:'error', signal:AbortSignal.timeout(20000), headers:{Accept:'application/json'}
  });
  if (!response.ok) throw new Error(`Job source returned HTTP ${response.status}`);
  if (!response.body) throw new Error('Job source returned no body');

  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Job feed exceeds the response limit');
    chunks.push(chunk);
  }
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!Array.isArray(payload?.jobs)) throw new Error('Job feed is missing its jobs list');
  return [...new Map(payload.jobs.map((row) => normalize(source.provider, row))
    .filter(Boolean).map((row) => [row.external_id, row])).values()];
}

export function calendarDay(now, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone, year:'numeric', month:'2-digit', day:'2-digit'
  }).formatToParts(now).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
