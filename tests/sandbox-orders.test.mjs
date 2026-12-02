import assert from 'node:assert/strict';
import test from 'node:test';

import { createSandboxState, normalizeSandboxState } from '../sandbox/sandbox-core.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import {
  arriveIdolOrder,
  buildArrivalPrompt,
  buildIdolOrderPrompt,
  describeIdolOrder,
  fallbackOrderScript,
  idolVisible,
  orderCommandFromChoice,
  planIdolOrder,
  resolveArrival,
  withoutIdolCast,
} from '../sandbox/sandbox-orders.js';

test('默认跟随时每个地点都看得到偶像，旧存档也会补成跟随', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  assert.deepEqual(state.idolOrder, { mode: 'follow', locationId: '' });
  assert.equal(idolVisible(state.idolOrder, 'home_classroom'), true);
  assert.equal(idolVisible(state.idolOrder, 'dorm_terrace'), true);
  const restored = normalizeSandboxState({ idolId: '藤田琴音', day: 2 });
  assert.deepEqual(restored.idolOrder, { mode: 'follow', locationId: '' });
  assert.equal(restored.day, 2);
});

test('停留只在指定地点出现，前往途中先不出现，到达后留下', () => {
  const stay = { mode: 'stay', locationId: 'dorm_terrace' };
  assert.equal(idolVisible(stay, 'dorm_terrace'), true);
  assert.equal(idolVisible(stay, 'toschool'), false);
  const travel = { mode: 'travel', locationId: 'dorm_terrace' };
  assert.equal(idolVisible(travel, 'dorm_terrace'), false);
  assert.equal(idolVisible(travel, 'home_classroom'), false);
  assert.deepEqual(arriveIdolOrder(travel, 'toschool'), travel);
  assert.deepEqual(arriveIdolOrder(travel, 'dorm_terrace'), { mode: 'stay', locationId: 'dorm_terrace' });
  const kept = normalizeSandboxState({ idolOrder: stay, currentLocationId: 'home_classroom' });
  assert.deepEqual(kept.idolOrder, stay);
  assert.deepEqual(normalizeSandboxState({ idolOrder: { mode: 'stay', locationId: 'missing' } }).idolOrder, { mode: 'follow', locationId: '' });
});

test('停留和前往指令会记下目的地，不在场时不能停留', () => {
  const here = createSandboxState({ idolId: '藤田琴音' });
  const stay = planIdolOrder(here, { kind: 'stay' });
  assert.equal(stay.ok, true);
  assert.equal(stay.shouldExit, false);
  assert.deepEqual(stay.nextOrder, { mode: 'stay', locationId: 'home_classroom' });

  const going = planIdolOrder(here, { kind: 'go', locationId: 'dorm_terrace' });
  assert.equal(going.ok, true);
  assert.equal(going.shouldExit, true);
  assert.equal(going.presentForReply, true);
  assert.deepEqual(going.nextOrder, { mode: 'travel', locationId: 'dorm_terrace' });

  const away = { ...here, currentLocationId: 'toschool', idolOrder: { mode: 'stay', locationId: 'home_classroom' } };
  assert.equal(planIdolOrder(away, { kind: 'stay' }).ok, false);
  const redirect = planIdolOrder(away, { kind: 'go', locationId: 'dorm_terrace' });
  assert.equal(redirect.shouldExit, false);
  assert.equal(redirect.presentForReply, false);
  assert.deepEqual(redirect.nextOrder, { mode: 'travel', locationId: 'dorm_terrace' });
});

test('到达她留下的地点才让她出场，别的地点只写旁白', () => {
  const traveling = createSandboxState({ idolId: '藤田琴音' });
  traveling.idolOrder = { mode: 'travel', locationId: 'dorm_terrace' };
  const missed = resolveArrival(traveling, { id: 'toschool' });
  assert.equal(missed.visible, false);
  assert.match(missed.script, /speaker="旁白"/);
  assert.match(missed.script, /琴音还在前往宿舍/);
  const arrived = resolveArrival(traveling, { id: 'dorm_terrace' });
  assert.equal(missed.talk, false);
  assert.equal(arrived.visible, true);
  assert.equal(arrived.enter, true);
  assert.equal(arrived.talk, true);
  assert.deepEqual(arrived.order, { mode: 'stay', locationId: 'dorm_terrace' });
  assert.match(arrived.script, /speaker="kotone"/);
  assert.match(arrived.script, /琴音已经到了宿舍/);
  assert.equal(arrived.returning, false);

  const waiting = createSandboxState({ idolId: '藤田琴音' });
  waiting.currentLocationId = 'toschool';
  waiting.idolOrder = { mode: 'stay', locationId: 'dorm_terrace' };
  const reunion = resolveArrival(waiting, { id: 'dorm_terrace' });
  assert.equal(reunion.visible, true);
  assert.equal(reunion.enter, false);
  assert.equal(reunion.returning, true);
  assert.match(reunion.script, /看到制作人回来了/);
  const samePlace = resolveArrival({ ...waiting, currentLocationId: 'dorm_terrace' }, { id: 'dorm_terrace' });
  assert.equal(samePlace.returning, false);
});

test('指令短回复要求一两句台词，并让模型知道这条指令', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const plan = planIdolOrder(state, { kind: 'go', locationId: 'dorm_terrace' });
  const prompt = buildIdolOrderPrompt({
    idolName: '藤田琴音',
    background: '家·教室（午）',
    context: buildSandboxAiContext(state, { locationLabel: '制作人科教室' }),
    directive: plan.directive,
    playerLine: plan.playerLine,
  });
  assert.match(prompt, /只输出 1 到 2 个 <beat>/);
  assert.match(prompt, /指令：前往宿舍/);
  assert.match(prompt, /玩家说：前往宿舍。$/);
  assert.match(prompt, /正好 4 个 <option>/);
  assert.match(prompt, /偶像行踪：琴音会跟随前往各个地点。/);
  assert.match(describeIdolOrder({ ...state, idolOrder: plan.nextOrder }), /正在前往宿舍/);
  const fallback = fallbackOrderScript({ playerLine: plan.playerLine, background: '家·教室（午）' });
  assert.match(fallback, /<tts lang="ja">/);
  assert.match(withoutIdolCast(fallback), /speaker="旁白"/);
  assert.doesNotMatch(withoutIdolCast(fallback), /speaker="藤田琴音"/);
});

test('跟随按钮传出跟随指令，不会改成停留', () => {
  assert.deepEqual(orderCommandFromChoice({ orderKind: 'follow' }), { kind: 'follow' });
  assert.deepEqual(orderCommandFromChoice({ orderKind: 'stay' }), { kind: 'stay' });
  assert.deepEqual(orderCommandFromChoice({ orderKind: 'places' }), { menu: 'places' });
  assert.deepEqual(orderCommandFromChoice({ orderPlace: 'dorm_terrace' }), { kind: 'go', locationId: 'dorm_terrace' });
});

test('跟随会把停留或赶路的琴音改回跟着制作人', () => {
  const here = createSandboxState({ idolId: '藤田琴音' });
  here.idolOrder = { mode: 'stay', locationId: 'home_classroom' };
  const resume = planIdolOrder(here, { kind: 'follow' });
  assert.equal(resume.ok, true);
  assert.equal(resume.revealAfter, false);
  assert.deepEqual(resume.nextOrder, { mode: 'follow', locationId: '' });
  assert.match(resume.playerLine, /跟着我/);

  const away = { ...here, currentLocationId: 'toschool', idolOrder: { mode: 'stay', locationId: 'home_classroom' } };
  const callOver = planIdolOrder(away, { kind: 'follow' });
  assert.equal(callOver.revealAfter, true);
  assert.deepEqual(callOver.nextOrder, { mode: 'follow', locationId: '' });
  const line = fallbackOrderScript({ playerLine: resume.playerLine });
  assert.match(line, /我跟着你/);
  assert.match(describeIdolOrder({ ...here, idolOrder: resume.nextOrder }), /会跟随/);
});

test('到达有琴音的地点时，提示词要求她和制作人自然对话', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const prompt = buildArrivalPrompt({
    idolName: '藤田琴音',
    background: '3d-adv-dormterrace-00-00',
    placeLabel: '宿舍',
    context: buildSandboxAiContext(state, { locationLabel: '宿舍' }),
    arriving: true,
  });
  assert.match(prompt, /输出 8 到 12 个 <beat>/);
  assert.match(prompt, /大约 10 个/);
  assert.match(prompt, /在场的人至少说出六句/);
  assert.match(prompt, /其他偶像用自己的 speaker 插话/);
  assert.match(prompt, /琴音刚到达宿舍/);
  assert.match(prompt, /玩家说：我们到宿舍了。$/);
  assert.match(prompt, /<choice>/);
  assert.match(prompt, /正好 4 个 <option>/);
  const outing = buildArrivalPrompt({
    idolName: '藤田琴音',
    background: '校外街道',
    placeLabel: '校外街道',
    outing: true,
  });
  assert.match(outing, /输出 8 到 12 个 <beat>/);
  const reunion = buildArrivalPrompt({
    idolName: '藤田琴音',
    background: '3d-adv-dormterrace-00-00',
    placeLabel: '宿舍',
    returning: true,
    outing: true,
  });
  assert.match(reunion, /看到制作人回来/);
  assert.match(reunion, /玩家说：我回来了。$/);
  assert.match(reunion, /<choice>/);
  assert.match(reunion, /只输出 2 到 3 个 <beat>/);
  assert.doesNotMatch(reunion, /我们到宿舍了/);
  assert.doesNotMatch(reunion, /一起到了/);
  assert.match(outing, /不要只说“到了”就结束/);
});
