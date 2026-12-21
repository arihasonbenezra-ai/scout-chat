import test from 'node:test';
import assert from 'node:assert/strict';
import { alignGrades, gradeRequirements, fitScore } from '../api/_requirements.js';

const reqs = [
  { requirement: 'Manage a team', importance: 'required' },
  { requirement: 'Own a budget', importance: 'preferred' }
];
const a = { qualification: "general", support: "direct", requirement_id: 1, status: 'matched', note: 'Managed a team', evidence_quote: 'Led five engineers' };
const b = { qualification: "trainable", support: "transferable", requirement_id: 2, status: 'partial', note: 'Supported planning' };

test('reordered grades keep original text, quotes and weights', () => {
  const grades = alignGrades(reqs, [b, { ...a, requirement: 'Different label' }]);
  assert.equal(grades[0].requirement, reqs[0].requirement);
  assert.equal(grades[0].evidence_quote, a.evidence_quote);
  assert.equal(fitScore(reqs, grades), 83);
  assert.equal(fitScore(reqs, grades.slice(1)), null);
});
test('identical labels do not overwrite separate grades', () => {
  const same = reqs.map(r => ({ ...r, requirement: 'Leadership' }));
  assert.equal(fitScore(same, alignGrades(same, [a, b])), 83);
});
test('explicit missing evidence can legitimately score zero', () => {
  assert.equal(fitScore(reqs, alignGrades(reqs, [a,b].map(g => ({ ...g, status: 'missing' })))), 0);
});
for (const [name, grades] of Object.entries({
  omitted: [a], duplicate: [b,b], extra: [a,b,a], malformed: [null,b],
  unknown: [a,{...b,requirement_id:3}], invalid: [a,{...b,status:'maybe'}]
})) test('rejects ' + name + ' assessment', () => assert.equal(alignGrades(reqs, grades), null));
test('one retry can recover missing grades', async () => {
  const grades = await gradeRequirements(reqs, async correction => ({ gaps: correction ? [a,b] : [a] }));
  assert.equal(fitScore(reqs, grades), 83);
});
test('persistent omissions produce no assessment after one retry', async () => {
  let attempts = 0;
  assert.equal(await gradeRequirements(reqs, async () => { attempts++; return { gaps:[a] }; }), null);
  assert.equal(attempts, 2);
});
