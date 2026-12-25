import test from 'node:test';
import assert from 'node:assert/strict';
import draft from '../api/_reel-draft.js';
import {cleanScenes} from '../email/social/video-templates.js';
async function send(brief){
  const res={status(code){this.code=code;return this},json(value){this.body=value}};
  await draft({brief},res);
  return res;
}
function mock(t,reply){
  const key=process.env.ANTHROPIC_API_KEY;
  t.after(()=>{if(key===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=key});
  process.env.ANTHROPIC_API_KEY='test-key';
  return t.mock.method(globalThis,'fetch',async(url,options)=>Response.json({content:[{type:'tool_use',name:'draft_reel',input:reply(JSON.parse(options.body))}]}));
}
const sample=()=>({caption:'Try describing your last shift.',scenes:['What do you schedule?','Show one shift change.','Ask Ezzy about coverage.'].map(headline=>({
  headline,label:'Job fit',body:'Who covered the shift?',spoken:'Think of the last time you coordinated coverage.',expression:'thinking',color:'paper',seconds:6,
  layout:'mobile',screen:'irrelevant',scheduledAt:'tomorrow'
}))});
test('empty and oversized briefs never trigger a paid API request',async t=>{
  const request=mock(t,sample);
  for(const brief of [null,1,'   ','x'.repeat(1201)])assert.equal((await send(brief)).code,400);
  assert.equal(request.mock.callCount(),0);
});
test('only the requested visual and script fields enter the editor',async t=>{
  let payload;
  const request=mock(t,body=>{payload=body;return sample()});
  const result=await send('Scheduling at a store');
  assert.equal(result.code,200);
  assert.equal(request.mock.callCount(),1);
  assert.deepEqual(JSON.parse(payload.messages[0].content),{brief:'Scheduling at a store'});
  assert.equal(payload.tools.length,1);
  assert.equal(payload.model,'claude-sonnet-5-5');
  assert.equal(payload.tool_choice,undefined,'Sonnet rejects forced tool selection');
  assert.equal(cleanScenes(result.body.scenes).length,3);
  assert.equal(result.body.caption,sample().caption);
  for(const s of result.body.scenes){
    assert.equal(s.layout,'portrait');assert.equal(s.seconds,6);
    assert.equal(s.scheduledAt,undefined);assert.equal(s.screen,undefined);
  }
});
test('incomplete, repetitive or invalid drafts are rejected without retries',async t=>{
  let data;
  const request=mock(t,()=>data);
  for(const mutate of [d=>d.scenes.pop(),d=>d.scenes[1].seconds=100,d=>d.caption='',d=>d.scenes[2].spoken='',d=>d.scenes[1].color='invalid',d=>d.scenes[0].headline=d.scenes[2].headline]){
    data=sample();mutate(data);
    assert.equal((await send('Draft')).code,502);
  }
  assert.equal(request.mock.callCount(),6);
});

test('request rejection and missing tool results have distinct safe messages without retries',async t=>{
  const previous=process.env.ANTHROPIC_API_KEY;
  t.after(()=>{if(previous===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=previous});
  process.env.ANTHROPIC_API_KEY='test-key';
  const responses=[Response.json({error:{message:'private provider text'}},{status:400}),Response.json({content:[]})];
  const request=t.mock.method(globalThis,'fetch',async()=>responses.shift());
  const rejected=await send('Draft');
  assert.match(rejected.body.error,/HTTP 400/);
  assert.doesNotMatch(rejected.body.error,/private provider text/);
  assert.match((await send('Draft')).body.error,/editable Reel/);
  assert.equal(request.mock.callCount(),2);
});
