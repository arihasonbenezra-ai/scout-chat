// Live grading only. Simulate posting extraction, auth and storage in this process.
import opportunity from '../api/opportunity.js';
import gapAnalysis from '../api/gap-analysis.js';
import assert from 'node:assert/strict';

const resumeText = 'Partnered with engineering leadership for five years. Managed six recruiters. Supported annual budget planning. Built services in C++. Reduced time to hire by 20%.';
const cases = [
  ['Manage engineering teams', 'partial'],
  ['Manage recruiters', 'matched'],
  ['Own the annual budget', 'partial'],
  ['Perform surgery', 'missing'],
  ['Mandatory active nursing license', 'missing'],
  ['Learn the internal CRM during onboarding', 'missing'],
  ['Build services in C++', 'matched'],
  ['Reduce time to hire', 'matched']
];
const requirements = cases.map(([requirement]) => ({ requirement, importance:'required', category:'skill' }));
const jdText = requirements.map(r => r.requirement).join('\n');
const liveFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (url === 'https://api.anthropic.com/v1/messages') {
    const name = JSON.parse(options.body).tool_choice.name;
    if (name === 'record_gap_analysis') return liveFetch(url, options);
    return Response.json({content:[{type:'tool_use',name,input:{requirements,role_title:'Synthetic test'}}]});
  }
  const path = new URL(url).pathname;
  if (path === '/auth/v1/user') return Response.json({id:'synthetic'});
  if (path.endsWith('/subscriptions')) return Response.json([{plan:'career',status:'active'}]);
  if (path.endsWith('/career_profile')) return Response.json([{resume_text:resumeText}]);
  if (path.endsWith('/career_opportunities')) return Response.json(JSON.parse(options.body));
  return Response.json([]);
};
try {
  for (const [name, handler] of Object.entries({gapAnalysis, opportunity})) {
    const result = await handler({method:'POST',headers:{authorization:'Bearer synthetic'},body:{resumeText,jdText}},{
      setHeader(){}, status(code){this.code=code;return this;}, json(data){assert.equal(this.code,200,data.error);return data;}
    });
    const grades = result.gaps ?? result.opportunity.fit_reasons;
    console.log(name);
    console.table(grades.map(({requirement,status,qualification,support})=>({requirement,status,qualification,support})));
    assert.equal(grades[4].qualification, 'eligibility');
    assert.equal(grades[5].qualification, 'trainable');
    assert.equal(grades[2].support, 'scope_gap');
    if (grades.some((g,i)=>g.status!==cases[i][1] || (g.status!=='missing' && !g.evidence_quote)) || grades.length!==cases.length) process.exitCode=1;
  }
} finally {
  globalThis.fetch = liveFetch;
}
