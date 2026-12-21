import test from 'node:test';
import assert from 'node:assert/strict';
import { prepTrends, coachingFocus, comparableSets } from '../js/prep-trends.js';
import { prepHistory } from '../api/_prep-history.js';

const target = {role:'Senior Recruiter', mode:'practice', family:'People & Talent'};
const rows = (...scores) => scores.map((score,i) => ({
  ...target, conversation_id:String(i),
  dimensions:[{dimension:'Ownership',score,verified:true,evidence_quote:'secret',improvement:'secret'}]
}));
test('two low scores in three rated sessions trigger focused practice', () => {
  const trends = prepTrends(rows(2,5,3),target);
  assert.equal(trends[0].key,'recurring');
  assert.match(coachingFocus(trends), /Ownership/);
  assert.doesNotMatch(coachingFocus(trends), /secret/);
});
test('requires sustained improvement after prior low evidence', () => {
  assert.equal(prepTrends(rows(4,5,4,2),target)[0].key,'improved');
  assert.deepEqual(prepTrends(rows(4,5,2),target),[]);
  assert.deepEqual(prepTrends(rows(4,5,5),target),[]);
});
test('do not pool different roles, families or modes', () => {
  const [a,b] = rows(1,2);
  assert.deepEqual(prepTrends([a,{...b,mode:'star'},{...b,role:'Recruiter'},{...b,family:'General'}],target),[]);
  assert.equal(comparableSets([a,{...b,role:' senior  RECRUITER '}],target).length,2);
  assert.deepEqual(prepTrends([a,b],{...target,role:null}),[]);
});
test('exclude retries, duplicate dimensions, anonymous rows and active set', () => {
  const [a,b] = rows(2,2);
  a.dimensions.push(a.dimensions[0]);
  assert.deepEqual(prepTrends([a,a,b,{...b,conversation_id:null}],target,'1'),[]);
});
test('ignore unverified, invalid and untested scores', () => {
  const sets = rows(2,3,null,0,6,1.5);
  sets[1].dimensions[0].verified = false;
  assert.equal(coachingFocus(prepTrends(sets,target)),'');
});
test('history request is user scoped and uses session token', async t => {
  let request;
  t.mock.method(globalThis,'fetch',async (url, opts)=>{
    request = {url:new URL(url),opts};
    return Response.json(rows(1,2));
  });
  const context = await prepHistory('https://example.invalid','anon','session','me',target);
  assert.match(context,/Ownership/);
  assert.equal(request.url.searchParams.get('user_id'),'eq.me');
  assert.equal(request.url.searchParams.get('family'),'eq.People & Talent');
  assert.equal(request.opts.headers.Authorization,'Bearer session');
});
test('history outage does not interrupt coaching', async t => {
  t.mock.method(globalThis,'fetch',async ()=>{throw Error('timeout');});
  assert.equal(await prepHistory('https://example.invalid','anon','session','me',target),'');
});
