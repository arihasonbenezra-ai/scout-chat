import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import redditCopy from '../api/_reddit-copy.js';
import handler from '../api/admin.js';
const input={brief:'Explain a vague resume bullet with an illustrative example.',community:'r/example',rules:'No links. Disclose affiliations.',mode:'practical'};
function response(){return {setHeader(){},status(code){this.code=code;return this},json(data){this.data=data}}}
function key(t){const original=process.env.ANTHROPIC_API_KEY;t.after(()=>{if(original===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=original});process.env.ANTHROPIC_API_KEY='test-private-key'}
const output=()=>({content:[{type:'tool_use',name:'reddit_drafts',input:{drafts:[1,2,3].map(n=>({title:'What did you own? '+n,body:'Try naming the part you built.',extra:'ignored'})),notes:'Review the community rules.'}}]});
test('Reddit requires an admin session before requesting paid generation',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected provider call')});
  const res=response();await handler({method:'POST',headers:{},body:{action:'redditDraft',...input}},res);
  assert.equal(res.code,401);assert.equal(fetch.mock.callCount(),0);
});
test('Reddit validates mode and all input limits before requesting generation',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected provider call')});
  for(const body of [null,{}, {...input,brief:''},{...input,brief:'x'.repeat(2401)},{...input,community:'x'.repeat(101)},{...input,rules:'x'.repeat(5001)},{...input,mode:'invented'}]){
    const res=response();await redditCopy(body,res);assert.equal(res.code,400);
  }
  assert.equal(fetch.mock.callCount(),0);
});
test('authenticated Reddit drafting uses Sonnet, preserves context and adds affiliation',async t=>{
  key(t);const original=process.env.ADMIN_SESSION_SECRET;
  t.after(()=>{if(original===undefined)delete process.env.ADMIN_SESSION_SECRET;else process.env.ADMIN_SESSION_SECRET=original});
  process.env.ADMIN_SESSION_SECRET=randomUUID();
  const payload=Buffer.from(JSON.stringify({exp:Date.now()+60000})).toString('base64url');
  const session=payload+'.'+createHmac('sha256',process.env.ADMIN_SESSION_SECRET).update(payload).digest('hex');
  let request;
  t.mock.method(globalThis,'fetch',async(url,options)=>{assert.equal(url,'https://api.anthropic.com/v1/messages');request=JSON.parse(options.body);return Response.json(output())});
  const res=response();await handler({method:'POST',headers:{'x-admin-session':session},body:{action:'redditDraft',...input}},res);
  assert.equal(res.code,200);assert.equal(request.model,'claude-sonnet-5-5');
  assert.deepEqual(JSON.parse(request.messages[0].content),input);
  assert.match(request.system,/never pretend to be an unaffiliated customer/);
  assert.match(request.system,/never imply/i);
  assert.equal(res.data.drafts.length,3);
  assert.ok(res.data.drafts.every(d=>d.body.endsWith('Disclosure: I’m part of the team behind Ezzy.')));
  assert.equal('extra' in res.data.drafts[0],false);
});
test('Reddit rejects incomplete or oversized provider output and provider errors',async t=>{
  key(t);let result;
  t.mock.method(globalThis,'fetch',async()=>result);
  for(const data of [{content:[]}, {content:[{type:'tool_use',name:'reddit_drafts',input:{drafts:[],notes:''}}]},
    {content:[{type:'tool_use',name:'reddit_drafts',input:{drafts:[1,2,3].map(()=>({title:'x'.repeat(301),body:'text'})),notes:''}}]}]){
    result=Response.json(data);const res=response();await redditCopy(input,res);assert.equal(res.code,502);
  }
  result=Response.json({error:'provider details'},{status:429});const res=response();await redditCopy(input,res);
  assert.equal(res.code,502);assert.doesNotMatch(JSON.stringify(res.data),/provider details/);
});
