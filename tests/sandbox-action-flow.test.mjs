import assert from 'node:assert/strict';
import test from 'node:test';

import { createSandboxState } from '../sandbox/sandbox-core.js';
import { buildActionBeat, runSandboxAction } from '../sandbox/sandbox-beat.js';

test('runs a training action and returns a playable medium-shot Beat', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const result = runSandboxAction(
    { kind: 'training', locationId: 'dance_room' },
    { state },
  );

  assert.equal(result.ok, true);
  assert.equal(result.state.time.clockMinutes, 9 * 60);
  assert.equal(result.state.dailyTimeline.length, 1);
  assert.equal(result.settlement.duration, 60);
  assert.equal(result.interruption, false);
  assert.match(result.beatScript, /<beat\b/);
  assert.match(result.beatScript, /background="3d-adv-classroom-00-00-noon"/);
  assert.match(result.beatScript, /shot="medium"/);
});

test('rejects the fourth growth action without changing the state', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  for (let index = 0; index < 3; index += 1) {
    state = runSandboxAction({ kind: 'lesson' }, { state }).state;
  }
  const before = JSON.stringify(state);
  const result = runSandboxAction({ kind: 'training' }, { state });

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'daily_growth_limit');
  assert.equal(JSON.stringify(result.state), before);
});

test('runs a commission for two hours and returns the base coin settlement', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const result = runSandboxAction(
    { kind: 'commission', commissionId: 'sample-commission' },
    { state },
  );

  assert.equal(result.ok, true);
  assert.equal(result.state.time.clockMinutes, 10 * 60);
  assert.equal(result.state.wallet.coins, 100);
  assert.equal(result.settlement.rewards.coins, 100);
});

test('builds a deterministic Beat without AI or plain-text output', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const script = buildActionBeat({ kind: 'rest', label: '休息' }, state);

  assert.match(script, /^<beat\b[\s\S]*<\/beat>$/);
  assert.doesNotMatch(script, /<vn|<choice|camera-motion/i);
});
