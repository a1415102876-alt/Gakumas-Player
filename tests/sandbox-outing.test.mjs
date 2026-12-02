import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOutingRewards,
  buildOutingEndingPrompt,
  buildOutingFallbackScene,
  buildOutingOpeningPrompt,
  buildOutingTurnPrompt,
  computeOutingRewards,
  createOuting,
  normalizeOuting,
  parseOutingChoices,
  parseOutingSummary,
  pickOutingChoice,
  recordOutingScene,
} from '../sandbox/sandbox-outing.js';
import { normalizeChatReply } from '../beat-chat.js';
import { createSandboxState, normalizeSandboxState } from '../sandbox/sandbox-core.js';

const base = { day: 2, slotIndex: 1, locationId: 'dance_room', placeLabel: '舞蹈练习室', people: ['藤田琴音', '花海咲季'], producedIdolId: '藤田琴音', producedPresent: true };

test('外出事件：开头 → 选择 → 发展 → 选择 → 结局', () => {
  let outing = createOuting(base);
  assert.equal(outing.stage, 'opening');
  outing = recordOutingScene(outing, { summary: '咲季在练舞', options: ['a', 'b', 'c'] });
  assert.equal(outing.stage, 'choice1');
  const first = pickOutingChoice(outing, 0);
  assert.equal(first.next, 'turn');
  outing = first.outing;
  assert.equal(outing.stage, 'turn');
  assert.deepEqual(outing.picks, [{ tone: 'care', text: 'a' }]);
  outing = recordOutingScene(outing, { summary: '咲季停下来', options: [] });
  assert.equal(outing.stage, 'choice2');
  assert.equal(outing.options.length, 3, 'AI 没给选项时用模板选项');
  const second = pickOutingChoice(outing, 1);
  assert.equal(second.next, 'ending');
  assert.equal(second.outing.stage, 'ending');
  assert.equal(pickOutingChoice(second.outing, 0).ok, false, '结局阶段不能再选');
});

test('奖励由两次做法决定，支线翻倍；担当不在时认真换成知名度', () => {
  const picked = { ...createOuting(base), picks: [{ tone: 'care', text: 'a' }, { tone: 'focus', text: 'b' }] };
  assert.deepEqual(computeOutingRewards(picked), { produced: { Da: 4 }, bond: { 花海咲季: 2, 藤田琴音: 2 }, coins: 0, fame: 0, stress: -2 });
  assert.deepEqual(computeOutingRewards({ ...picked, mode: 'side' }).produced, { Da: 8 });
  const alone = { ...picked, producedPresent: false, people: ['花海咲季'] };
  const reward = computeOutingRewards(alone);
  assert.deepEqual(reward.produced, {});
  assert.equal(reward.fame, 1);
  assert.deepEqual(reward.bond, { 花海咲季: 2 });
  const played = computeOutingRewards({ ...picked, picks: [{ tone: 'play', text: 'x' }, { tone: 'play', text: 'y' }] });
  assert.equal(played.coins, 80);
});

test('奖励写进存档：担当好感进 trust，其他偶像进 idolAffinity', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  state.stats.stress = 10;
  const next = applyOutingRewards(state, { produced: { Da: 4 }, bond: { 藤田琴音: 2, 花海咲季: 2 }, coins: 40, fame: 1, stress: -3 });
  assert.equal(next.stats.Da, 4);
  assert.equal(next.stats.trust, 2);
  assert.equal(next.idolAffinity.花海咲季, 2);
  assert.equal(next.wallet.coins, 40);
  assert.equal(next.stats.stress, 7);
  const stressOnly = applyOutingRewards(state, { produced: { Da: 4 }, stress: -3 }, { includeSideParts: false });
  assert.equal(stressOnly.stats.Da, 0);
  assert.equal(stressOnly.stats.stress, 7);
});

test('解析选项和日志一句话；选项不足三个就不用', () => {
  assert.deepEqual(parseOutingChoices('<beat>x</beat>\n<choice><option>陪她</option><option>认真练</option><option>去买饮料</option></choice>'), ['陪她', '认真练', '去买饮料']);
  assert.deepEqual(parseOutingChoices('<choice><option>只有一个</option></choice>'), []);
  assert.equal(parseOutingSummary('<outing_summary>咲季和千奈在咖啡馆吵了一架又和好。</outing_summary>'), '咲季和千奈在咖啡馆吵了一架又和好。');
});

test('提示词：普通外出写平淡日常，支线写冲突和回扣，都带好坏剧情的说明', () => {
  const daily = buildOutingOpeningPrompt(createOuting(base), { background: 'bg', slotLabel: '午休' });
  assert.match(daily, /普通外出/);
  assert.match(daily, /不好的剧情/);
  assert.match(daily, /正好 3 个 <option>/);
  const side = buildOutingOpeningPrompt(createOuting({ ...base, mode: 'side', premise: '咲季想赢千奈' }), { background: 'bg', references: [{ text: '参考台词' }] });
  assert.match(side, /这次是支线/);
  assert.match(side, /咲季想赢千奈/);
  assert.match(side, /参考台词/);
  const turnOuting = { ...createOuting(base), scenes: ['第一段'], picks: [{ tone: 'care', text: '先听她说' }] };
  assert.match(buildOutingTurnPrompt(turnOuting, { background: 'bg' }), /先听她说/);
  const ending = buildOutingEndingPrompt({ ...turnOuting, scenes: ['一', '二'], picks: [{ tone: 'care', text: '先听她说' }, { tone: 'play', text: '去买饮料' }] }, { background: 'bg' });
  assert.match(ending, /outing_summary/);
  assert.doesNotMatch(ending, /正好 3 个 <option>/);
});

test('模板剧情是能播放的 Beat；存档跨日清掉外出事件', () => {
  for (const stage of ['opening', 'turn', 'ending']) {
    const script = buildOutingFallbackScene(createOuting(base), { background: '3d-adv-danceroom-00-00', stage });
    assert.equal(normalizeChatReply(script, { preserveBackground: true }).ok, true, stage);
  }
  const empty = buildOutingFallbackScene(createOuting({ ...base, people: [] }), { background: 'bg', stage: 'opening' });
  assert.equal(normalizeChatReply(empty, { preserveBackground: true }).ok, true);
  const state = { ...createSandboxState({ day: 2 }), outing: createOuting(base) };
  assert.equal(normalizeSandboxState(state).outing.locationId, 'dance_room');
  assert.equal(normalizeSandboxState({ ...state, day: 3 }).outing, null);
  assert.equal(normalizeOuting({ ...createOuting(base), stage: 'choice1', options: [] }, 2).stage, 'opening', '等选择却没有选项时重新写开头');
});
