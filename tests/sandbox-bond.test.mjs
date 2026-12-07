import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bondContextLine, bondHookView, bondJournalView, bondLevel, bondPerkValue, bondRankStatus, bondRanks, bondTrustCap, bondTrustCapped,
  buildBondEpisodePrompt, capBondTrust, extractBondMemory, markBondRankSeen, nextBondRank,
} from '../sandbox/sandbox-bond.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { evaluateMilestone } from '../sandbox/sandbox-calendar.js';
import { planTrainingSession, sessionTier } from '../sandbox/sandbox-growth.js';
import { buildFarewellPrompt } from '../sandbox/sandbox-day-bookends.js';

const idol = '藤田琴音';
const withTrust = (trust, extra = {}) => {
  const base = createSandboxState({ idolId: idol });
  return { ...base, day: 3, ...extra, stats: { ...base.stats, trust }, flags: { ...base.flags, bondSeen: [1], ...(extra.flags || {}) } };
};
const seeAll = (state, count) => bondRanks(idol).slice(0, count).reduce((next, rank) => markBondRankSeen(next, rank, { memory: `看完${rank.title}` }), state);

test('等级：第 1 话是 Lv.1，好感到门槛才能看下一话', () => {
  assert.equal(bondRanks(idol).length, 5);
  assert.deepEqual(bondRanks('不存在的偶像'), []);
  let state = withTrust(12);
  assert.equal(bondLevel(state), 1);
  assert.equal(nextBondRank(state).threshold, 20);
  assert.equal(bondRankStatus(state).status, 'need_trust');
  assert.equal(bondHookView(state), null, '好感不够时不提示');
  state = withTrust(20);
  assert.equal(bondRankStatus(state).status, 'ready');
  assert.equal(bondHookView(state).ready, true);
  state = markBondRankSeen(state, nextBondRank(state), { memory: '她确认了不会被放弃' });
  assert.equal(bondLevel(state), 2);
  assert.equal(nextBondRank(state).threshold, 40);
  assert.deepEqual(state.flags.bondSeen, [1, 2]);
});

test('好感停在门槛上：只拦往上涨，不扣旧存档', () => {
  const state = withTrust(20);
  assert.equal(bondTrustCap(state), 20);
  assert.equal(bondTrustCapped(state), true);
  assert.equal(capBondTrust({ ...state, stats: { ...state.stats, trust: 25 } }, 20).stats.trust, 20);
  assert.equal(capBondTrust({ ...state, stats: { ...state.stats, trust: 18 } }, 20).stats.trust, 18, '往下掉不拦');
  assert.equal(capBondTrust({ ...state, stats: { ...state.stats, trust: 55 } }, 55).stats.trust, 55, '旧存档已经超过的保持原样');
  assert.equal(capBondTrust({ ...state, stats: { ...state.stats, trust: 60 } }, 55).stats.trust, 55, '但也不再往上涨');
  const other = { ...createSandboxState({ idolId: '未配置偶像' }), stats: { ...state.stats, trust: 90 } };
  assert.equal(capBondTrust(other, 0).stats.trust, 90, '没有升级剧情数据的偶像不受影响');
  const seen = markBondRankSeen(state, nextBondRank(state));
  assert.equal(capBondTrust({ ...seen, stats: { ...seen.stats, trust: 30 } }, 20).stats.trust, 30, '看完以后可以继续涨');
});

test('有的话要等日程：期中考试之后、初次公演之后', () => {
  let state = seeAll(withTrust(80), 3);
  assert.equal(nextBondRank(state).threshold, 80);
  const waiting = bondRankStatus(state);
  assert.equal(waiting.status, 'need_condition');
  assert.match(waiting.reason, /期中考试之后/);
  assert.equal(bondHookView(state).ready, false, '好感够了但要等日程：提示但不能点');
  state = { ...state, calendar: { stage: 'stage1', records: { exam: { rank: 'A', score: 400 } } } };
  assert.equal(bondRankStatus(state).status, 'ready');
});

test('养成帮助：看完才生效，接到训练、休息、自行活动和公演', () => {
  let state = withTrust(100);
  assert.equal(bondPerkValue(state, 'tier'), 0);
  state = seeAll(state, 4);
  assert.ok(bondPerkValue(state, 'tier') > 0);
  assert.equal(bondPerkValue(state, 'rest'), 5);
  assert.equal(bondPerkValue(state, 'solo'), 1);
  assert.equal(bondPerkValue(state, 'debut'), 80);
  const tired = { ...state, stats: { ...state.stats, stamina: 40, stress: 20 } };
  assert.equal(sessionTier(tired, { key: 'k' }), sessionTier(tired, { key: 'k', bonus: 0 }));
  assert.equal(sessionTier(tired, { key: 'k', bonus: 1 }), 'smooth', '加成会让状态往好的一档走');
  assert.equal(planTrainingSession(tired, { kind: 'training', attribute: 'Da', seed: 's', tierBonus: 1 }).tier, 'smooth');
  const plain = evaluateMilestone('debut', state);
  const boosted = evaluateMilestone('debut', state, { bondBonus: 80 });
  assert.equal(boosted.score - plain.score, 80);
});

test('提示词：升级剧情带种子和关系变化；之后的对话和道别接上看过的话', () => {
  const state = withTrust(20);
  const rank = nextBondRank(state);
  const prompt = buildBondEpisodePrompt(state, rank, { aiContext: '【前端状态】测试\n好感度由前端统计。请判断增减\n在全部 beat 之后另起一行写 <relationship_update>{}</relationship_update>。', background: 'bg-dance', locationLabel: '舞蹈室' });
  assert.match(prompt, /好感度剧情第2话《不会撤回劝诱吧》/);
  assert.match(prompt, /Lv\.1 → Lv\.2/);
  assert.match(prompt, /【前端状态】测试/);
  assert.match(prompt, /【剧情种子】暴露短板/);
  assert.match(prompt, /【这一话之后】琴音对制作人的态度会变成/);
  assert.match(prompt, /<bond_memory>/);
  assert.doesNotMatch(prompt, /好感度由前端统计|写 <relationship_update>/, '升级剧情不让 AI 判断好感增减');
  assert.match(prompt, /background 固定为 bg-dance/);
  assert.doesNotMatch(prompt, /写一个 <choice>/);

  assert.equal(bondContextLine(state), '');
  const seen = markBondRankSeen(state, rank, { memory: '她第一次在你面前哭着练完' });
  const line = bondContextLine(seen);
  assert.match(line, /【羁绊 Lv\.2】/);
  assert.match(line, /第2话《不会撤回劝诱吧》（她第一次在你面前哭着练完）/);
  assert.match(line, /琴音现在对制作人的态度：她不再在你面前硬撑/);
  assert.match(buildFarewellPrompt(seen, { background: 'b' }), /【羁绊 Lv\.2】/);
});

test('拆出 bond_memory；日志一栏', () => {
  const { memory, script } = extractBondMemory('<beat speaker="藤田琴音"><display lang="zh">嗯</display></beat>\n<bond_memory>她确认了<b>不会</b>被放弃</bond_memory>');
  assert.equal(memory, '她确认了不会被放弃');
  assert.doesNotMatch(script, /bond_memory/);
  assert.equal(extractBondMemory('<beat></beat>').memory, '');

  const state = markBondRankSeen(withTrust(40), bondRanks(idol)[0], { day: 2, memory: '记忆一' });
  const view = bondJournalView(state);
  assert.equal(view.level, 2);
  assert.equal(view.capped, true);
  assert.deepEqual(view.ranks.map((rank) => rank.status), ['seen', 'ready', 'locked', 'locked', 'locked']);
  assert.equal(view.ranks[0].reason, '记忆一');
  assert.equal(view.ranks[0].day, 2);
  assert.match(view.ranks[3].reason, /好感 80 · 期中考试之后/);
});
