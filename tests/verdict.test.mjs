import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const js = readFileSync(new URL('../js/features.js',import.meta.url),'utf8');
const verdict = vm.runInNewContext(js.slice(js.indexOf('var VERDICT ='), js.indexOf('function oppVsTarget('))+'\noppVerdict');
for (const [label, grade, expected] of [
  ['mandatory license', {qualification:'eligibility',status:'partial'},'review'],
  ['undocumented experience', {status:'missing'},'review'],
  ['scale difference', {support:'scope_gap',status:'partial'},'review'],
  ['onboarding tool', {qualification:'trainable',status:'missing'},'apply'],
  ['direct evidence', {status:'matched'},'apply']
]) test(label, () => {
  const requirement = 'Example';
  assert.equal(verdict({fit_score:85,posting:{requirements:[{requirement,importance:'required'}]},fit_reasons:[{requirement,...grade}]}).key,expected);
});
test('required transferable experience needs review',()=>assert.equal(verdict({fit_score:90,posting:{requirements:[{requirement:'Onboarding',importance:'required'}]},fit_reasons:[{requirement:'Onboarding',support:'transferable',status:'partial'}]}).key,'review'));
