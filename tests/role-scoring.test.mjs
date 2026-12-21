import test from 'node:test';
import assert from 'node:assert/strict';
import { runMock } from '../evals/mock-session.mjs';
import { roleCases, roleTranscript } from '../evals/role-cases.mjs';

for (const fixture of roleCases) {
  test(fixture.role + ' routes to its rubric and preserves the role in history', async () => {
    const saved = [];
    const names = ['Specificity','Ownership','Results','Structure',...fixture.dimensions];
    let request;
    await runMock(roleTranscript(fixture), body => {
      if (body.tool_choice?.name !== 'record_scores') {
        return Response.json({content:[{type:'text',text:'You said "' + fixture.turns[0][1] + '"'}]});
      }
      request = body;
      const dimensions = names.map((dimension,i)=>({
        dimension, score:4, evidence_quote:fixture.turns[i][1], improvement:'Explain the timeline.'
      }));
      return Response.json({content:[{type:'tool_use',input:{dimensions}}]});
    }, {saved,role:fixture.role});
    assert.ok(request.messages[0].content.includes('Target role: ' + fixture.role));
    for (const name of fixture.dimensions) assert.ok(request.system.includes(name + ' (weight'));
    assert.equal(saved.length,1);
    assert.equal(saved[0].role,fixture.role);
    assert.equal(saved[0].family,fixture.family);
    assert.deepEqual(saved[0].dimensions.map(d=>d.dimension),names);
    assert.equal(saved[0].scored_dims,6);
    assert.equal(saved[0].overall,8);
  });
}

test('role-specific grading instructions stay within their rubric', async () => {
  const {mockScoringRules} = await import('../api/_mock.js');
  for (const {dimensions} of roleCases) {
    const rules = mockScoringRules(dimensions.map(dimension=>({dimension})));
    assert.doesNotMatch(rules,/Process & funnel|Stakeholder management/);
    assert.equal(rules.includes('Metrics fluency'),dimensions.includes('Metrics fluency'));
    assert.equal(rules.includes('Decision quality'),dimensions.includes('Decision quality'));
  }
});
