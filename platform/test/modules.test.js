import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {calendarDay, fetchJobs} from '../src/job-feeds.js';
import {parseUpload, rankRoles, renderLatex} from '../src/resume.js';
import {suggestEdits} from '../src/model.js';

test('Ashby uses its published feed and omits an unlisted role',async()=>{
  const results=await fetchJobs({provider:'ashby',board_key:'fixture'},async(url)=>{
    assert.equal(url,'https://api.ashbyhq.com/posting-api/job-board/fixture?includeCompensation=true');
    return Response.json({jobs:[
      {title:'Open role',jobUrl:'https://jobs.ashbyhq.com/fixture/open',isListed:true,descriptionPlain:'Show evidence.'},
      {title:'Unlisted role',jobUrl:'https://jobs.ashbyhq.com/fixture/hidden',isListed:false}
    ]});
  });
  assert.deepEqual(results.map((row)=>row.external_id),['open']);
});

test('malformed or failed feed rejects instead of publishing an empty catalogue',async()=>{
  const board={provider:'greenhouse',board_key:'fixture'};
  await assert.rejects(fetchJobs(board,async()=>Response.json({error:'Unavailable'})),/missing/);
  await assert.rejects(fetchJobs(board,async()=>new Response(null,{status:503})),/503/);
  await assert.rejects(fetchJobs({provider:'ashby',board_key:'..//other'},async()=>{throw new Error('Unexpected network call');}),/Unsupported/);
});

test('daily claim uses the configured local calendar date',()=>{
  assert.equal(calendarDay(new Date('2026-12-07T20:00:00Z'),'Asia/Kolkata'),'2026-12-08');
});

test('ranking uses the active résumé and returns matching terms',()=>{
  const [first]=rankRoles('TypeScript PostgreSQL customer tools',[
    {title:'Accountant',description:'Reconciliation bookkeeping'},
    {title:'TypeScript engineer',description:'Build systems with PostgreSQL'}
  ]);
  assert.equal(first.job.title,'TypeScript engineer');
  assert.ok(first.evidence.includes('postgresql'));
});

test('uploaded TXT is extracted and user-provided TeX is escaped',async()=>{
  const data=await parseUpload({originalname:'fixture.txt',buffer:Buffer.from('Example skill')});
  assert.equal(data.text,'Example skill');
  const tex=renderLatex({name:'User & Test',sections:[{title:'Engineering',entries:['\\input{private} earned 5%']}]});
  assert.ok(tex.includes('User \\& Test'));
  assert.ok(tex.includes('\\textbackslash{}input\\{private\\}'));
  assert.ok(tex.includes('5\\%'));
  assert.throws(()=>renderLatex({name:' ',sections:[]}),/Invalid/);
});

test('model suggestions must reference an accepted fact and stay advisory',async()=>{
  const edits=await suggestEdits({name:'Candidate',sections:[{title:'Work',entries:['Built a project.']}]},
    {title:'Developer',description:'Build software'}, {url:'http://127.0.0.1:11434/v1',name:'fixture'},async()=>{
      return Response.json({choices:[{message:{content:JSON.stringify({edits:[
        {factId:'0.0',proposedText:'Built a software project.',reason:'Clarify'},
        {factId:'7.8',proposedText:'Unrelated claim',reason:'Invalid'}
      ]})}}]});
    });
  assert.equal(edits.length,1);
  assert.equal(edits[0].original,'Built a project.');
  await assert.rejects(suggestEdits({name:'Candidate',sections:[]},{title:'Role',description:''},
    {url:'https://external.example',name:'fixture'}),/local model/);
});

if (process.env.RESUME_PDF_FIXTURE) {
  test('text is extracted from the example PDF',async()=>{
    const parsed=await parseUpload({originalname:'fixture.pdf',buffer:await readFile(process.env.RESUME_PDF_FIXTURE)});
    assert.match(parsed.text,/Information Science/);
  });
}
