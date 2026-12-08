import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalJobUrl,enrichJob,isBengaluruJob} from '../src/job-intelligence.js';
import {fetchJobs} from '../src/job-feeds.js';
import {structuredJobs} from '../src/career-page.js';
import {attachSocialSources,classifyUnclearJobs} from '../src/discovery-enrichment.js';

test('classifies forward-deployed engineering and extracts years and employer pay',()=>{
  const job=enrichJob({title:'Forward Deployed Engineer',location:'Bangalore, India',
    description:'3–5 years of professional experience.\nCompensation: ₹18–24 LPA.'});
  assert.deepEqual([job.department,job.specialty,job.level],['Engineering','Forward deployed','Mid-level']);
  assert.deepEqual(job.experience,{min:3,max:5});
  assert.deepEqual(job.compensation,{min:1800000,max:2400000,currency:'INR',period:'year'});
  assert.equal(isBengaluruJob(job),true);
});

test('unrelated numbers and generic hiring invitations do not become pay or open jobs',()=>{
  const job=enrichJob({title:'Finance Intern',location:'Bengaluru',
    description:'We process ₹80,000 in payments per month. Our company has operated for 12 years.'});
  assert.equal(job.level,'Internship');
  assert.equal(job.experience,null);
  assert.equal(job.compensation,null);
  assert.equal(isBengaluruJob({...job,title:'Finance talent community'}),false);
  assert.equal(isBengaluruJob({...job,expires_at:'2020-01-01'}),false);
});

test('Lever supplies a second provider and retains a structured salary range',async()=>{
  const [job]=await fetchJobs({provider:'lever',board_key:'fixture'},async url=>{
    assert.equal(url,'https://api.lever.co/v0/postings/fixture?mode=json');
    return Response.json([{id:'intern-1',text:'Software Engineer Intern',
      hostedUrl:'https://jobs.lever.co/fixture/intern-1?utm_source=test',
      categories:{location:'Bengaluru',commitment:'Internship'},createdAt:Date.parse('2026-11-01'),
      salaryRange:{min:15000,max:20000,currency:'INR',interval:'per-month'}}]);
  });
  assert.equal(job.url,'https://jobs.lever.co/fixture/intern-1');
  assert.equal(job.source.label,'Lever');
  assert.equal(job.level,'Internship');
  assert.deepEqual(job.compensation,{min:15000,max:20000,currency:'INR',period:'month'});
  assert.equal(canonicalJobUrl('https://boards.greenhouse.io/fixture/jobs/1?gh_src=tool'),
    'https://job-boards.greenhouse.io/fixture/jobs/1');
});

test('first-party JobPosting supplies a monthly internship stipend',()=>{
  const row={'@type':'JobPosting',title:'Designer Intern',
    jobLocation:{address:{addressLocality:'Bengaluru'}},
    baseSalary:{currency:'INR',value:{minValue:15000,maxValue:20000,unitText:'MONTH'}}};
  const [job]=structuredJobs('<script type="application/ld+json">'+JSON.stringify(row)+'</script>','https://example.org/job');
  assert.equal(job.department,'Product & design');
  assert.equal(job.source.label,'Employer careers page');
  assert.deepEqual(job.compensation,{min:15000,max:20000,currency:'INR',period:'month'});
});

test('authorized social signals must match a verified employer posting',async()=>{
  const first={url:'https://example.org/open/1',source:{status:'verified'}};
  const stale={url:'https://example.org/open/2',source:{status:'stale'}};
  await attachSocialSources([{jobs:[first,stale]}],{DISCOVERY_X_FEED_URL:'https://partner.example/feed'},
    async()=>Response.json({items:[
      {applicationUrl:first.url+'?utm_source=x',postUrl:'https://x.com/employer/status/1'},
      {applicationUrl:first.url,postUrl:'https://notx.com/employer/status/1'},
      {applicationUrl:stale.url,postUrl:'https://x.com/employer/status/2'}
    ]}));
  assert.deepEqual(first.mentions,[{label:'X',url:'https://x.com/employer/status/1'}]);
  assert.equal(stale.mentions,undefined);
});

test('optional classifier can add a known role group and cannot supply years or pay',async()=>{
  const job=enrichJob({title:'Member',description:'Research new models.'});
  await classifyUnclearJobs([{jobs:[job]}],{DISCOVERY_MODEL_URL:'http://127.0.0.1:11434/v1/chat/completions',DISCOVERY_MODEL_NAME:'test'},
    async()=>Response.json({choices:[{message:{content:JSON.stringify([
      {id:0,specialty:'AI & machine learning',level:'Mid-level',compensation:100,experience:4}
    ])}}]}));
  assert.equal(job.department,'Engineering');
  assert.equal(job.level,'Mid-level');
  assert.equal(job.compensation,null);
  assert.equal(job.experience,null);
});
