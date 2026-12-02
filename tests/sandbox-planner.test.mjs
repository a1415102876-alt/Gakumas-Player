import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { createSandboxState } from '../sandbox/sandbox-core.js';
import { commitLongPlan, parseLongPlan, validateLongPlan } from '../sandbox/sandbox-planner.js';

test('parses bounded Chinese plan text into lesson, commission, and rest segments', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const result = parseLongPlan('上午上两节课，下午接委托，晚上休息', state);

  assert.equal(result.ok, true);
  assert.deepEqual(result.segments.map((segment) => segment.kind), ['lesson', 'lesson', 'commission', 'rest']);
});

test('rejects a plan with more than three combined lesson/training actions', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const plan = { segments: [{ kind: 'lesson', count: 2 }, { kind: 'training', count: 2 }] };
  const result = validateLongPlan(plan, state);

  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.reason === 'daily_growth_limit'));
});

test('rejects plans that exceed 24:00 or contain unknown actions', () => {
  const lateState = createSandboxState({ idolId: '藤田琴音' });
  lateState.time.clockMinutes = 23 * 60;
  const late = validateLongPlan({ segments: [{ kind: 'commission' }] }, lateState);
  assert.equal(late.ok, false);
  assert.ok(late.errors.some((error) => error.reason === 'day_end_exceeded'));

  const unknown = validateLongPlan({ segments: [{ kind: 'teleport' }] }, createSandboxState());
  assert.equal(unknown.ok, false);
  assert.ok(unknown.errors.some((error) => error.reason === 'unknown_action'));
});

test('rejects an explicitly incompatible map location', () => {
  const result = validateLongPlan({ segments: [{ kind: 'commission', locationId: 'dance_room' }] }, createSandboxState());
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.reason === 'invalid_location'));
});

test('returns a preview and commits valid plans through the same action ledger', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const plan = { segments: [{ kind: 'lesson' }, { kind: 'commission' }, { kind: 'rest' }] };
  const preview = validateLongPlan(plan, state);

  assert.equal(preview.ok, true);
  assert.equal(preview.preview.duration, 240);
  assert.equal(preview.preview.endMinutes, 12 * 60);
  assert.equal(preview.preview.rewards.coins, 100);

  const committed = commitLongPlan(plan, state);
  assert.equal(committed.ok, true);
  assert.equal(committed.state.dailyTimeline.length, 3);
  assert.equal(committed.state.time.clockMinutes, 12 * 60);
  assert.equal(committed.state.wallet.coins, 100);
});

test('opens the day skip plan from the clock', () => {
  const html = readFileSync(new URL('../sandbox-home.html', import.meta.url), 'utf8');
  const home = readFileSync(new URL('../sandbox/sandbox-home.js', import.meta.url), 'utf8');
  assert.match(html, /id="sandboxTimeBtn"[^>]*data-panel="plan"/);
  assert.match(html, /快速度过今天/);
  assert.match(home, /plan: \['TIME SKIP', '快速度过今天'/);
  assert.match(home, /sandboxLongPlan'\)\.hidden = panelKind !== 'plan'/);
});
