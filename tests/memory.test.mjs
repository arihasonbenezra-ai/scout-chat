import test from 'node:test';
import assert from 'node:assert/strict';
import { selectMemory } from '../api/_memory.js';

const claims = Array.from({length: 40}, (_,i) => ({label:'Operations '+i,status:'fact'}));
const stories = Array.from({length: 20}, (_,i) => ({title:'Launch '+i,status:'ready'}));
test('older evidence surfaces for the role without expanding prompt counts', () => {
  const claim = {label:'Recruiting director', status:'fact'};
  const story = {title:'Scaling', action:'Built recruiting systems'};
  const result = selectMemory({claims:[...claims,claim],stories:[...stories,story],role:'Recruiting director'});
  assert.equal(result.claims[0],claim);
  assert.equal(result.stories[0],story);
  assert.equal(result.claims.length,30);
  assert.equal(result.stories.length,12);
});
test('no relevant matches preserves newest-first order', () => {
  assert.deepEqual(selectMemory({claims,stories,topic:'Tell me about your experience'}),{claims:claims.slice(0,30),stories:stories.slice(0,12)});
});
test('posting requirement outweighs a generic title match', () => {
  const budget = {label:'Finance',evidence:[{quote:'Owned annual budget', verified:true}]};
  const result = selectMemory({claims:[...claims,budget],role:'Operations',focus:{items:[{requirement:'Budget ownership'}]}});
  assert.equal(result.claims[0],budget);
});
test('verified facts win ties and unsupported quotes cannot boost relevance', () => {
  const fact = {label:'Payroll',status:'fact',evidence:[{verified:true}]};
  const inference = {label:'Payroll',status:'inference'};
  const bad = {label:'Accounting',evidence:[{quote:'Payroll tax reporting',verified:false}]};
  assert.deepEqual(selectMemory({claims:[bad,inference,fact],topic:'Payroll tax reporting'}).claims,[fact,inference,bad]);
});
test('unknown claims and archived stories stay out', () => {
  assert.deepEqual(selectMemory({claims:[{status:'unknown'}],stories:[{status:'archived'}]}),{claims:[],stories:[]});
});
test('technical skills remain distinct', () => {
  const cpp = {label:'C++'};
  assert.equal(selectMemory({claims:[{label:'C#'},cpp],topic:'C++'}).claims[0],cpp);
});
test('chat handler loads with the memory selector', async () => {
  const chat = await import('../api/chat.js');
  assert.equal(typeof chat.default,'function');
});
