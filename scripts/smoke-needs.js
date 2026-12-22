'use strict';

const assert = require('node:assert');
const needs = require('../src/main/needs');
const presence = require('../src/main/presence');
const relationship = require('../src/main/relationship');
const intentions = require('../src/main/intentions');
const outreach = require('../src/main/outreach');

const now = Date.now();
const agent = {
  curiosities: [{ id: 'cur_1', status: 'open', text: '为什么深海鱼会发光？' }],
  discoveries: [{ id: 'disc_1', text: '荧光乌贼用发光器隐身。', ts: now }],
  counters: {},
  outreach: []
};

needs.ensure(agent, now);
relationship.ensure(agent, now);
outreach.ensure(agent);

const needView = needs.view(agent, {
  now,
  world: { energy: 72, mood: 62, talkativity: 0.8 },
  context: { category: 'other' },
  idleSec: 300,
  userAtComputer: true,
  openCuriosities: agent.curiosities,
  commitments: [],
  todos: []
}, now);

assert.equal(needView.rows.length, 6, 'six needs');
assert.ok(needView.rows.every((row) => row.tension >= 0 && row.tension <= 1), 'need bounds');
assert.ok(needView.narratives.length > 0, 'need narratives');

const presentIdle = presence.derive({
  now,
  context: { category: 'other', fullscreen: false, interruptibility: 0.7 },
  world: { activity: 'reading' },
  activity: { id: 'reading' },
  idleSec: 300,
  userAtComputer: true,
  busy: false,
  sinceHumanInteractionSec: 900
}, { state: 'away' });
assert.equal(presentIdle.state, 'returning', 'away -> returning');
assert.equal(presentIdle.canText, false, 'returning waits before speaking');

const candidates = intentions.generate({
  percept: {
    now,
    world: { energy: 72, mood: 62, talkativity: 0.8 },
    context: { category: 'other' },
    idleSec: 300,
    commitments: [],
    todos: []
  },
  needView,
  relationship: agent.relationship,
  presence: { ...presentIdle, state: 'present_idle', canText: true, opportunity: 1 },
  agent,
  now
});
assert.ok(candidates.some((item) => item.type === 'share'), 'share candidate');
assert.ok(candidates.some((item) => item.type === 'explore'), 'explore candidate');

const chosen = intentions.choose({
  candidates,
  presence: { ...presentIdle, state: 'present_idle', canText: true, opportunity: 1 },
  relationship: agent.relationship,
  agent,
  quiet: false,
  pending: false,
  interruptibility: 0.7,
  now
});
assert.ok(chosen, 'chooses an intent');
assert.equal(chosen.kind, 'social', 'chooses social intent when present');

const record = outreach.record(agent, {
  intent: chosen,
  message: '我刚看到一个东西，想给你看。',
  presence: 'present_idle',
  contextCategory: 'other',
  now
});
assert.ok(record && record.status === 'sent', 'records outreach');

const outcome = outreach.observeUserMessage(agent, { text: '我在忙，晚点' }, now + 1000);
assert.equal(outcome.outcome, 'busy', 'classifies busy reply');
relationship.applyOutcome(agent, outcome.outcome, { now: now + 1000, minutes: outcome.minutes });
assert.ok(relationship.isQuiet(agent, now + 1000), 'busy sets quiet');

// Two ignored proactive messages trigger a backoff.
const backoffAgent = { counters: {}, outreach: [] };
needs.ensure(backoffAgent, now);
relationship.ensure(backoffAgent, now);
outreach.ensure(backoffAgent);
for (let i = 0; i < 2; i += 1) {
  outreach.record(backoffAgent, {
    intent: { type: 'share', need: 'expression' },
    message: 'x',
    now: now + i
  });
  const expired = outreach.expire(backoffAgent, now + i + outreach.RESPONSE_WINDOW_MS + 1);
  expired.forEach((item) => relationship.applyOutcome(backoffAgent, item.outcome, {
    now: now + i + outreach.RESPONSE_WINDOW_MS + 1
  }));
}
assert.ok(relationship.view(backoffAgent, now + 2 * outreach.RESPONSE_WINDOW_MS + 2).backoffUntil > now, 'ignored -> backoff');
assert.ok(relationship.isQuiet(backoffAgent, now + 2 * outreach.RESPONSE_WINDOW_MS + 2), 'backoff is quiet');

console.log('[smoke:needs] OK');
console.log(`  needs: ${needView.rows.map((row) => `${row.label}=${row.tension.toFixed(2)}`).join(' · ')}`);
console.log(`  chosen: ${chosen.type} / ${chosen.need}`);
console.log('  backoff: 2 ignored messages -> quiet');
