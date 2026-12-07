import test from 'node:test';
import assert from 'node:assert/strict';
import {discoveredJobs,isDiscoveryId} from '../src/tailoring.js';
import {rankRoles,renderLatex,validateDocument} from '../src/resume.js';

test('role-specific versions can identify new catalogue roles without a database job row',()=>{
  const job={title:'Data engineer',url:'https://example.org/apply/12',location:'Bengaluru'};
  const company={name:'Example',id:'example',city:'Bengaluru',jobs:[job,{...job}]};
  const [first,...rest]=discoveredJobs([company]);
  assert.equal(rest.length,0);
  assert.ok(isDiscoveryId(first.id));
  assert.equal(discoveredJobs([{...company,jobs:[{...job,title:'Senior data engineer'}]}])[0].id,first.id);
});

test('rank explanations distinguish editable background, preferences and résumé evidence',()=>{
  const [r]=rankRoles('Built a database',[{title:'Product analyst',description:'Needs PostgreSQL and forecasting in finance'}],
    {skills:'PostgreSQL',target_role:'Analyst',interests:['finance']});
  assert.deepEqual(r.profileFacts,['postgresql']);assert.deepEqual(r.evidence,[]);
  assert.deepEqual(r.preferences,['analyst','finance']);
});

test('all supported LaTeX layouts preserve facts, while unsupported input stays invalid',()=>{
  const doc={name:'A & B',sections:[{title:'Projects',entries:['Reviewed 20% of records']}]};
  const sources=['classic','compact','technical'].map(template=>renderLatex({...doc,template}));
  assert.equal(new Set(sources).size,3);
  for(const source of sources)assert.ok(source.includes('20\\%'));
  assert.equal(validateDocument({...doc,template:'unknown'}),false);
});
