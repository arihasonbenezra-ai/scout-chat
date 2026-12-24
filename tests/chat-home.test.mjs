import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/chat.js';

async function chat(t,plan,options={}){
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    const path=new URL(url).pathname;
    calls.push(path);
    if(path==='/auth/v1/user')return Response.json({id:'user-id'});
    if(path.endsWith('/subscriptions'))return Response.json([{status:'active',plan,...options.subscription}]);
    if(path.endsWith('/career_profile'))return Response.json([{target_role_title:'Operations director'}]);
    if(path.endsWith('/career_claims'))return Response.json([]);
    if(path==='/v1/messages'){
      calls.push(JSON.parse(init.body));
      return Response.json({content:[{type:'text',text:'Which part of your work gives you energy?'}]});
    }
    throw new Error('Unexpected API call '+path);
  });
  const res={code:200, setHeader(){},status(n){this.code=n;return this},json(r){this.body=r}};
  await handler({headers:plan?{authorization:'Bearer example'}:{},method:'POST',
    body:{mode:'chat',messages:[{role:'user',content:'I want to change careers'}],...options.body}},res);
  return {res,calls};
}
test('guest Chat requires sign-in before any model or data access',async t=>{
  const {res,calls}=await chat(t,null);
  assert.equal(res.code,401);
  assert.deepEqual(calls,[]);
});
for(const plan of ['free','job_search','expired']){
  test(plan+' does not get open coaching or spend a practice turn',async t=>{
    const {res,calls}=await chat(t,plan==='expired'?'career':plan,plan==='expired'?{subscription:{current_period_end:'2001-01-01'}}:{});
    assert.equal(res.code,403);
    assert.deepEqual(calls,['/auth/v1/user','/rest/v1/subscriptions']);
  });
}
test('Career Chat uses the saved goal, independent of scored prep',async t=>{
  const {res,calls}=await chat(t,'career');
  assert.equal(res.code,200);
  assert.match(res.body.content[0].text,/energy/);
  assert.match(calls.at(-1).system,/Operations director/);
  assert.doesNotMatch(calls.at(-1).system,/Question 1 of/);
  assert.equal(calls.filter(c=>c==='/v1/messages').length,1);
});
test('Chat rejects unsupported message types before loading memory',async t=>{
  const {res,calls}=await chat(t,'career',{body:{messages:[{role:'user',content:[]}]}});
  assert.equal(res.code,400);
  assert.equal(calls.length,2);
});
