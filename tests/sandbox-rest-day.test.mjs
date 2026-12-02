import test from 'node:test';
import assert from 'node:assert/strict';
import { REST_DAY_HOURS, applyRestHour, restDayEndMinutes, restDayMorning, restHourPrompt, restHourView } from '../sandbox/sandbox-rest-day.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';

const idol = '藤田琴音';
const restDay = (clock = 8 * 60) => {
  const base = createSandboxState({ idolId: idol });
  return { ...base, day: 5, time: { ...base.time, clockMinutes: clock } };
};

test('休息日从 10:00 开始，白天一共 10 小时', () => {
  const morning = restDayMorning(restDay(8 * 60));
  assert.equal(morning.time.clockMinutes, 600);
  assert.equal(restDayMorning(restDay(11 * 60)).time.clockMinutes, 660, '已经过了 10:00 就不动');
  const weekday = { ...restDay(480), day: 4 };
  assert.equal(restDayMorning(weekday), weekday);
  assert.equal(restHourView(weekday), null);
  const view = restHourView(morning);
  assert.deepEqual([view.index, view.total, view.startLabel, view.endLabel, view.remaining, view.over], [1, 10, '10:00', '11:00', 10, false]);
  assert.equal(restDayEndMinutes(), 20 * 60);
  assert.equal(REST_DAY_HOURS.blocks, 10);
});

test('每轮对话推进一小时，十轮后白天结束，之后不再推进', () => {
  let state = restDayMorning(restDay());
  const overs = [];
  for (let i = 0; i < 10; i += 1) {
    const result = applyRestHour(state, { label: `第${i + 1}件事` });
    assert.equal(result.applied, 60);
    overs.push(result.over);
    state = result.state;
  }
  assert.deepEqual(overs, [false, false, false, false, false, false, false, false, false, true]);
  assert.equal(state.time.clockMinutes, 20 * 60);
  assert.equal(state.dailyTimeline.filter((entry) => entry.kind === 'rest_hour').length, 10);
  assert.equal(state.dailyTimeline[0].label, '第1件事');
  assert.equal(restHourView(state).over, true);
  const after = applyRestHour(state);
  assert.equal(after.applied, 0);
  assert.equal(after.state, state);
});

test('别的行动占掉半小时后，这一小时照样从当前时间算起', () => {
  const state = restDay(10 * 60 + 30);
  const view = restHourView(state);
  assert.deepEqual([view.startLabel, view.endLabel, view.remaining, view.index], ['10:30', '11:30', 10, 1]);
  const late = restHourView(restDay(19 * 60 + 30));
  assert.deepEqual([late.endLabel, late.last], ['20:00', true]);
  assert.equal(applyRestHour(restDay(19 * 60 + 30)).applied, 30);
});

test('提示词：写满一小时、篇幅更长、下一小时的选项、不写时间标记', () => {
  const prompt = restHourPrompt(restDayMorning(restDay()));
  assert.match(prompt, /第 1\/10 小时/);
  assert.match(prompt, /10:00–11:00/);
  assert.match(prompt, /16 到 24 个 beat/);
  assert.match(prompt, /下一小时（11:00–12:00）/);
  assert.match(prompt, /不要写时间标记/);
  assert.match(restHourPrompt(restDay(19 * 60)), /白天的最后一小时/);
  assert.match(restHourPrompt(restDay(20 * 60)), /休息日 · 晚上/);
  assert.match(restHourPrompt(restDayMorning(restDay()), { present: false }), /制作人独自度过这一小时/);
  assert.equal(restHourPrompt({ ...restDay(), day: 4 }), '');
  assert.doesNotMatch(buildSandboxAiContext(restDayMorning(restDay())), /初星时间标记/, '休息日不再让 AI 写时间标记');
});
