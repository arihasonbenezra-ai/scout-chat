// Run explicitly with node --env-file=.env.local evals/grading.mjs. One paid synthetic evaluation.
import assert from 'node:assert/strict';
import { evidenceGuard, evidenceInstruction } from '../api/_evidence.js';
import { alignGrades, gradeFields, gradingInstruction } from '../api/_requirements.js';
const resume = 'Partnered with engineering leadership for five years. Managed six recruiters. Supported annual budget planning.';
const reqs = ['Manage engineering teams','Manage recruiters','Own the annual budget','Perform surgery'].map(requirement => ({requirement}));
const properties = {...gradeFields, evidence_quote:{type:'string'}};
const tool = {name:'grade',input_schema:{type:'object',required:['gaps'],properties:{gaps:{type:'array',items:{type:'object',properties,required:Object.keys(properties)}}}}};
const response = await fetch('https://api.anthropic.com/v1/messages',{
  method:'POST',headers:{'content-type':'application/json','anthropic-version':'2023-06-01','x-api-key':process.env.ANTHROPIC_API_KEY},
  body:JSON.stringify({model:'claude-haiku-5-5',max_tokens:1200,tools:[tool],tool_choice:{type:'tool',name:'grade'},
    system:[gradingInstruction,evidenceInstruction,'Use missing for no evidence, partial for related experience.'].join(' '),
    messages:[{role:'user',content:['Resume: '+resume,...reqs.map((r,i)=> (i+1)+'. '+r.requirement)].join('\n')}]})
});
assert.ok(response.ok,'Anthropic HTTP '+response.status);
const data = await response.json();
const grades = alignGrades(reqs,data.content.find(b=>b.type==='tool_use')?.input.gaps);
assert.ok(grades);
const results = grades.map(evidenceGuard(resume));
console.table(results.map((g,i)=>({requirement:g.requirement,raw:grades[i].status,final:g.status})));
assert.deepEqual(results.map(g=>g.status),['partial','matched','partial','missing']);
