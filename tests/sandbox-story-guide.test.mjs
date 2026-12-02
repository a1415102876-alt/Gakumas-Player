import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandboxState, normalizeSandboxState } from '../sandbox/sandbox-core.js';
import { sandboxIdolsAt } from '../sandbox/sandbox-presence.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import {
  appendStoryLog,
  buildStoryGuidePrompt,
  buildStoryWitnessPrompt,
  parseStoryGuide,
} from '../sandbox/sandbox-story-guide.js';

const RAW = JSON.stringify({
  stories: [
    { idols: ['咲季', '千奈'], locationId: 'dance_room', start: '10:00', end: '10:45', premise: '咲季拉着千奈对基础步，千奈连声说自己已经到极限。', brief: '舞蹈室里咲季拉着千奈加练，千奈差点求饶。' },
    { idols: ['藤田琴音', '有村麻央'], locationId: 'gymnasium', start: '11:00', end: '11:45', premise: '麻央想带琴音热身，琴音却惦记着制作人那边的安排。', brief: '体育馆里麻央一个人把热身做完了。' },
    { idols: ['花海咲季', '花海佑芽'], locationId: 'vocal_room', start: '10:15', end: '11:00', premise: '姐妹俩抢同一间声乐室，最后决定一起练。', brief: '声乐室里咲季和佑芽争到最后一起练完了。' },
    { idols: ['十王星南', '雨夜燕'], locationId: 'nowhere', start: '15:00', end: '16:00', premise: '星南和燕对着一份不存在的地点发呆。', brief: '这件事没有发生。' },
    { idols: ['月村手毬', '秦谷美铃'], locationId: 'inner_garden', start: '16:00', end: '16:45', premise: '手毬想继续练，美铃把她按在长椅上休息。', brief: '中庭长椅上，美铃终于让手毬坐下来休息。' },
  ],
});

test('故事指导只留下地点、时间和人选都成立的事', () => {
  const guide = parseStoryGuide(RAW, { day: 2, producedIdolId: '藤田琴音' });
  assert.equal(guide.day, 2);
  assert.deepEqual(guide.stories.map((story) => story.idols), [
    ['花海咲季', '仓本千奈'],
    ['月村手毬', '秦谷美铃'],
  ]);
  assert.equal(guide.stories[0].locationId, 'dance_room');
  assert.equal(guide.stories[0].start, 600);
  assert.equal(guide.stories[0].end, 645);
  assert.match(buildStoryGuidePrompt({ day: 2, idolId: '藤田琴音' }), /不要把担当排进故事/);
  assert.doesNotMatch(buildStoryGuidePrompt({ day: 2, idolId: '藤田琴音' }), /藤田琴音、/);
});

test('旧存档没有故事指导时仍能读取', () => {
  const state = normalizeSandboxState({ day: 3, idolId: '藤田琴音' });
  assert.deepEqual(state.storyGuide, { day: 3, stories: [] });
  assert.deepEqual(state.storyLog, []);
});

test('故事进行时人出现在指定地点，剧情覆盖优先，结束后回到原来的行踪', () => {
  const guide = parseStoryGuide(RAW, { day: 1, producedIdolId: '藤田琴音' });
  const during = createSandboxState({ day: 1 });
  during.time.clockMinutes = 600;
  during.storyGuide = guide;
  assert.equal(sandboxIdolsAt(during, 'dance_room').some((row) => row.name === '花海咲季'), true);
  assert.equal(sandboxIdolsAt(during, 'vocal_room').some((row) => row.name === '花海咲季'), false);
  const covered = {
    ...during,
    sceneCast: { 花海咲季: { locationId: 'gymnasium', status: 'here', anchor: 'center', intent: '被学生会叫走' } },
  };
  assert.equal(sandboxIdolsAt(covered, 'gymnasium').some((row) => row.name === '花海咲季' && row.activity === '被学生会叫走'), true);
  assert.equal(sandboxIdolsAt(covered, 'dance_room').some((row) => row.name === '花海咲季'), false);
  // 故事按时段放人：同一个时段里一直在，下一个时段（午休）才回到原来的行踪。
  const laterSameSlot = { ...during, time: { ...during.time, clockMinutes: 645 } };
  assert.equal(sandboxIdolsAt(laterSameSlot, 'dance_room').some((row) => row.name === '花海咲季'), true);
  const after = { ...during, time: { ...during.time, clockMinutes: 12 * 60 } };
  assert.equal(sandboxIdolsAt(after, 'dance_room').some((row) => row.name === '花海咲季'), false);
});

test('没到点的故事不进入对话，到点后的简讯会进入见闻', () => {
  const guide = parseStoryGuide(RAW, { day: 1, producedIdolId: '藤田琴音' });
  const early = createSandboxState({ day: 1 });
  early.time.clockMinutes = 600;
  early.storyGuide = guide;
  assert.equal(buildStoryWitnessPrompt(early), '');
  assert.doesNotMatch(buildSandboxAiContext(early), /学园见闻/);
  // 16:00 的中庭故事在放学后时段，到了傍晚才算过去。
  const sameSlot = { ...early, time: { ...early.time, clockMinutes: 16 * 60 + 45 } };
  assert.doesNotMatch(buildStoryWitnessPrompt(sameSlot), /中庭长椅上/);
  const late = { ...early, time: { ...early.time, clockMinutes: 18 * 60 } };
  assert.match(buildStoryWitnessPrompt(late), /中庭长椅上，美铃终于让手毬坐下来休息/);
  assert.match(buildStoryWitnessPrompt(late), /舞蹈室里咲季拉着千奈加练/);
  assert.doesNotMatch(buildStoryWitnessPrompt(late), /声乐室/);
  const archived = appendStoryLog([], guide);
  assert.equal(archived.length, 1);
  assert.equal(appendStoryLog(archived, { day: 1, stories: [] }).length, 1);
});
