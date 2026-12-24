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
