import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandboxState, normalizeSandboxState } from '../sandbox/sandbox-core.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import {
  appendEventArchive,
  applyDailyEventPatch,
  buildEventOpeningFallback,
  buildEventOpeningPrompt,
  buildEventPlanPrompt,
  buildEventWriterContext,
  markEventOpeningPlayed,
  closeDailyEvent,
  dailyEventNeedsPlan,
  introduceDailyEvent,
  parseEventBlueprint,
  selectCsprtStories,
  splitEventPatch,
  eventPlanCanRetry,
} from '../sandbox/sandbox-event.js';

const BLUEPRINT = JSON.stringify({
  title: '太认真的问候',
  premise: '琴音把早晨的问候练到像在上台，想请制作人听一次。',
  narrative_hook: '琴音想让制作人听听她练过的问候。',
  dramatic_question: '这句问候能不能说得像她自己？',
  participants: ['藤田琴音'],
  core_mechanisms: ['认知错位'],
  tone: '轻快',
  character_intents: { 藤田琴音: '把问候练到自己满意' },
  beats: [{ id: 'b1', purpose: '让制作人听见这句过于正式的问候' }],
  possible_resolutions: ['满意地交上去', '先留着明天再说'],
  guardrails: ['不要把琴音写成不会说话'],
});

function plannedState() {
  const parsed = parseEventBlueprint(BLUEPRINT, { day: 2, idolName: '藤田琴音', referenceIds: ['adv_csprt-1-0001'] });
  assert.equal(parsed.ok, true);
  const state = createSandboxState({ day: 2, idolId: '藤田琴音' });
  state.dailyEvent = introduceDailyEvent(parsed.event);
  return state;
}

test('旧存档没有事件时按天空着，也不会挡住原来的字段', () => {
  const state = normalizeSandboxState({ day: 4, idolId: '藤田琴音' });
  assert.equal(state.dailyEvent.day, 4);
  assert.equal(state.dailyEvent.blueprint, null);
  assert.deepEqual(state.eventArchive, []);
  assert.equal(dailyEventNeedsPlan(state.dailyEvent, 4), true);
  assert.equal(buildEventWriterContext(state), '');
});

test('蓝图会留下钩子，结局不进入写给场景的上下文', () => {
  const state = plannedState();
  const context = buildEventWriterContext(state);
  assert.match(context, /琴音想让制作人听听她练过的问候/);
  assert.match(context, /制作人已经知道/);
  assert.doesNotMatch(context, /满意地交上去/);
  assert.match(buildSandboxAiContext(state), /今日事件/);
  assert.equal(introduceDailyEvent(state.dailyEvent).record.facts.length, 1);
});

test('同一场事实只记一次，也不能改时钟或认错事件', () => {
  const state = plannedState();
  const patch = {
    event_id: 'evt-day-2',
    operations: [
      { op: 'append_fact', summary: '琴音把那句问候又说了一遍。' },
      { op: 'set_clock', minutes: 600 },
      { op: 'set_character_intent', character: '藤田琴音', value: '想换成更像平时的说法' },
    ],
  };
  const once = applyDailyEventPatch(state, patch, { sceneId: 'chat-2-540' });
  const twice = applyDailyEventPatch(once, patch, { sceneId: 'chat-2-540' });
  assert.equal(once.dailyEvent.record.facts.length, 2);
  assert.equal(twice.dailyEvent.record.facts.length, 2);
  assert.equal(twice.dailyEvent.record.intents.藤田琴音, '想换成更像平时的说法');
  assert.equal(twice.dailyEvent.record.status, 'active');
  assert.equal(twice.time.clockMinutes, state.time.clockMinutes);
  const wrong = applyDailyEventPatch(state, { ...patch, event_id: 'evt-other' }, { sceneId: 'chat-2-540' });
  assert.equal(wrong, state);
});

test('玩家可以提前结束，日末未完成的事件会留档而不是再引入一次', () => {
  const state = plannedState();
  const closed = applyDailyEventPatch(state, {
    event_id: 'evt-day-2',
    operations: [{ op: 'close_event', close_reason: 'resolved', outcome: '琴音决定先用平时的说法。' }],
  }, { sceneId: 'chat-2-600' });
  assert.equal(closed.dailyEvent.record.status, 'closed');
  assert.equal(buildEventWriterContext(closed), '');
  const unfinished = closeDailyEvent(plannedState().dailyEvent, { reason: 'carried_over' });
  const archive = appendEventArchive([], unfinished);
  assert.equal(appendEventArchive(archive, unfinished).length, 1);
  assert.equal(archive[0].closeReason, 'carried_over');
  assert.equal(closeDailyEvent({ day: 2, blueprint: null, record: {} }, { reason: 'missed' }).blueprint, null);
});

test('坏掉的补丁会被丢掉，对白还能播', () => {
  const split = splitEventPatch('<beat speaker="藤田琴音">早上好。</beat>\n<event_patch>{不是json}</event_patch>');
  assert.match(split.script, /早上好/);
  assert.equal(split.patch, null);
  assert.doesNotMatch(split.script, /event_patch/);
  const parsed = splitEventPatch('<beat speaker="藤田琴音">嗯。</beat><event_patch>{"operations":[]}</event_patch>');
  assert.deepEqual(parsed.patch.operations, []);
  const rejected = parseEventBlueprint('{"title":"只有标题"}', { day: 1, idolName: '藤田琴音' });
  assert.equal(rejected.ok, false);
});

test('规划会读参考剧本，并按日子换掉已经用过的篇目', () => {
  const index = {
    stories: [
      { id: 'a', idolNames: ['藤田琴音'] },
      { id: 'b', idolNames: ['藤田琴音'] },
      { id: 'c', idolNames: ['藤田琴音'] },
      { id: 'd', idolNames: ['藤田琴音'] },
      { id: 'e', idolNames: ['花海咲季'] },
    ],
  };
  const first = selectCsprtStories(index, { idolName: '藤田琴音', day: 1, count: 3 }).map((story) => story.id);
  const next = selectCsprtStories(index, { idolName: '藤田琴音', day: 2, recentIds: first, count: 3 }).map((story) => story.id);
  assert.equal(first.length, 3);
  assert.equal(next.includes('e'), true);
  assert.equal(next.every((id) => !first.includes(id) || id === 'd'), true);
  const prompt = buildEventPlanPrompt({
    day: 2,
    idolName: '藤田琴音',
    references: [{ id: 'adv_csprt-1-0001', text: '琴音：早上好。' }],
    archive: [{ day: 1, id: 'evt-day-1', title: '旧事', mechanisms: ['认知错位'], closeReason: 'carried_over', outcome: '留到以后', participants: ['藤田琴音'], referenceIds: ['a'] }],
  });
  assert.match(prompt, /不要复述情节/);
  assert.match(prompt, /琴音：早上好。/);
  assert.match(prompt, /认知错位/);
  assert.match(prompt, /今天换一种/);
});

test('换了写法、少了收束的蓝图仍能留下，失败后可以重试', () => {
  const loose = [
    '先说明一下。',
    '```json',
    '{"title":"太认真的问候","premise":"琴音把问候练得像上台。","narrative_hook":"琴音想让制作人听听她练过的问候。","participants":"藤田琴音、花海咲季","possible_resolutions":[{"label":"当场说完"},{"summary":"先留到下次"}],"character_intents":[{"character":"藤田琴音","intent":"再试一次更平常的说法"}],"beats":["让制作人听见这句问候"],}',
    '```',
  ].join('\n');
  const parsed = parseEventBlueprint(loose, { day: 3, idolName: '藤田琴音', referenceIds: ['adv_csprt-1-0003'] });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.event.blueprint.participants, ['藤田琴音', '花海咲季']);
  assert.deepEqual(parsed.event.blueprint.possibleResolutions, ['当场说完', '先留到下次']);
  assert.equal(parsed.event.record.intents.藤田琴音, '再试一次更平常的说法');
  assert.equal(parsed.event.blueprint.beats[0].purpose, '让制作人听见这句问候');
  assert.deepEqual(parsed.event.blueprint.referenceIds, ['adv_csprt-1-0003']);

  const thin = parseEventBlueprint('{"标题":"借来的歌词","起因":"手毬写了半句歌词，想请人帮她听。","钩子":"手毬把半句歌词塞给了制作人。","收束":"听完就还她"}', { day: 4, idolName: '藤田琴音' });
  assert.equal(thin.ok, true);
  assert.equal(thin.event.blueprint.possibleResolutions.length >= 2, true);
  assert.equal(thin.event.blueprint.participants[0], '藤田琴音');
  const context = buildEventWriterContext({ day: 4, dailyEvent: introduceDailyEvent(thin.event) });
  assert.match(context, /手毬把半句歌词塞给了制作人/);
  assert.doesNotMatch(context, /今天先放下/);

  const failed = normalizeSandboxState({
    day: 4,
    dailyEvent: { day: 4, planAttempted: true, planError: '事件蓝图至少要有两种收束。', blueprint: null, record: {} },
  });
  assert.equal(failed.dailyEvent.planError, '事件蓝图至少要有两种收束。');
  assert.equal(eventPlanCanRetry(failed.dailyEvent, 4), true);
  assert.equal(eventPlanCanRetry(plannedState().dailyEvent, 2), false);
});

test('蓝图指定地点，新事件还没演开场，旧的已引入事件不会重演', () => {
  const places = [
    { id: 'home_classroom', label: '制作人科教室', shortLabel: '教室' },
    { id: 'dance_room', label: '舞蹈练习室', shortLabel: '舞蹈室' },
  ];
  const parsed = parseEventBlueprint(JSON.stringify({
    title: '掉了的曲谱',
    premise: '琴音把练习曲谱掉在了舞蹈室。',
    narrative_hook: '琴音把练习曲谱掉在了舞蹈室。',
    location: '舞蹈练习室',
    participants: ['藤田琴音'],
    possible_resolutions: ['一起捡起来', '先放着'],
  }), { day: 5, idolName: '藤田琴音', places, fallbackLocationId: 'home_classroom' });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.event.blueprint.locationId, 'dance_room');
  assert.equal(parsed.event.blueprint.locationLabel, '舞蹈练习室');
  assert.equal(parsed.event.record.openingPlayed, false);
  const prompt = buildEventOpeningPrompt({
    idolName: '藤田琴音',
    placeLabel: parsed.event.blueprint.locationLabel,
    background: 'school-dance-00',
    title: parsed.event.blueprint.title,
    hook: parsed.event.blueprint.narrativeHook,
    premise: parsed.event.blueprint.premise,
    participants: parsed.event.blueprint.participants,
  });
  assert.match(prompt, /琴音把练习曲谱掉在了舞蹈室/);
  assert.match(prompt, /舞蹈练习室/);
  assert.match(prompt, /4 到 6 个 <beat>/);
  assert.doesNotMatch(prompt, /一起捡起来/);
  const fallback = buildEventOpeningFallback({
    idolName: '藤田琴音',
    background: 'school-dance-00',
    placeLabel: '舞蹈练习室',
    hook: parsed.event.blueprint.narrativeHook,
    participants: parsed.event.blueprint.participants,
  });
  assert.match(fallback, /<beat /);
  assert.match(fallback, /琴音把练习曲谱掉在了舞蹈室/);
  const played = markEventOpeningPlayed(parsed.event, { placeLabel: '舞蹈练习室' });
  assert.equal(played.record.openingPlayed, true);
  assert.match(played.record.facts[0].summary, /在舞蹈练习室/);
  const remembered = normalizeSandboxState({
    day: 2,
    dailyEvent: {
      day: 2,
      blueprint: { id: 'evt-day-2', title: '旧事', premise: '已经说过', narrativeHook: '制作人已经听过', day: 2 },
      record: { introduced: true, status: 'introduced' },
    },
  });
  assert.equal(remembered.dailyEvent.record.openingPlayed, true);
});
