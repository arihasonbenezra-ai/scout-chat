import test from 'node:test';
import assert from 'node:assert/strict';
import hooks from '../api/_social-hooks.js';
async function send(body){
  const res={status(code){this.code=code;return this},json(data){this.data=data}};
  await hooks(body,res);return res;
}
test('hook drafting validates input before making a paid request',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('No request expected')});
  for(const body of [{},{brief:'',screenshotContext:''},{brief:'x'.repeat(1201),screenshotContext:''},
    {brief:'Resume detail',screenshotContext:'x'.repeat(1601)},{brief:'Resume',screenshotContext:'',image:'https://untrusted.test/image.jpg'}]){
    assert.equal((await send(body)).code,400);
  }
  assert.equal(fetch.mock.callCount(),0);
});
test('Sonnet returns three editable hooks grounded in the supplied screenshot context',async t=>{
  const previous=process.env.ANTHROPIC_API_KEY;
  t.after(()=>{if(previous===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=previous});
  process.env.ANTHROPIC_API_KEY='private-key';
  const ideas=['closeup','mobile','desktop'].map(layout=>({layout,headline:'What did you build?',body:'Show the useful detail.',
    caption:'Explore the work behind a vague bullet.',ignored:'not returned'}));
  let request;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    request=JSON.parse(options.body);
    return Response.json({content:[{type:'tool_use',name:'post_concepts',input:{ideas}}]});
  });
  const body={brief:'Show resume ownership',screenshotContext:'Illustrative onboarding example',illustrative:true};
  const result=await send(body);
  assert.equal(result.code,200);
  assert.equal(result.data.ideas.length,3);
  assert.equal(request.model,'claude-sonnet-5-5');
  assert.deepEqual(JSON.parse(request.messages[0].content),body);
  assert.match(request.system,/never describe it as a real customer result/);
  assert.equal(result.data.ideas.some(item=>'ignored' in item),false);
});
test('invalid model output cannot be applied as a graphic',async t=>{
  const previous=process.env.ANTHROPIC_API_KEY;
  t.after(()=>{if(previous===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=previous});
  process.env.ANTHROPIC_API_KEY='private-key';
  t.mock.method(globalThis,'fetch',async()=>Response.json({content:[{type:'tool_use',name:'post_concepts',input:{ideas:[
    {layout:'invented-layout',headline:'Bad',body:'',caption:''}
  ]}}]}));
  assert.equal((await send({brief:'Resume',screenshotContext:'Example'})).code,502);
});

test('screenshot-conditioned hooks use a base64 image without fetching an external URL',async t=>{
  const previous=process.env.ANTHROPIC_API_KEY;
  t.after(()=>{if(previous===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=previous});
  process.env.ANTHROPIC_API_KEY='private-key';
  let content;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.anthropic.com/v1/messages');
    content=JSON.parse(options.body).messages[0].content;
    return Response.json({content:[{type:'tool_use',name:'post_concepts',input:{ideas:
      ['mobile','desktop','closeup'].map(layout=>({headline:'What changed?',body:'Show a detail.',caption:'Try a specific example.',layout}))
    }}]});
  });
  const result=await send({brief:'Show ownership',screenshotContext:'Example',illustrative:true,image:'data:image/jpeg;base64,/9j/2Q=='});
  assert.equal(result.code,200);
  assert.deepEqual(content[0],{type:'image',source:{type:'base64',media_type:'image/jpeg',data:'/9j/2Q=='}});
  assert.equal(JSON.parse(content[1].text).illustrative,true);
  assert.equal(fetch.mock.callCount(),1);
});

test('recreation validates the request, keeps design choices local and validates every example',async t=>{
  const previous=process.env.ANTHROPIC_API_KEY;
  t.after(()=>{if(previous===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=previous});
  process.env.ANTHROPIC_API_KEY='test-key';
  const original={brief:'Show how to explain an outcome',source:'Interview practice',screenshotContext:'Illustrative conversation',illustrative:true};
  const concepts=['handoff','launch','budget'].map(word=>({
    headline:'What happened after the '+word+'?',body:'Tell the interviewer what changed.',caption:'Here is an example.',
    layout:'desktop',color:'ink',example:{question:'What changed?',answer:'I improved the '+word+'.',feedback:'Explain how.',other:'discard'}
  }));
  let request,ideas=concepts;
  const provider=t.mock.method(globalThis,'fetch',async(url,options)=>{
    request=JSON.parse(options.body);
    return Response.json({content:[{type:'tool_use',name:'post_concepts',input:{ideas}}]});
  });
  for(const input of [{mode:'unknown'},{mode:'copy',source:''},{mode:'example',source:'x'.repeat(1801)}])
    assert.equal((await send({...original,...input})).code,400);
  assert.equal(provider.mock.callCount(),0);
  for(const mode of ['copy','variation','example']){
    const result=await send({...original,mode});
    assert.equal(result.code,200);
    assert.equal(request.tool_choice,undefined);
    assert.equal(JSON.parse(request.messages[0].content).source,original.source);
    const schema=request.tools[0].input_schema.properties.ideas.items;
    assert.equal(schema.required.includes('example'),mode==='example');
    assert.equal(result.data.ideas.length,3);
    for(const item of result.data.ideas){
      assert.ok(!('layout' in item || 'color' in item));
      if(mode==='example')assert.deepEqual(Object.keys(item.example),['question','answer','feedback']);
      else assert.ok(!('example' in item));
    }
  }
  ideas=[{...concepts[0],headline:'The phone stopped ringing'},
    {...concepts[1],headline:'At 6 a.m. on launch day'},concepts[2]];
  const check=await send({...original,mode:'example'});
  assert.deepEqual(check.data.ideas.map(i=>!!i.warning),[true,true,false]);
  for(const invalid of [
    {example:undefined},{example:{...concepts[0].example,answer:' '}},
    {example:{...concepts[0].example,feedback:'x'.repeat(131)}},
    {headline:concepts[1].headline},{example:concepts[1].example},{body:''},{caption:' '}
  ]){
    ideas=[{...concepts[0],...invalid},...concepts.slice(1)];
    assert.equal((await send({...original,mode:'example'})).code,502);
  }
});
