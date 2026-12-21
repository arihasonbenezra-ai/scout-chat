// Live Claude grading on synthetic evidence only. No remote auth or database.
import assert from 'node:assert/strict';
import handler from '../api/opportunity.js';
const id='00000000-0000-4000-8000-000000000099';
let opportunity={id,role_title:'Implementation Manager',stage:'applied',posting:{
  requirements:[{requirement:'Personally onboard new customers to a software platform',importance:'required'}]
}};
const claims=[];
const live=globalThis.fetch;
let calls=0;
globalThis.fetch=async (url,opts={})=>{
  if(url==='https://api.anthropic.com/v1/messages'){
    assert.equal(JSON.parse(opts.body).tool_choice.name,'record_gap_analysis');
    calls++;
    return live(url,opts);
  }
  const path=new URL(url).pathname.split('/').pop();
  if(path==='user')return Response.json({id:'synthetic'});
  if(path==='subscriptions')return Response.json([{plan:'career',status:'active'}]);
  if(path==='career_profile')return Response.json([{resume_text:'Trained 85 internal recruiters on our new software platform.'}]);
  if(path==='career_claims')return Response.json(claims);
  if(path==='career_opportunities')return Response.json([opportunity]);
  if(path==='refresh_opportunity_fit'){
    const data=JSON.parse(opts.body);
    assert.equal(data.p_expected,opportunity.posting.fit_version??null);
    opportunity={...opportunity,fit_reasons:data.p_gaps,fit_score:data.p_score,posting:{...opportunity.posting,fit_version:data.p_version}};
    return Response.json([opportunity]);
  }
  return Response.json([]);
};
const check=()=>handler({method:'POST',headers:{authorization:'Bearer fixture'},body:{action:'refresh',opportunityId:id}},
  {setHeader(){},status(n){this.code=n;return this},json(data){assert.equal(this.code,200,data.error);return data}});
try{
  await check();
  const [before]=opportunity.fit_reasons;
  console.log('Training only',before.status,before.support,before.evidence_source);
  assert.notEqual(before.status,'matched');
  const quote='I personally onboarded 18 new customers to our software platform.';
  claims.push({claim_type:'achievement',status:'fact',label:quote,evidence:[{source:'user',quote}]});
  await check();
  const [after]=opportunity.fit_reasons;
  console.log('Confirmed onboarding',after.status,after.support,after.evidence_source);
  assert.equal(after.status,'matched');
  assert.equal(after.evidence_source,'confirmed');
  const count=calls;
  assert.ok((await check()).unchanged);
  assert.equal(calls,count);
  console.log('PASS unchanged evidence skipped repeat grading');
}finally{globalThis.fetch=live}
