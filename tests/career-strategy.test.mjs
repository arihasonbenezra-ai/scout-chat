import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {competencies,priorities,trajectory,today} from '../js/career-strategy.js';
const js=readFileSync(new URL('../js/features.js',import.meta.url),'utf8');
const verdict=vm.runInNewContext(js.slice(js.indexOf('var VERDICT ='),js.indexOf('function oppVsTarget('))+'\noppVerdict');
const profile={current_role_title:'Analyst',target_role_title:'Senior Analyst',seniority_level:'mid',target_level:'senior',target_work_type:'remote',target_comp_min:95000};
const req={requirement:'Own the forecast',importance:'required'};
const role={company:'Example',role_title:profile.target_role_title,stage:'considering',fit_score:85,posting:{requirements:[req]},
 fit_reasons:[{...req,status:'matched',support:'direct',evidence_quote:'I owned the forecast.'}]};
const rank=rows=>priorities(rows,profile,verdict);
const changed=props=>({...role,fit_score:99,posting:{...role.posting,...props}});
const stretch={...role,company:'Stretch',fit_reasons:[{...req,status:'partial',support:'scope_gap',note:'Support is documented. Ownership remains unclear.'}]};

test('verified fit outranks preferences in conflict and incomplete assessments',()=>{
 const rows=rank([changed({work_type:'onsite'}),changed({comp_max:80000}),changed({wants:{stance:{key:'pass'}}}),
   changed({wants:{stance:{key:'test',why:'Check travel'}}}),changed({requirements:[]}),stretch,role]);
 assert.equal(rows[0].o,role);
 assert.equal(rows.at(-1).tier,5);
 assert.equal(rows.filter(r=>r.tier===0).length,1);
});
test('no application prompts for rejected, applied or delisted roles',()=>{
 const feed={...role,source:'job_feed',external_id:'source:x:y'};
 assert.equal(rank([feed])[0].action,'Check listing');
 for(const active of [true,false]){
   const rows=priorities([feed,...['applied','withdrawn','offer','rejected','hired','accepted','screening','interviewing'].map(stage=>({...role,stage}))],
     profile,verdict,new Map([[feed.external_id,active]]));
   assert.equal(rows.length,Number(active));
 }
});
test('missing evidence, unsupported upgrades and unscored records never lead to apply',()=>{
 const rows=rank([{...role,fit_score:null},...['transferable','scope_gap','undocumented'].map(support=>({...role,fit_reasons:[{...req,status:'matched',support}]})),
   {...role,fit_reasons:[{...role.fit_reasons[0],unverified:true}]}]);
 assert.ok(rows.every(r=>r.tier>=2));
});
test('trajectory distinguishes scope, alternative, and track changes',()=>{
 const path=trajectory(profile,rank([stretch,role,{...role,role_title:'Data Scientist'}]));
 assert.match(path.text,/Step up from mid to senior/);
 assert.match(path.text,/Own the forecast/);
 assert.match(path.text,/Data Scientist/);
 assert.equal(path.role,stretch);
 assert.match(trajectory({...profile,target_level:'manager'},[]).text,/change of track/);
 assert.doesNotMatch(trajectory({},[]).text,/Step up/);
});
const set=(id,score,extra={})=>({conversation_id:id,role:'Senior Analyst',mode:'mock',family:'Ops',
 dimensions:[{dimension:'Ownership',score,verified:true,improvement:'Name your decision.'}],...extra});
test('skills ignore retries, unverified ratings and unrelated role or rubric',()=>{
 const rows=[set('a',2),set('a',5),set('b',3),set('c',5,{role:'Analyst'}),set('d',5,{family:'Sales'}),set('e',5,{mode:'practice'}),
   set('f',5,{dimensions:[{dimension:'Ownership',verified:false,score:5}]}),set('g',0)];
 const skills=competencies(rows,' senior   analyst ');
 assert.equal(skills.length,2);
 assert.equal(skills[0].state,'Repeated gap');
 assert.deepEqual(skills[0].history.map(h=>h.score),[2,3]);
 assert.equal(skills[1].state,'First rating');
 const plan=today(profile,[],[],skills);
 assert.equal(plan.skill.history[0].session,'a');
 assert.match(plan.text,/Name your decision/);
});
test('recovery changes the advice even after two weaker sets',()=>{
 const recovered=competencies([set('c',4),set('b',2),set('a',3)],profile.target_role_title);
 assert.equal(recovered[0].state,'Improving');
 assert.equal(today(profile,[],[],recovered).skill,undefined);
 assert.equal(competencies([set('a',5),set('b',4)],profile.target_role_title)[0].state,'Consistent strength');
});
test('interviews and offers take precedence over pending applications',()=>{
 const interview={...stretch,stage:'interviewing'}, offer={...role,stage:'offer'};
 assert.equal(today(profile,[interview,offer],rank([role]),[]).role,offer);
 assert.match(today(profile,[interview],rank([role]),[]).text,/Own the forecast/);
 assert.equal(today(profile,[],rank([role]),[]).role,role);
 assert.equal(today({},[],[],[]).action,'target');
});
test('whole target phrase outranks unrelated higher scores only at the same priority',()=>{
 const onTarget={...role,role_title:'Senior Analyst, Growth'};
 const other={...role,role_title:'Senior Business Analyst',fit_score:99};
 const differentLevel={...changed({level:'director'}),fit_score:98};
 const rows=rank([other,differentLevel,onTarget,stretch]);
 assert.deepEqual(rows.map(r=>r.o),[onTarget,other,differentLevel,stretch]);
 assert.equal(rows[1].target,false);
 assert.equal(rows[2].target,false);
});
test('preferred transferable skills alone do not make the same job both ready and a stretch',()=>{
 const extra={requirement:'SQL',importance:'preferred'};
 const optional={...changed({requirements:[req,extra]}),fit_reasons:[role.fit_reasons[0],{...extra,status:'partial',support:'transferable'}]};
 const path=trajectory(profile,rank([optional]));
 assert.match(path.text,/Strong match/);
 assert.doesNotMatch(path.text,/Stretch/);
});
