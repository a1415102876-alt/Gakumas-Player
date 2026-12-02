import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bookendFallbackScene, buildFarewellLinePrompt, buildFarewellPrompt, buildGreetingLinePrompt, buildGreetingPrompt, cleanLineText, dayHighlights,
  farewellDone, farewellFallback, greetingFallback, greetingPending, markFarewell, markGreeted, markGreetingPending, normalizeBookends, spokenText,
} from '../sandbox/sandbox-day-bookends.js';
import { applyTrainingGrowth, planTrainingSession, setGrowthNote } from '../sandbox/sandbox-growth.js';
import { refreshIssueUnlocks } from '../sandbox/sandbox-issues.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { normalizeChatReply } from '../beat-chat.js';

const idol = '藤田琴音';
const fresh = (day = 2, extra = {}) => refreshIssueUnlocks({ ...createSandboxState({ idolId: idol }), day, ...extra });

function trained(state, kind = 'lesson', attribute = 'Vo', note = '') {
  const session = planTrainingSession(state, { kind, attribute, seed: 't', slotIndex: 0 });
  const applied = applyTrainingGrowth(state, session, { slotIndex: 0, gains: 'Vo+65' });
  return note ? setGrowthNote(applied.state, applied.entry.id, note) : applied.state;
}

test('存档：道别每天一次，问候只在第 2 日以后、当天还没播时等着', () => {
  const state = fresh(3);
  assert.deepEqual(normalizeBookends(undefined), { greetDay: 0, greeted: false, greetingText: '', farewellDay: 0, farewellText: '' });
  assert.equal(farewellDone(state, 3), false);
  const said = markFarewell(state, 3, '晚安，制作人！');
  assert.equal(farewellDone(said, 3), true);
  assert.equal(farewellDone(said, 4), false);
  assert.equal(normalizeBookends(said.bookends).farewellText, '晚安，制作人！');

  const next = markGreetingPending({ ...said, day: 4 }, 4);
  assert.equal(greetingPending(next), true);
  assert.equal(normalizeBookends(next.bookends).farewellText, '晚安，制作人！', '等问候时不会丢掉昨晚的话');
  assert.equal(greetingPending(markGreeted(next, 4, '早上好！')), false);
  assert.equal(greetingPending({ ...next, day: 5 }), false, '换了一天就不再补播');
  assert.equal(greetingPending(markGreetingPending(fresh(1), 1)), false, '第 1 日由开场代替');
});

test('一天里值得一提的事：时段行动、训练成长和日程', () => {
  let state = fresh(6);
  state = { ...state, slotDay: { ...state.slotDay, day: 6, log: [{ action: 'training', label: 'Vo公开课', slotIndex: 0 }, { action: 'explore', label: '邀约：同期的挑战书', slotIndex: 2 }] } };
  state = trained(state, 'lesson', 'Vo', '吸气时肚子先鼓起来');
  const lines = dayHighlights(state, 6);
  assert.match(lines.join('\n'), /做过的事：Vo公开课、邀约：同期的挑战书/);
  assert.match(lines.join('\n'), /学到了「稳住气息」：吸气时肚子先鼓起来/);
  assert.match(lines.join('\n'), /今天是期中考试/);
  assert.deepEqual(dayHighlights(fresh(3), 3), []);
});

test('道别的提示词接上当天的事，LINE 版只要正文', () => {
  let state = fresh(4);
  state = trained(state, 'lesson', 'Vo', '吸气时肚子先鼓起来');
  const prompt = buildFarewellPrompt(state, { background: '3d-adv-classroom-00-00-noon', locationLabel: '家·教室' });
  assert.match(prompt, /第 4 日结束时的道别/);
  assert.match(prompt, /【第 4 日发生的事】/);
  assert.match(prompt, /吸气时肚子先鼓起来/);
  assert.match(prompt, /写 1 到 3 个 <beat>/);
  assert.match(prompt, /background 固定为 3d-adv-classroom-00-00-noon/);
  assert.doesNotMatch(prompt, /<option>/);
  const line = buildFarewellLinePrompt(state, 4);
  assert.match(line, /只输出这条 LINE 的正文/);
  assert.doesNotMatch(line, /<beat/);
  assert.match(farewellFallback(state, 4).zh, /稳住气息/);
  assert.doesNotMatch(farewellFallback(fresh(4), 4).zh, /「/);
});

test('问候的提示词接上昨天的记忆、昨晚的道别和最近的训练', () => {
  let state = fresh(3, { dayMemories: [{ day: 2, text: '琴音第一次在声乐课上撑完了十六拍。' }] });
  state = trained({ ...state, day: 2 }, 'lesson', 'Vo', '吸气时肚子先鼓起来');
  state = markGreetingPending(markFarewell({ ...state, day: 3 }, 2, '明天我要第一个到！'), 3);
  const prompt = buildGreetingPrompt(state, { background: 'b', locationLabel: '家·教室' });
  assert.match(prompt, /第 3 日早上的问候/);
  assert.match(prompt, /【昨天（第 2 日）】琴音第一次在声乐课上撑完了十六拍/);
  assert.match(prompt, /【昨晚分别时】琴音说：「明天我要第一个到！」/);
  assert.match(prompt, /【最近的训练】/);
  assert.match(buildGreetingLinePrompt(state), /早上给制作人发一条 LINE/);
  assert.match(greetingFallback(state).zh, /稳住气息/);
  assert.match(greetingFallback(fresh(5)).zh, /期中考试/, '考试快到时提一句');
  assert.match(greetingFallback(fresh(6)).zh, /今天就是期中考试/);
});

test('模板戏能播；记下她说的话；LINE 正文去掉引号和标签', () => {
  const state = fresh(3);
  const scene = bookendFallbackScene(state, greetingFallback(state), { background: '3d-adv-classroom-00-00-noon' });
  assert.ok(normalizeChatReply(scene, { preserveBackground: true }).ok);
  assert.equal(spokenText(scene, idol), '早上好，制作人！今天也请多指教！');
  const mixed = '<beat speaker="旁白" cue="idle"><display lang="zh">清晨。</display></beat><beat speaker="藤田琴音" cue="说话"><display lang="zh">早！</display></beat><beat speaker="藤田琴音"><display lang="zh">今天也加油&amp;冲！</display></beat>';
  assert.equal(spokenText(mixed, idol), '早！ 今天也加油&冲！');
  assert.equal(cleanLineText('「晚安啦，制作人🌙」'), '晚安啦，制作人🌙');
  assert.equal(cleanLineText('<b>好</b>的'), '好的');
  assert.equal(cleanLineText('   ', '晚安！'), '晚安！');
});
