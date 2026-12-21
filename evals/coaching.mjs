// Optional paid smoke test. Only synthetic chat prompts reach Claude.
import assert from 'node:assert/strict';
import chat from '../api/chat.js';
const live = globalThis.fetch;
const role = 'Senior Recruiter';
for (const mode of ['practice','star']) {
  let prompt;
  globalThis.fetch = async (url, opts) => {
    if (url === 'https://api.anthropic.com/v1/messages') {
      prompt = JSON.parse(opts.body).system;
      return live(url, opts);
    }
    const path = new URL(url).pathname;
    if (path.endsWith('/user')) return Response.json({id:'fixture'});
    if (path.endsWith('/subscriptions')) return Response.json([{plan:'career',status:'active'}]);
    if (path.endsWith('/prep_scores')) return Response.json([1,2].map(i => ({
      conversation_id:String(i), mode, role, family:'People & Talent',
      dimensions:[{dimension:'Hiring manager pushback', verified:true, score:2, evidence_quote:'PRIVATE_HISTORY'}]
    })));
    return Response.json([]);
  };
  try {
    const data = await chat({method:'POST',headers:{authorization:'Bearer fixture'},body:{
      mode,role,messages:[{role:'user',content:'Begin the interview.'}]
    }},{setHeader(){},status(n){this.code=n;return this;},json(d){assert.equal(this.code,200,d.error?.message || d.error);return d;}});
    assert.match(prompt,/Hiring manager pushback/);
    assert.doesNotMatch(prompt,/PRIVATE_HISTORY/);
    const reply = data.content.filter(b=>b.type==='text').map(b=>b.text).join(' ');
    assert.ok(reply.length);
    assert.doesNotMatch(reply,/PRIVATE_HISTORY|Low in 2 of 2/i);
    console.log(mode,reply);
  } finally { globalThis.fetch = live; }
}
