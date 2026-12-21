// Explicit opt-in only. Up to four live Claude calls, no database writes.
import assert from 'node:assert/strict';
import {discover} from '../api/_discovery.js';
const resume = 'Senior Recruiter, Example Company, 2022 to present. Responsible for implementing a new applicant tracking system. Coordinated vendor calls. Organized the quarterly hiring review.';
const target = 'Director of Talent Operations. Lead HR technology rollouts and improve hiring efficiency. Experience with Workday preferred.';
const examples = {
  ownership:'I led the applicant tracking system rollout and trained 85 recruiters.',
  scope:'The rollout covered 12 business units and 85 recruiters.',
  impact:'The rollout reduced time to hire from 50 days to 41 days.',
  decision:'I chose a phased rollout to reduce disruption.',
  influence:'I recruited a trainer from each business unit.',
  technical:'I configured the recruiting workflows.',
  challenge:'I worked around different hiring workflows across 12 business units.',
  comparison:'Before the rollout, recruiters tracked candidates in spreadsheets.'
};
let quote='';
const turns=[];
for(let i=0;i<=3;i++){
  const result=await discover({turns,quote},resume,target);
  assert.ok(!result.error && !result.done);
  assert.ok(resume.includes(result.quote));
  if(!quote) console.log(result.quote);
  quote=result.quote;
  if(!result.question){
    assert.ok(turns.length);
    assert.doesNotMatch(result.draft,/Workday/i);
    console.log(result.draft || 'Manual review fallback');
    break;
  }
  assert.ok(i<3 && !turns.some(t=>t.kind===result.kind));
  assert.equal(result.question.split('?').length,2);
  console.log(result.question);
  turns.push({kind:result.kind,answer:examples[result.kind]});
}
