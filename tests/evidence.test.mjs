import test from 'node:test';
import assert from 'node:assert/strict';
import { evidenceGuard } from '../api/_evidence.js';
const quote = 'Partnered with engineering leadership for five years';
const grade = { requirement:'Manage engineering teams', status:'matched', evidence_quote:quote };
for (const [label, source, expected] of [
  ['collaboration',quote,'partial'],
  ['direct management','Managed seven engineers','matched'],
  ['technical punctuation','Built C# services','partial'],
  ['invented passage','Unrelated text','partial']
]) test(label, () => {
  const evidence_quote = label === 'technical punctuation' ? 'Built C++ services' : label === 'invented passage' ? quote : source;
  assert.equal(evidenceGuard(source)({...grade,evidence_quote}).status,expected);
});
test('claim labels and inferred quotes cannot verify a match', () => {
  const claims = [{label:quote,status:'inference',evidence:[{quote}]}];
  const g = {...grade,requirement:'Partner with leadership'};
  assert.equal(evidenceGuard('',claims)(g).evidence_quote,'');
  claims[0].status='fact';
  assert.equal(evidenceGuard('',claims)(g).evidence_quote,quote);
});
test('missing strips stray quotes', () => {
  assert.equal(evidenceGuard(quote)({...grade,status:'missing'}).evidence_quote,'');
});
test('transferable evidence alone earns at most partial credit', () => {
  const g = {...grade,requirement:'Coordinate vendors',support:'transferable'};
  assert.equal(evidenceGuard(quote)(g).status,'partial');
});
