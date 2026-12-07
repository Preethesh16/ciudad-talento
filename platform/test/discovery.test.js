import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCompanies,regionalJobs,publishedContacts} from '../src/discovery-refresh.js';

test('regional board counts only explicit Bengaluru openings, once per application URL',()=>{
  const base={id:1,title:'Developer',location:{name:'Bangalore, India'},absolute_url:'https://example.org/jobs/1'};
  const jobs=regionalJobs([base,{...base,id:2},{...base,id:3,location:{name:'Remote, India'}},{...base,id:4,application_deadline:'2020-01-01'}]);
  assert.deepEqual(jobs.map(j=>j.external_id),['2']);
});
test('public facts are parsed without running scripts or creating missing office locations',()=>{
  const startups=[{kind:'startup',slug:'sample',name:'Sample',area:'Example',lat:'$undefined',lng:'$undefined',founders:'$undefined',description:'Do not reprint'}];
  const html='<script>self.__next_f.push('+JSON.stringify([1,JSON.stringify({startups})])+')</script>';
  const [row]=parseCompanies(html);
  assert.equal(row.coordinates,null);assert.equal(row.founderVerified,false);assert.equal(row.summary.includes('Do not reprint'),false);
});
test('email evidence requires a public company-domain recruiting inbox or named founder record',()=>{
  assert.equal(publishedContacts('<a href="mailto:founder@elsewhere.test">','https://example.org'),null);
  assert.equal(publishedContacts('<a href="mailto:support@example.org">','https://example.org'),null);
  assert.equal(publishedContacts('<a href="mailto:jobs@example.org">','https://example.org').emailLabel,'Published recruiting inbox');
  const html='<script type="application/ld+json">'+JSON.stringify({founder:{name:'Alex Doe',email:'alex@example.org'}})+'</script>';
  assert.equal(publishedContacts(html,'https://example.org','Alex Doe').email,'alex@example.org');
  assert.equal(publishedContacts(html,'https://example.org','Someone else'),null);
});
