import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NIGHT_INDEX,
  cancelSlotAction,
  canTravelInSlot,
  chooseCompanion,
  emptySlotDay,
  finishSlotAction,
  nextSlotDay,
  normalizeSlotDay,
  recordSlotVisit,
  slotActionAvailability,
  slotAt,
  slotCanEnd,
  slotClockMinutes,
  slotIndexAtMinutes,
  slotPips,
  soloGrowthFor,
  startSlotAction,
} from '../sandbox/sandbox-slots.js';
import { createSandboxState, normalizeSandboxState } from '../sandbox/sandbox-core.js';

test('一天四个行动时段加夜晚，时钟按时段归位', () => {
  assert.deepEqual([480, 719, 720, 839, 840, 1079, 1080, 1259, 1260, 1439].map(slotIndexAtMinutes), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(slotAt(1).label, '午休');
  assert.equal(slotAt(NIGHT_INDEX).label, '夜晚');
  assert.equal(slotClockMinutes({ slotIndex: 2 }), 840);
});

test('先选今天的安排，才能选行动；午休只能探索；自行活动不能一起训练', () => {
  const fresh = emptySlotDay(1);
  assert.equal(slotActionAvailability(fresh, 'explore').ok, false);
  const together = chooseCompanion(fresh, 'together').slotDay;
  assert.equal(slotActionAvailability(together, 'training').ok, true);
  assert.equal(slotActionAvailability({ ...together, slotIndex: 1 }, 'training').ok, false);
  assert.equal(slotActionAvailability({ ...together, slotIndex: 1 }, 'explore').ok, true);
  const solo = chooseCompanion(fresh, 'solo').slotDay;
  assert.match(slotActionAvailability(solo, 'training').reason, /自己练习/);
  assert.equal(slotActionAvailability({ ...together, slotIndex: NIGHT_INDEX }, 'explore').ok, false);
  assert.equal(chooseCompanion(fresh, 'nope').ok, false);
});

test('自由探索一个时段只去一处，外出事件走完才能结束；没出门可以换行动', () => {
  const day = chooseCompanion(emptySlotDay(1), 'together').slotDay;
  const exploring = startSlotAction(day, 'explore').slotDay;
  assert.equal(slotCanEnd(exploring), false);
  assert.equal(cancelSlotAction(exploring).ok, true);
  assert.equal(canTravelInSlot(exploring, 'dance_room'), true);
  const visited = recordSlotVisit(exploring, 'dance_room');
  assert.equal(canTravelInSlot(visited, 'dance_room'), true);
  assert.equal(canTravelInSlot(visited, 'vocal_room'), false);
  assert.equal(slotCanEnd(visited), false, '到了地方还要把外出事件走完');
  assert.equal(slotCanEnd(finishSlotAction(visited, { label: '外出' })), true);
  assert.equal(cancelSlotAction(visited).ok, false);
  assert.equal(canTravelInSlot(day, 'dance_room'), false, '没选自由探索时不能出门');
  const next = nextSlotDay(visited);
  assert.equal(next.slotIndex, 1);
  assert.equal(next.phase, 'choose');
  assert.deepEqual(next.log.map((item) => [item.action, item.locationId]), [['explore', 'dance_room']]);
});

test('训练和委托做完才能结束；时段走到夜晚为止', () => {
  let day = chooseCompanion(emptySlotDay(1), 'together').slotDay;
  day = startSlotAction(day, 'training').slotDay;
  assert.equal(slotCanEnd(day), false);
  day = finishSlotAction(day, { label: 'Da训练', locationId: 'dance_room' });
  assert.equal(slotCanEnd(day), true);
  for (let index = 0; index < 10; index += 1) day = nextSlotDay(day);
  assert.equal(day.slotIndex, NIGHT_INDEX);
  assert.deepEqual(slotPips(day).map((pip) => pip.state), ['past', 'past', 'past', 'past', 'current']);
});

test('存档：新开局有空的时段安排；旧存档按时钟落到对应时段；跨日重置', () => {
  const created = createSandboxState({ day: 1 });
  assert.deepEqual(created.slotDay, emptySlotDay(1));
  const legacy = createSandboxState({ day: 3 });
  delete legacy.slotDay;
  legacy.time.clockMinutes = 15 * 60;
  const migrated = normalizeSandboxState(legacy);
  assert.equal(migrated.slotDay.slotIndex, 2);
  assert.equal(migrated.slotDay.companion, '');
  const kept = normalizeSandboxState({ ...migrated, slotDay: { ...migrated.slotDay, companion: 'solo', phase: 'acting', action: 'explore', visitedLocationId: 'outing_cafe' } });
  assert.equal(kept.slotDay.companion, 'solo');
  assert.equal(kept.slotDay.visitedLocationId, 'outing_cafe');
  const nextDay = normalizeSandboxState({ ...kept, day: 4 });
  assert.equal(nextDay.slotDay.day, 4);
  assert.equal(nextDay.slotDay.companion, '');
  assert.equal(normalizeSlotDay({ day: 1, slotIndex: 1, phase: 'acting', action: 'bogus' }, 1).phase, 'choose');
});

test('担当自行活动时按地点长能力', () => {
  assert.deepEqual(soloGrowthFor('dance_room'), { Da: 2 });
  assert.deepEqual(soloGrowthFor('vocal_room'), { Vo: 2 });
  assert.deepEqual(soloGrowthFor('idol_rooftop'), { Vi: 2 });
});
