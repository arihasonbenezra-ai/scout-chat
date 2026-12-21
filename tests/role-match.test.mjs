import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import * as matcher from '../js/role-match.js';
import {fetchListings} from '../api/_jobs.js';
const js=readFileSync(new URL('../js/features.js',import.meta.url),'utf8');
const rank=vm.runInNewContext(js.slice(js.indexOf('var ROLE_SKIP ='),js.indexOf('async function roleSummary('))+'\nrankRole',{ROLE_MATCHER:matcher});
const user=(quote)=>({status:'fact',claim_type:'achievement',evidence:[{quote,source:'user'}]});
const training=user('Trained 85 recruiters.');
test('training supports a transfer but direct experience ranks higher, title gate stays first',()=>{
 const skills=matcher.candidateSkills({},[training]);
 const role=(topic,title='Senior Product Manager')=>rank({title,skill_signals:[topic]}, {}, ['product','manager'],skills);
 assert.equal(role('Training','Product Marketing Manager'),null);
 assert.equal(role('Training','Production Manager'),null);
 assert.ok(role('Training').score>role('Customer onboarding').score);
 assert.ok(role('Customer onboarding').score>role('Python').score);
 assert.match(role('Customer onboarding').matches[0].reason,/customers/);
 assert.equal(role('Training').matches[0].source,'Confirmed by you');
 assert.equal(role('Training').matches[0].reason,undefined);
});
test('ignore unsupported, negated, aspirational and outdated evidence',()=>{
 const skills=matcher.candidateSkills({resume_text:'No SQL experience.\nSeeking Java roles.\nUsed JavaScript.'},[
 {...training,status:'inferred'}, {...training,claim_type:'preference'},
 {status:'fact',claim_type:'skill',evidence:[{verified:true,quote:'Built Python scripts'}]},
 {...user('Docker'),evidence:[{source:'user',quote:'Docker',verified:false}]}
 ]);
 assert.deepEqual([...skills.keys()],['JavaScript']);
});
test('legacy manual skills use label and missing feed text uses visible metadata',()=>{
 const skills=matcher.candidateSkills({},[{...user('Added by you'),claim_type:'skill',label:'Python'}]);
 const match=matcher.roleOverlap({title:'Python Developer'},skills);
 assert.equal(match.matches[0].quote,'Python');
 assert.equal(match.matches[0].where,'Title or department');
});
test('feed retains only skill labels and posted pay',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({jobs:[{id:1,title:'Developer',absolute_url:'https://example.com',content:'<p>Python and SQL. Java is not required.</p>'}]}));
 const [listing]=await fetchListings('greenhouse','fixture');
 assert.deepEqual(listing.skill_signals,['Python','SQL']);
 assert.equal('postingText' in listing,false);
});
test('ordinary verbs do not imply software experience',()=>{
 assert.deepEqual(matcher.skillSignals('I excel at coaching and react to changes quickly.'),[]);
});
