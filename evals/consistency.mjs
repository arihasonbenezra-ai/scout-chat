// Four paid scoring requests per fixture. Pass --strong for a more detailed interview. No live database, debrief or candidate data.
import assert from 'node:assert/strict';
import {runMock, transcript} from './mock-session.mjs';

import { roleCases, roleTranscript } from './role-cases.mjs';

// --roles runs the three additional interviews, four paid calls each.
async function evaluate(fixture) {
  const messages = fixture ? roleTranscript(fixture) : transcript();
  if (!fixture && process.argv.includes('--strong')) {
    const answers = [
      'At Redwood in Q2 I owned recruiting for two engineering teams. I reviewed stage data and chose to tackle the interview scheduling backlog because it accounted for half our delays.',
      'My new weekly scheduling review cut time to hire from 60 days to 40 days in six weeks. Offer acceptance stayed at 90 percent.',
      'I assigned a backup interviewer for each panel and reserved two weekly slots after the data showed rescheduling was adding ten days per candidate.',
      'A hiring manager resisted reserving slots. I proposed a pilot that released unused time after 24 hours. After the pilot halved cancellations, she adopted it across both teams.',
      'I compared median days from approved opening to signed offer across the same two teams before and after the pilot. It fell from 60 days to 40 days.',
      'Six weeks. I checked the next quarter and the median was still 40 days.'
    ];
    answers.forEach((answer,i)=>{messages[2*i+2].content=answer;});
  }
  const results = [];
  for (let i=0;i<4;i++) {
    const saved = [];
    await runMock(messages, (body, send) => {
      if (body.tool_choice?.name === 'record_scores') return send();
      return Response.json({content:[{type:'text', text:'You said "' + messages[2].content.split('.')[0] + '."'}]});
    }, {saved,role:fixture?.role});
    assert.equal(saved.length,1);
    const card = saved[0];
    const scores = Object.fromEntries(card.dimensions.map(d=>[d.dimension,d.score]));
    if (fixture) {
      assert.equal(card.family,fixture.family);
      assert.deepEqual(Object.keys(scores).sort(),['Specificity','Ownership','Results','Structure',...fixture.dimensions].sort());
    }
    results.push({...scores,overall:card.overall});
  }
  console.table(results);
  assert.ok(results.every(row=>Object.values(row).every(Number.isFinite)), 'Check coverage before comparing scores');
  const range = values=>Math.max(...values)-Math.min(...values);
  const spread = range(results.map(r=>r.overall));
  const maxDimensionSpread = Math.max(...Object.keys(results[0]).filter(k=>k!=='overall').map(k=>range(results.map(r=>r[k]))));
  console.log({overallSpread:+spread.toFixed(1),maxDimensionSpread});

  // Flag large changes for review without prescribing a specific candidate score.
  assert.ok(spread <= 0.5 && maxDimensionSpread <= 1, 'Repeated scores drifted beyond the evaluation tolerance');
}

if (process.argv.includes('--roles')) {
  for (const fixture of roleCases) {
    console.log(fixture.role);
    try { await evaluate(fixture); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  }
} else await evaluate();
