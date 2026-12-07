import test from 'node:test';
import assert from 'node:assert/strict';
import {roleTextCoverage} from '../public/match-terms.js';
test('coverage counts distinct terms present in the edited résumé against the role text',()=>{
  const job={title:'SQL Engineer',description:'SQL, Python and Redis.'};
  assert.deepEqual(roleTextCoverage('SQL SQL; Python.',job),{percent:50,matched:['sql','python'],total:4});
  assert.equal(roleTextCoverage('Rust',job).percent,0);
  assert.equal(roleTextCoverage('SQL Engineer Redis Python',job).percent,100);
  assert.equal(roleTextCoverage('SQL',{title:'the',description:''}).percent,null);
});
