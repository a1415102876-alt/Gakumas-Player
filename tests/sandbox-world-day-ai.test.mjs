import assert from 'node:assert/strict';
import test from 'node:test';

import { createSandboxState, applyAction, advanceSandboxMinutes } from '../sandbox/sandbox-core.js';
import { getSandboxLocation, listSandboxLocations } from '../sandbox/sandbox-world.js';
import { formatJournalSummary, getLatestJournal, settleSandboxDay } from '../sandbox/sandbox-day.js';
import { buildDayActionLog } from '../sandbox/sandbox-journal.js';
import { buildSandboxPlanPrompt, normalizeSandboxPlanReply, normalizeSandboxFirstLiveReply } from '../sandbox/sandbox-ai.js';

test('lists stable 3D sandbox locations and falls back to home', () => {
  const locations = listSandboxLocations();
  assert.ok(locations.length >= 5);
  assert.equal(getSandboxLocation('dance_room').background, '3d-adv-danceroom-00-00');
  assert.equal(getSandboxLocation('missing').id, 'home_classroom');
});

test('settles a day into history and resets the next day clock', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  state = applyAction(state, { kind: 'lesson', locationId: 'vocal_room' }).state;
  const result = settleSandboxDay(state);
  assert.equal(result.ok, true);
  assert.equal(result.journal.day, 1);
  assert.equal(result.state.day, 2);
  assert.equal(result.state.time.clockMinutes, 8 * 60);
  assert.equal(result.state.dailyTimeline.length, 0);
  assert.equal(getLatestJournal(result.state).day, 1);
  assert.match(formatJournalSummary(result.journal), /第 1 日/);
  assert.match(result.journal.line, /琴音做了上课/);
  assert.equal(getLatestJournal(result.state).line, result.journal.line);
  const later = settleSandboxDay({ ...state, time: { ...state.time, clockMinutes: 24 * 60 } }, { extraMinutes: 120 });
  assert.equal(later.state.day, 2);
  assert.equal(later.state.time.clockMinutes, 2 * 60);
});

test('lists every day as an action summary, including the day still in progress', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  state = applyAction(state, { kind: 'lesson', locationId: 'vocal_room' }).state;
  state = settleSandboxDay(state).state;
  state = applyAction(state, { kind: 'rest' }).state;
  const days = buildDayActionLog(state);
  assert.equal(days.length, 2);
  assert.equal(days[0].day, 1);
  assert.equal(days[0].current, false);
  assert.equal(days[0].actions[0].label, '上课');
  assert.match(days[0].summary, /做了上课/);
  assert.equal(days[1].day, 2);
  assert.equal(days[1].current, true);
  assert.equal(days[1].actions[0].label, '休息');
});

test('keeps the midnight summary text on the finished day', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  state = applyAction(state, { kind: 'lesson', locationId: 'vocal_room' }).state;
  state = settleSandboxDay(state).state;
  state.dayMemories = [{ day: 1, text: '第一天琴音上完了公开课，晚上回到教室。' }];
  const days = buildDayActionLog(state);
  assert.equal(days[0].day, 1);
  assert.equal(days[0].memory, '第一天琴音上完了公开课，晚上回到教室。');
  assert.equal(days[1].current, true);
  assert.equal(days[1].memory, '');
});

test('eight hours after 22:00 is 06:00 the next morning', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  state.time.clockMinutes = 22 * 60;
  const moved = advanceSandboxMinutes(state, 8 * 60);
  assert.equal(moved.rolled, true);
  assert.equal(moved.overflow, 6 * 60);
  const next = settleSandboxDay(moved.state, { extraMinutes: moved.overflow });
  assert.equal(next.state.day, 2);
  assert.equal(next.state.time.clockMinutes, 6 * 60);
});

test('writes one sentence that includes the day actions and saved chat', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  state = applyAction(state, { kind: 'lesson', locationId: 'vocal_room' }).state;
  state.chatHistory = [
    { day: 1, idolId: '藤田琴音', role: 'user', text: '今天练习累不累？', content: '玩家说：今天练习累不累？', label: '你' },
    { day: 1, idolId: '藤田琴音', role: 'assistant', text: '还好呀。', content: '<beat>还好呀。</beat>', label: '藤田琴音' },
    { day: 2, idolId: '藤田琴音', role: 'user', text: '明天再说。', content: '玩家说：明天再说。', label: '你' },
  ];
  const result = settleSandboxDay(state);
  assert.match(result.journal.line, /第 1 日，琴音做了上课，和制作人聊了1句。/);
  assert.equal(result.journal.chats.length, 2);
  assert.equal(result.state.history[0].line, result.journal.line);
  assert.equal(result.state.chatHistory.length, 3);
});

test('builds a compact AI plan prompt and normalizes tagged JSON', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const prompt = buildSandboxPlanPrompt(state, '上午上课，下午休息');
  assert.match(prompt, /SANDBOX_PLAN/);
  const plan = normalizeSandboxPlanReply('<SANDBOX_PLAN>{"segments":[{"kind":"lesson"},{"kind":"rest"}]}</SANDBOX_PLAN>');
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.plan.segments.map((segment) => segment.kind), ['lesson', 'rest']);
});

test('rejects incomplete First Live AI output', () => {
  assert.equal(normalizeSandboxFirstLiveReply('<beat id="only"></beat>').ok, false);
  assert.equal(normalizeSandboxFirstLiveReply('<beat id="a">A</beat><beat id="b">B</beat>').ok, true);
});
