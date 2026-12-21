// Paid live integration check. Only synthetic prompts are sent to Claude.
import { transcript, runMock } from './mock-session.mjs';
import assert from 'node:assert/strict';
const saved = [];
const messages = transcript();
const live = (_,send) => send();
const question = await runMock(messages.slice(0,-2),live);
assert.doesNotMatch(question,/scorecard|readiness|debrief|\/10/i);
console.log(question);
const reply = await runMock(messages,live,{saved});
assert.equal(saved.length,1);
assert.equal(saved[0].mode,'mock');
assert.equal((reply.match(/\*\*Readiness:/g)||[]).length,1);
assert.ok(saved[0].scored_dims >= 3);
console.log(reply.slice(0,350),saved[0].scored_dims,'verified dimensions',saved[0].overall,'overall');
