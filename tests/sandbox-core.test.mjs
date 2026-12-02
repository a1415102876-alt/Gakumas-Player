import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyAction,
  applyStoryMinutes,
  advanceSandboxMinutes,
  buildSandboxSnapshot,
  createSandboxState,
  getDailyGrowthCount,
  getActionDefinition,
  normalizeSandboxState,
  parseSandboxAdvance,
  parseSandboxClockSet,
  parseTimeMark,
  setSandboxClock,
  validateAction,
} from '../sandbox/sandbox-core.js';

test('creates a day on a 15-minute grid from 08:00 to 24:00', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });

  assert.equal(state.day, 1);
  assert.equal(state.time.startMinutes, 8 * 60);
  assert.equal(state.time.endMinutes, 24 * 60);
  assert.equal(state.time.clockMinutes, 8 * 60);
  assert.equal(state.time.gridMinutes, 15);
  assert.deepEqual(state.dailyTimeline, []);
});

test('lesson and training both consume 60 minutes from one shared growth pool', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });

  const lesson = applyAction(state, { kind: 'lesson', locationId: 'classroom' });
  assert.equal(lesson.ok, true);
  assert.equal(lesson.state.time.clockMinutes, 9 * 60);
  assert.equal(getDailyGrowthCount(lesson.state), 1);

  const training = applyAction(lesson.state, { kind: 'training', locationId: 'dance_room' });
  assert.equal(training.ok, true);
  assert.equal(training.state.time.clockMinutes, 10 * 60);
  assert.equal(getDailyGrowthCount(training.state), 2);
  assert.equal(training.state.dailyTimeline.length, 2);
});

test('rejects the fourth lesson or training and accepts a two-hour commission', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  for (let index = 0; index < 3; index += 1) {
    const result = applyAction(state, { kind: index % 2 ? 'training' : 'lesson' });
    assert.equal(result.ok, true);
    state = result.state;
  }

  const blocked = applyAction(state, { kind: 'training' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'daily_growth_limit');

  const commission = applyAction(state, { kind: 'commission', commissionId: 'test-commission' });
  assert.equal(commission.ok, true);
  assert.equal(commission.state.time.clockMinutes, 13 * 60);
  assert.equal(commission.state.dailyTimeline.at(-1).duration, 120);
  assert.equal(commission.state.wallet.coins, 100);
});

test('rejects unknown actions, negative duration overrides, and actions past 24:00', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });

  assert.equal(getActionDefinition('not-an-action'), null);
  assert.equal(validateAction(state, { kind: 'not-an-action' }).reason, 'unknown_action');
  assert.equal(validateAction(state, { kind: 'chat', duration: -15 }).reason, 'invalid_duration');

  const lateState = normalizeSandboxState({
    ...state,
    time: { ...state.time, clockMinutes: 23 * 60 },
  });
  const tooLate = validateAction(lateState, { kind: 'commission' });
  assert.equal(tooLate.reason, 'day_end_exceeded');
});

test('builds a compact snapshot without exposing the full timeline', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  state = applyAction(state, { kind: 'lesson', locationId: 'classroom' }).state;
  const snapshot = buildSandboxSnapshot(state);

  assert.equal(snapshot.idolId, '藤田琴音');
  assert.equal(snapshot.clockMinutes, 9 * 60);
  assert.equal(snapshot.dailyGrowthCount, 1);
  assert.equal('dailyTimeline' in snapshot, false);
});

test('story time marks snap onto the grid and stop at the end of the day', () => {
  assert.equal(parseTimeMark('台词\n【初星时间标记】30'), 30);
  assert.equal(parseTimeMark('<time_mark minutes="10" />'), 15);
  assert.equal(parseTimeMark('【初星时间标记】0'), 0);
  assert.equal(parseTimeMark('【初星时间标记】400'), 180);
  assert.equal(parseTimeMark('没有标记'), null);
  const state = createSandboxState({ idolId: '藤田琴音' });
  const moved = applyStoryMinutes(state, 30);
  assert.equal(moved.applied, 30);
  assert.equal(moved.state.time.clockMinutes, 8 * 60 + 30);
  assert.equal(moved.state.dailyTimeline[0].kind, 'story');
  assert.equal(moved.state.dailyTimeline[0].label, '剧情');
  const late = applyStoryMinutes({
    ...state,
    time: { ...state.time, clockMinutes: 23 * 60 + 30 },
  }, 60);
  assert.equal(late.applied, 30);
  assert.equal(late.rolled, true);
  assert.equal(late.overflow, 30);
  assert.equal(late.state.time.clockMinutes, 24 * 60);
  assert.equal(late.state.day, 1);
  assert.equal(applyStoryMinutes(late.state, 30).applied, 0);
  assert.equal(applyStoryMinutes(state, 0).applied, 0);
  assert.equal(applyStoryMinutes(state, null).state.time.clockMinutes, 8 * 60);
});

test('keeps every chat turn from the current day', () => {
  const today = Array.from({ length: 90 }, (_, index) => ({
    day: 3,
    idolId: '藤田琴音',
    role: index % 2 ? 'assistant' : 'user',
    text: `今天${index}`,
    content: `今天${index}`,
    label: '你',
  }));
  const yesterday = [{ day: 2, idolId: '藤田琴音', role: 'user', text: '昨天', content: '昨天', label: '你' }];
  const state = normalizeSandboxState({ idolId: '藤田琴音', day: 3, chatHistory: [...yesterday, ...today] });
  assert.equal(state.chatHistory.filter((turn) => turn.day === 3).length, 90);
  assert.equal(state.chatHistory.some((turn) => turn.text === '昨天'), true);
});

test('advances a chosen span at the producer home without changing stats or the day', () => {
  const state = createSandboxState({ idolId: '藤田琴音', currentLocationId: 'outing_producer_home' });
  const byMinutes = parseSandboxAdvance('90', state.time.clockMinutes, state.time.endMinutes);
  assert.equal(byMinutes.minutes, 90);
  const moved = advanceSandboxMinutes(state, byMinutes.minutes);
  assert.equal(moved.applied, 90);
  assert.equal(moved.state.time.clockMinutes, 9 * 60 + 30);
  assert.equal(moved.state.day, 1);
  assert.equal(moved.state.stats.stamina, state.stats.stamina);
  assert.equal(moved.state.stats.trust, state.stats.trust);
  assert.equal(moved.state.dailyTimeline[0].kind, 'pass');
  assert.equal(moved.state.dailyTimeline[0].label, '度过');

  const byClock = parseSandboxAdvance('下午6:00', 9 * 60, 24 * 60);
  assert.equal(byClock.minutes, 9 * 60);
  const evening = advanceSandboxMinutes({ ...state, time: { ...state.time, clockMinutes: 22 * 60 } }, 180);
  assert.equal(evening.rolled, true);
  assert.equal(evening.overflow, 60);
  assert.equal(evening.state.time.clockMinutes, 24 * 60);
  assert.equal(evening.state.day, 1);
  assert.equal(evening.state.stats.stamina, state.stats.stamina);
  assert.equal(parseSandboxAdvance('24:00', 21 * 60, 24 * 60).minutes, 180);
  assert.equal(parseSandboxAdvance('明天', 22 * 60, 24 * 60).rolls, true);
  assert.equal(parseSandboxAdvance('08:00', 9 * 60, 24 * 60).reason, 'past');
  assert.equal(parseSandboxAdvance('25:00', 9 * 60, 24 * 60).reason, 'invalid');
});

test('sets a custom clock backward without changing stats', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  state.day = 2;
  state.time.clockMinutes = 14 * 60;
  state.stats.stamina = 70;
  const sameDay = parseSandboxClockSet('09:00', state);
  assert.equal(sameDay.day, 2);
  assert.equal(sameDay.clockMinutes, 9 * 60);
  const rewound = setSandboxClock(state, parseSandboxClockSet('倒退 8小时', state));
  assert.equal(rewound.day, 2);
  assert.equal(rewound.clockMinutes, 6 * 60);
  assert.equal(rewound.state.stats.stamina, 70);
  assert.equal(rewound.state.dailyTimeline.length, 0);
  const previous = setSandboxClock(rewound.state, parseSandboxClockSet('倒退 8小时', rewound.state));
  assert.equal(previous.day, 1);
  assert.equal(previous.clockMinutes, 22 * 60);
  assert.equal(previous.state.stats.stamina, 70);
});
