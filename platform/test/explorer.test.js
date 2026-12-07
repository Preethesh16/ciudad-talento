import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {structuredJobs} from '../src/career-page.js';
import {loadPublicFeed} from '../src/public-cache.js';
import {matchingExcerpt} from '../src/resume.js';

test('career pages ignore expired jobs and preserve the employer application URL',()=>{
  const url='https://example.test/careers';
  const input={'@graph':[
    {'@type':'JobPosting',title:'Closed',validThrough:'2025-01-01'},
    {'@type':'JobPosting',title:'Future',datePosted:'2027-06-01'},
    {'@type':'JobPosting',title:'Engineer',url:'/careers/engineer',description:'<p>SQL</p>'},
    {'@type':'JobPosting',title:'Broken',url:'javascript:void(0)'}]};
  const html='<script type="application/ld+json">'+JSON.stringify(input)+'</script>';
  const jobs=structuredJobs(html,url,Date.UTC(2026,10,1));
  assert.deepEqual(jobs.map(j=>[j.title,j.url]),[['Engineer','https://example.test/careers/engineer']]);
});

test('concurrent public feed readers share a fetch and expiry triggers a new one',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'ct-feed-'));
  let calls=0,time=100;
  const read=()=>loadPublicFeed('board',100,async()=>[String(++calls)],{folder,now:()=>time});
  try{
    await Promise.all([read(),read()]);
    assert.equal(calls,1);
    assert.deepEqual((await read()).items,['1']);
    time=201;
    assert.deepEqual((await read()).items,['2']);
  }finally{await rm(folder,{recursive:true,force:true})}
});

test('a matching résumé excerpt is verbatim and avoids contact lines',()=>{
  const text='Contact me at sql@example.com for SQL analytics.\nI built a weekly SQL analytics report for a retailer.';
  assert.equal(matchingExcerpt(text,['sql','analytics']),'I built a weekly SQL analytics report for a retailer.');
  assert.equal(matchingExcerpt(text,['redis']),'');
});
