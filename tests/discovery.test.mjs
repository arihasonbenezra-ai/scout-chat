import test from 'node:test';
import assert from 'node:assert/strict';
import {discover, supportedDraft} from '../api/_discovery.js';
import extract from '../api/extract.js';
import {evidenceGuard} from '../api/_evidence.js';

const quote = 'Helped implement the recruiting platform.';
const resume = 'Senior Recruiter. '+quote;
const jd = 'Led an enterprise Workday migration.';
const answer = 'I trained 85 recruiters.';
const turns = [{kind:'ownership',answer}];
function mockTool(t,input) {
  return t.mock.method(globalThis,'fetch',async()=>Response.json({content:[
    {type:'tool_use',name:'explore_achievement',input}
  ]}));
}
test('a posting cannot supply a discovery passage or a selected example',async t=>{
  const mock=mockTool(t,{quote:jd,next:'scope'});
  assert.deepEqual(await discover({},resume,jd),{done:true});
  assert.equal((await discover({quote:jd,turns},resume,jd)).status,400);
  assert.equal(mock.mock.callCount(),1);
});
test('do not repeat a question or send job text after choosing a passage',async t=>{
  const mock=mockTool(t,{quote:jd,next:'ownership'});
  const result=await discover({quote,turns},resume,jd);
  assert.equal(result.quote,quote);
  assert.notEqual(result.kind,'ownership');
  assert.equal(result.question.split('?').length,2);
  assert.ok(!mock.mock.calls[0].arguments[1].body.includes('Workday'));
});
test('three skips never produce a claim or require a fourth question',async()=>{
  const skipped=['scope','ownership','impact'].map(kind=>({kind,answer:''}));
  assert.deepEqual(await discover({quote,turns:skipped},resume,jd),{done:true});
  assert.equal((await discover({quote,turns:[...skipped,...turns]},resume,jd)).status,400);
});
test('rejected drafts fall back to whole answers without inventing a metric',async t=>{
  mockTool(t,{next:'finish',draft:'Trained 850 recruiters in Workday.'});
  const out=await discover({quote,turns},resume,jd);
  assert.equal(out.draft,answer);
  assert.equal(out.verbatim,true);
});
test('scope, unit changes and loss of qualifications fail the wording check',()=>{
  assert.equal(supportedDraft('Trained 85 recruiters.',answer),true);
  assert.equal(supportedDraft('Led the rollout.',answer),false);
  assert.equal(supportedDraft('Trained 85 teams.',answer+' Worked with teams.'),false);
  assert.equal(supportedDraft('Led the rollout.','I did not lead the rollout. Led meetings.'),false);
  assert.equal(supportedDraft('Increased revenue by 30%.','Increased revenue by 30 dollars.'),false);
});
test('a confirmed accomplishment can support a future opportunity match',()=>{
  const claim={status:'fact',claim_type:'achievement',label:answer,evidence:[{source:'user',quote:answer}]};
  const grade={requirement:'Train recruiters',status:'matched',support:'direct',evidence_quote:answer};
  assert.equal(evidenceGuard(resume)(grade).status,'partial');
  assert.equal(evidenceGuard(resume,[claim])(grade).status,'matched');
});
async function request(body) {
  return extract({method:'POST',headers:{authorization:'Bearer fixture'},body},
    {setHeader(){},status(code){this.code=code;return this;},json(value){return {code:this.code,value};}});
}
test('single review credits do not unlock the Career interview',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async url=>Response.json(url.includes('/auth/')?{id:'test'}:[{plan:'resume_review',resume_review_credits:1}]));
  assert.equal((await request({action:'discover',resumeText:resume})).code,403);
  assert.equal(mock.mock.callCount(),2);
});
test('resume extraction never treats the posting as personal evidence',async t=>{
  let stored, prompt;
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.includes('/auth/'))return Response.json({id:'test'});
    if(url.includes('subscriptions'))return Response.json([{plan:'career',status:'active'}]);
    if(url.includes('api.anthropic.com')){
      prompt=JSON.parse(opts.body).messages[0].content;
      return Response.json({content:[{type:'tool_use',input:{claims:[{
        claim_type:'experience',label:'Migration',status:'fact',evidence_quote:jd
      }]}}]});
    }
    if(url.includes('career_claims'))stored=JSON.parse(opts.body);
    return Response.json([]);
  });
  assert.equal((await request({resumeText:resume,jdText:jd})).code,200);
  assert.doesNotMatch(prompt,/Workday/);
  assert.equal(stored[0].status,'inference');
  assert.equal(stored[0].evidence[0].verified,false);
});
test('allow natural verb endings but reject reversed metrics',()=>{
  const source='I reduced time to hire from 50 days to 41 days.';
  assert.ok(supportedDraft('Reducing time to hire from 50 days to 41 days.',source));
  assert.equal(supportedDraft('Reduced time to hire from 41 days to 50 days.',source),false);
});
