import test from 'node:test';
import assert from 'node:assert/strict';
import {outcomeCoach,calibration,perspectives,today,funnel} from '../js/career-strategy.js';

const profile={target_role_title:'Account Executive'};
function record(id,kinds,extras={}){
  return {id,role_title:profile.target_role_title,stage:'rejected',fit_score:85,
    career_outcomes:kinds.map(kind=>({kind,source:'ezzy_flow'})),...extras};
}
const batch=(events,n=3)=>Array.from({length:n},(_,i)=>record(i+1,events));

test('later rejection preserves earlier milestones and duplicate rounds count once',()=>{
 const rows=batch(['applied','recruiter_screen','interview','interview','rejected']);
 const history=outcomeCoach([...rows,rows[0]],profile);
 assert.deepEqual(history.counts,{total:3,screen:3,interview:3,offer:0});
 assert.equal(history.action,'mock');
 assert.equal(today(profile,rows,[],[]).action,'mock');
 assert.match(funnel(rows),/3 reached interviews/);
 assert.equal(today(profile,[...rows,{stage:'offer',role_title:'AE'}],[],[]).role.stage,'offer');
});
test('advice changes with the last logged round and goes away when a record is corrected',()=>{
 for(const [events,action] of [[['applied','rejected'],'resume'],[['recruiter_screen','rejected'],'practice'],[['final_round','rejected'],'mock']]){
   const rows=batch(events);
   assert.equal(outcomeCoach(rows,profile).action,action);
   rows[1].career_outcomes.pop();
   assert.equal(outcomeCoach(rows,profile).action,'history');
 }
});
test('pending, unrelated, withdrawn, unconfirmed and inferred activity never imply a failed round',()=>{
 const rows=batch(['applied','rejected'],2);
 rows.push(record(3,['applied','rejected'],{role_title:'Account Manager'}),record(4,['applied','withdrew']),
   record(5,['applied'],{stage:'applied'}),record(6,['rejected']),
   record(7,[],{career_outcomes:[{kind:'interview',source:'inferred'}]}));
 const coach=outcomeCoach(rows,profile);
 assert.equal(coach.action,'history');
 assert.equal(coach.counts.total,4);
 assert.equal(outcomeCoach(rows,{}),null);
});
test('offers inform coaching and score bands use logged milestones',()=>{
 const rows=batch(['interview','rejected'],9);
 assert.deepEqual(calibration(rows),[]);
 rows.push(record(10,['offer','accepted'],{stage:'accepted'}));
 assert.match(calibration(rows)[0],/10 of 10/);
 assert.equal(outcomeCoach(rows.slice(-1),profile).action,'story');
});
const reqs=[{requirement:'Own renewals',importance:'required'},{requirement:'Valid license',importance:'required'}];
const assessment={fit_score:50,posting:{requirements:reqs},fit_reasons:[
 {requirement:'Own renewals',status:'partial',support:'scope_gap',evidence_source:'confirmed',evidence_quote:'I supported the renewal team.'},
 {requirement:'Valid license',qualification:'eligibility',status:'missing',support:'undocumented'}]};
test('recruiter prioritizes eligibility and manager asks for ownership',()=>{
 const [screen,manager]=perspectives(assessment);
 assert.equal(screen.name,'Valid license');
 assert.equal(screen.quote,'');
 assert.equal(manager.name,'Own renewals');
 assert.equal(manager.source,'confirmed');
 assert.match(manager.text,/decision/);
});
test('unsupported or mismatched passages cannot be credited',()=>{
 for(const change of [{unverified:true},{requirement:'Other'},{evidence_source:null},{status:'missing'}]){
   const [screen,manager]=perspectives({...assessment,fit_reasons:[{...assessment.fit_reasons[0],...change}]});
   assert.ok(!screen.quote && !manager.quote);
 }
 assert.deepEqual(perspectives({...assessment,fit_score:null}),[]);
});
test('confirmed evidence is distinct from resume evidence',()=>{
 const job={...assessment,posting:{requirements:reqs.slice(0,1)},fit_reasons:[{...assessment.fit_reasons[0],status:'matched',support:'direct'}]};
 assert.match(perspectives(job)[0].headline,/visible/);
 job.fit_reasons[0].evidence_source='resume';
 assert.match(perspectives(job)[0].headline,/documented/);
 assert.match(perspectives(job)[1].text,/trade-off/);
});
