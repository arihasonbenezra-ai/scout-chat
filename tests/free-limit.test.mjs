import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/chat.js';

async function request(t, mode, {used=0, allowed=true, plan='free', followup=false}={}){
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    const path=new URL(url).pathname;
    calls.push(path);
    if(path==='/auth/v1/user')return Response.json({id:'owner'});
    if(path.endsWith('/subscriptions'))return Response.json([{status:'active',plan,free_prep_turns_used:used}]);
    if(path.includes('/rpc/use_free_')){
      assert.equal(JSON.parse(init.body).p_limit,mode==='resume'?1:8);
      return allowed===null?new Response(null,{status:503}):Response.json(allowed);
    }
    if(path==='/v1/messages')return Response.json({content:[{type:'text',text:'Tell me about a project you led.'}]});
    return Response.json([]);
  });
  const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(data){this.body=data}};
  const messages=[{role:'user',content:mode==='practice'?'Start the session now.':'Here is my resume.'}];
  if(followup)messages.push({role:'assistant',content:'Review'}, {role:'user',content:'Can you explain?'});
  await handler({headers:{authorization:'Bearer example'},method:'POST',body:{mode,messages}},res);
  return {calls,res,signal:res.headers['X-Ezzy-Free-Limit']};
}
for(const mode of ['resume','practice']){
  test(mode+' final included response is delivered with an inline notice signal',async t=>{
    const {res,signal,calls}=await request(t,mode,{used:7});
    assert.equal(res.code,200);
    assert.equal(signal,mode);
    assert.ok(calls.includes('/v1/messages'));
    assert.ok(res.body.content[0].text);
  });
  test(mode+' rejected at the usage gate never reaches the model',async t=>{
    const {res,signal,calls}=await request(t,mode,{allowed:false});
    assert.equal(res.code,mode==='resume'?403:429);
    assert.equal(res.body.error,mode==='resume'?'free_resume_limit_reached':'free_prep_limit_reached');
    assert.equal(signal,undefined);
    assert.ok(!calls.includes('/v1/messages'));
  });
  test(mode+' counter failure gives a retryable response without selling a plan',async t=>{
    const {res,signal,calls}=await request(t,mode,{allowed:null});
    assert.equal(res.code,503);
    assert.equal(res.body.error,'usage_unavailable');
    assert.equal(signal,undefined);
    assert.ok(!calls.includes('/v1/messages'));
  });
}
test('earlier practice replies are uninterrupted',async t=>{
  const {res,signal}=await request(t,'practice',{used:6});
  assert.equal(res.code,200);
  assert.equal(signal,undefined);
});
test('resume follow-ups do not consume a new review or repeat the notice',async t=>{
  const {res,signal,calls}=await request(t,'resume',{followup:true});
  assert.equal(res.code,200);
  assert.equal(signal,undefined);
  assert.ok(!calls.some(c=>c.includes('/rpc/use_free_')));
});
test('paid practice does not show an old free limit',async t=>{
  const {res,signal,calls}=await request(t,'practice',{used:7,plan:'career'});
  assert.equal(res.code,200);
  assert.equal(signal,undefined);
  assert.ok(!calls.some(c=>c.includes('/rpc/use_free_')));
});
