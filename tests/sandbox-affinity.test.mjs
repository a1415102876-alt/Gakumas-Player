import assert from 'node:assert/strict';
import test from 'node:test';

import { activateTavernWorldbook, renderWorldbookContent } from '../worldbook-scan.js';
import { buildChatPrompt, normalizeChatReply } from '../beat-chat.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import {
  affinityStageTag,
  applyAffinityDelta,
  buildSandboxAiContext,
  parseAffinityDelta,
} from '../sandbox/sandbox-affinity.js';

test('琴音好感度按 20 一档生成世界书标签', () => {
  assert.equal(affinityStageTag('藤田琴音', 0), 'AFF_KOTONE_0');
  assert.equal(affinityStageTag('藤田琴音', 19), 'AFF_KOTONE_0');
  assert.equal(affinityStageTag('藤田琴音', 20), 'AFF_KOTONE_20');
  assert.equal(affinityStageTag('藤田琴音', 100), 'AFF_KOTONE_100');
});

test('前端收下 AI 判断的好感增量并限制在 0 到 100', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const raised = applyAffinityDelta(state, parseAffinityDelta('<relationship_update>{"藤田琴音":2}</relationship_update>'));
  assert.equal(raised.after, 2);
  assert.equal(raised.tag, 'AFF_KOTONE_0');
  const capped = applyAffinityDelta({ ...raised.state, stats: { ...raised.state.stats, trust: 98 } }, 9);
  assert.equal(capped.after, 100);
  assert.equal(capped.delta, 2);
  const floored = applyAffinityDelta(capped.state, -5);
  assert.equal(floored.after, 95);
  assert.equal(parseAffinityDelta('没有标签'), 0);
});

test('发给 AI 的状态带上阶段和当前好感标签，并触发对应 EJS 人设', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  state.stats.trust = 24;
  const context = buildSandboxAiContext(state, { locationLabel: '家·教室（午）' });
  // 琴音改用课题层：不再写旧的育成阶段和固定课题，改写育成日程和她现在的状态。
  assert.doesNotMatch(context, /Step1 · 第一次公开演出准备中/);
  assert.match(context, /目标是第 10 日的初次公演/);
  assert.match(context, /好感度：24\/100/);
  assert.match(context, /好感度阶段标签：AFF_KOTONE_20/);
  const prompt = buildChatPrompt({
    idolName: '藤田琴音',
    userText: '今天辛苦了。',
    background: '家·教室（午）',
    context,
  });
  const source = [
    '<%_ if (aff.includes(\'AFF_KOTONE_0\')) { _%>',
    '初识人设',
    '<%_ } else if (aff.includes(\'AFF_KOTONE_20\')) { _%>',
    '试探人设',
    '<%_ } _%>',
  ].join('\n');
  assert.equal(renderWorldbookContent(source, prompt), '试探人设');
  const activated = activateTavernWorldbook({
    entries: [{ uid: 1, key: ['AFF_KOTONE_0', 'AFF_KOTONE_20'], content: source, order: 1 }],
  }, [prompt]);
  assert.deepEqual(activated.map((entry) => entry.content), ['试探人设']);
});

test('好感标签留在原始回复里，不会进台词', () => {
  const raw = '<beat speaker="藤田琴音">谢谢制作人。</beat>\n<relationship_update>{"藤田琴音":1}</relationship_update>';
  const normalized = normalizeChatReply(raw, { background: '家·教室（午）' });
  assert.equal(normalized.ok, true);
  assert.equal(normalized.beats[0].text, '谢谢制作人。');
  assert.doesNotMatch(normalized.script, /relationship_update/);
  assert.equal(parseAffinityDelta(raw), 1);
});

test('偶像不在场时，输入按制作人自己的行动来写', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  state.idolOrder = { mode: 'stay', locationId: 'dorm_terrace' };
  state.currentLocationId = 'home_classroom';
  const context = buildSandboxAiContext(state, { locationLabel: '家·教室（午）', soloAction: true });
  assert.match(context, /自己的行动/);
  assert.match(context, /relationship_update 写 0/);
  assert.doesNotMatch(context, /praise_kotone/);
  const prompt = buildChatPrompt({
    idolName: '藤田琴音',
    userText: '我先把窗户打开。',
    background: '家·教室（午）',
    context,
    present: false,
  });
  assert.match(prompt, /玩家的行动：我先把窗户打开。/);
  assert.match(prompt, /speaker 只能是「制作人」或「旁白」/);
  assert.doesNotMatch(prompt, /每个 藤田琴音 的 Beat/);
  const withCompany = buildChatPrompt({
    idolName: '藤田琴音',
    userText: '你也在这儿啊。',
    background: '家·教室（午）',
    context,
    present: false,
    company: true,
    staging: true,
  });
  assert.match(withCompany, /自己的名字做 speaker/);
  assert.match(withCompany, /不要让担当出场/);
  assert.doesNotMatch(withCompany, /speaker 只能是「制作人」或「旁白」/);
});

test('状态提示只说现在是哪个时段；旧的时间标记仍会从台词里去掉', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  // 时间按时段推进，AI 不再需要写时间标记。
  assert.match(buildSandboxAiContext(state), /现在是上午/);
  assert.doesNotMatch(buildSandboxAiContext(state), /【初星时间标记】分钟数/);
  const raw = '<beat speaker="藤田琴音">我们在这里坐了一会儿。</beat>\n【初星时间标记】30';
  const normalized = normalizeChatReply(raw, { background: '家·教室（午）' });
  assert.equal(normalized.ok, true);
  assert.equal(normalized.beats[0].text, '我们在这里坐了一会儿。');
  assert.doesNotMatch(normalized.script, /初星时间标记/);
});

test('往日只提供记忆，不把上一天的原对话放进提示', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  state.day = 2;
  state.dayMemories = [{ day: 1, text: '第一天一起去了海边。' }];
  state.chatHistory = [
    { day: 1, idolId: '藤田琴音', role: 'user', text: '昨天的秘密对话', content: '昨天的秘密对话', label: '你' },
    { day: 2, idolId: '藤田琴音', role: 'user', text: '今天早安', content: '今天早安', label: '你' },
  ];
  const context = buildSandboxAiContext(state, { locationLabel: '制作人的家' });
  assert.match(context, /【往日记忆】/);
  assert.match(context, /第一天一起去了海边/);
  assert.doesNotMatch(context, /昨天的秘密对话/);
});

test('AI 只读取日总结，不读取行动明细', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  state.day = 2;
  state.dayMemories = [{ day: 1, text: '第一天琴音上完了公开课。' }];
  state.history = [{ day: 1, line: '第 1 日，琴音做了上课。', actions: [{ label: '上课', start: 8 * 60, duration: 60 }] }];
  state.dailyTimeline = [{ day: 1, start: 8 * 60, duration: 60, label: '上课', kind: 'lesson' }];
  const context = buildSandboxAiContext(state, { locationLabel: '制作人的家' });
  assert.match(context, /【往日记忆】/);
  assert.match(context, /第一天琴音上完了公开课/);
  assert.doesNotMatch(context, /【行动总结】/);
  assert.doesNotMatch(context, /08:00 上课/);
});
