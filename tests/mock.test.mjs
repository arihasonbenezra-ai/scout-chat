import test from 'node:test';
import assert from 'node:assert/strict';
import { runMock, transcript } from '../evals/mock-session.mjs';
import { mockAnswers, mockProgress } from '../api/_mock.js';
const quote = 'I built a weekly review with hiring managers.';
function model(body) {
  if (body.tool_choice?.name === 'record_scores') {
    const dimensions = ['Specificity','Ownership','Results','Structure'].map((dimension,i)=>({
      dimension, score:4, evidence_quote:i===3?'Invented quote':quote, improvement:'Explain the result.'
    }));
    return Response.json({content:[{type:'tool_use',input:{dimensions}}]});
  }
  const text = body.system.includes('The final response is in.')
    ? 'Thanks for your time. "'+quote+'" shows initiative. Readiness: 9/10.'
    : 'How did that turn out?';
  return Response.json({content:[{type:'text',text}]});
}
test('a short sixth response closes Mock with one evidence-backed scorecard',async ()=>{
  const saved=[];
  const messages=transcript();
  assert.match(mockAnswers(messages),/Six weeks/);
  assert.doesNotMatch(mockAnswers(messages),/Start the session|How did/);
  const reply=await runMock(messages,model,{saved});
  assert.equal(saved.length,1);
  assert.equal(saved[0].mode,'mock');
  assert.equal(saved[0].conversation_id,'session');
  assert.equal(saved[0].scored_dims,3);
  assert.equal(saved[0].dimensions[3].score,null);
  assert.equal((reply.match(/\/10/g)||[]).length,1);
  assert.match(reply,/Readiness: 8\/10/);
  assert.doesNotMatch(reply,/Invented quote/);
  messages.push({role:'assistant',content:reply},{role:'user',content:'Can we discuss the feedback in more detail?'});
  assert.equal(mockProgress(messages,6).wrapped,true);
  await runMock(messages,model,{saved});
  assert.equal(saved.length,1);
});
test('no grading before the final response',async ()=>{
  const saved=[];
  const reply=await runMock(transcript().slice(0,-2),model,{saved});
  assert.equal(reply,'How did that turn out?');
  assert.equal(saved.length,0);
});
test('interviewer-only words and skips earn no score',async ()=>{
  const messages=transcript();
  for(const m of messages) if(m.role==='user') m.content='skip';
  const saved=[];
  const reply=await runMock(messages,()=>Response.json({content:[{type:'text',text:'Thank you.'}]}),{saved});
  assert.match(reply,/no answers to rate/i);
  assert.equal(saved.length,0);
});
for(const [label,options] of [['storage outage',{fail:true}],['unowned conversation',{owned:false}]]) {
  test(label+' keeps the score visible and reports the save failure',async ()=>{
    const saved=[];
    const reply=await runMock(transcript(),model,{saved,...options});
    assert.match(reply,/could not be linked/);
    assert.match(reply,/Readiness: 8\/10/);
    assert.equal(saved.length,0);
  });
}
test('previous Mock sets guide a new question without exposing answer text',async ()=>{
  const saved=['one','two'].map(conversation_id=>({conversation_id,mode:'mock',role:'Senior Recruiter',family:'People & Talent',
    dimensions:[{dimension:'Ownership',verified:true,score:2,evidence_quote:'Private answer'}]}));
  let prompt='';
  await runMock(transcript().slice(0,1),body=>{prompt=body.system;return model(body);},{saved});
  assert.match(prompt,/test Ownership/);
  assert.doesNotMatch(prompt,/Private answer/);
});
test('the scorer sees interviewer context but only a single candidate answer can earn credit',async ()=>{
  const saved=[];
  let scoringInput;
  await runMock(transcript(),body=>{
    if (body.tool_choice?.name !== 'record_scores') return model(body);
    scoringInput=body.messages[0].content;
    const dimensions=[
      {dimension:'Specificity',score:5,evidence_quote:'Tell me about pushback.'},
      {dimension:'Structure',score:4,evidence_quote:'signed offer. Six weeks.'},
      {dimension:'Ownership',score:4,evidence_quote:quote}
    ];
    return Response.json({content:[{type:'tool_use',input:{dimensions}}]});
  },{saved});
  assert.match(scoringInput,/Tell me about pushback/);
  assert.doesNotMatch(scoringInput,/Start the session/);
  const scores=Object.fromEntries(saved[0].dimensions.map(d=>[d.dimension,d.score]));
  assert.equal(scores.Specificity,null);
  assert.equal(scores.Structure,null);
  assert.equal(scores.Ownership,4);
  assert.equal(saved[0].overall,null);
});
