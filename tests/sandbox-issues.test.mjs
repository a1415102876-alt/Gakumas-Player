import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyIssueMarkers, applyIssueSignal, buildIssueFallbackScene, buildIssuePrompt, buildIssueRevealScenePrompt, buildIssueStageNote,
  dueFallbackReveal, issueBoard, issueDeadline, issueStage, normalizeIssues, parseIssueMarkers, refreshIssueUnlocks,
  resolvedIssueCount, revealCandidate, revealIssue, stripIssueMarkers, unlockIssuesByEvent,
} from '../sandbox/sandbox-issues.js';
import { IDOL_ISSUE_PACKS, issuePackFor } from '../sandbox/sandbox-idol-issues.js';
import { normalizeChatReply } from '../beat-chat.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { evaluateMilestone } from '../sandbox/sandbox-calendar.js';

const idol = '藤田琴音';
const base = (day = 1, extra = {}) => refreshIssueUnlocks({ idolId: idol, day, ...extra });

test('课题数据：每个课题都有解锁条件、四档状态和模板戏', () => {
  for (const issue of issuePackFor(idol)) {
    assert.ok(issue.unlock.day || issue.unlock.event, issue.id);
    for (const stage of ['revealed', 'improving', 'resolved', 'settled']) assert.ok(issue.states[stage], `${issue.id} ${stage}`);
    assert.ok(issue.fallbackScene.length >= 2, issue.id);
    assert.ok(issue.target >= 2);
  }
  assert.deepEqual(issuePackFor('未配置偶像'), []);
  assert.equal(Object.keys(IDOL_ISSUE_PACKS).length, 13);
});

test('按天解锁；第一次训练解锁透支身体，训练结束后就补戏', () => {
  const day1 = base(1);
  assert.equal(normalizeIssues(day1.issues, idol).items.confidence.status, 'unlocked');
  assert.equal(normalizeIssues(day1.issues, idol).items.overwork.status, 'locked');
  assert.equal(revealCandidate(day1).id, 'confidence');
  const trained = unlockIssuesByEvent(day1, 'training');
  assert.deepEqual(trained.unlocked.map((issue) => issue.id), ['overwork']);
  assert.equal(dueFallbackReveal(trained.state, { when: 'after_action', event: 'training' }).id, 'overwork');
  assert.equal(dueFallbackReveal(trained.state, { when: 'after_action', event: 'commission' }), null);
  // 当天已经暴露过一个，就不再补
  const revealed = revealIssue(trained.state, 'confidence');
  assert.equal(dueFallbackReveal(revealed, { when: 'after_action', event: 'training' }), null);
  assert.equal(revealCandidate(revealed), null, '一天最多一个新课题');
  assert.equal(revealCandidate({ ...revealed, day: 2 }).id, 'overwork');
});

test('时限：next_night 是下一个非休息日夜里；休息日不暴露', () => {
  const day1 = base(1);
  const confidence = issuePackFor(idol).find((issue) => issue.id === 'confidence');
  assert.equal(issueDeadline(confidence, normalizeIssues(day1.issues, idol).items.confidence), 2);
  assert.equal(dueFallbackReveal(day1, { when: 'night' }), null, '第 1 日夜里还没到时限');
  assert.equal(dueFallbackReveal({ ...day1, day: 2 }, { when: 'night' }).id, 'confidence');
  const day4 = base(4);
  const meaning = issuePackFor(idol).find((issue) => issue.id === 'meaning');
  assert.equal(issueDeadline(meaning, normalizeIssues(day4.issues, idol).items.meaning), 6, '第 5 日是休息日，跳过');
  assert.equal(revealCandidate(base(5)), null, '休息日不交新课题');
});

test('标记：只认交出去的那个课题；进展满了就解决', () => {
  const day1 = base(1);
  const markers = parseIssueMarkers('<beat speaker="x"><display lang="zh">嗯</display></beat>\n<issue_reveal id="money"/>\n<issue_reveal id="confidence"/>');
  assert.deepEqual(markers.reveals, ['money', 'confidence']);
  const wrong = applyIssueMarkers(day1, { reveals: ['money'], progress: [] }, { candidateId: 'confidence' });
  assert.equal(wrong.revealed, null);
  const right = applyIssueMarkers(day1, markers, { candidateId: 'confidence' });
  assert.equal(right.revealed.id, 'confidence');
  let state = right.state;
  for (let i = 0; i < 3; i += 1) {
    const result = applyIssueMarkers({ ...state, day: 2 + i }, parseIssueMarkers(`<issue_progress id="confidence">具体夸了她第 ${i} 次</issue_progress><issue_progress id="confidence">重复的</issue_progress>`));
    assert.equal(result.progressed.length, 1, '一轮最多一次');
    state = result.state;
    if (i < 2) assert.equal(result.resolved.length, 0);
    else assert.equal(result.resolved[0].id, 'confidence');
  }
  const item = normalizeIssues(state.issues, idol).items.confidence;
  assert.equal(item.status, 'resolved');
  assert.equal(item.resolvedDay, 4);
  assert.equal(issueStage(item, 4), 'resolved');
  assert.equal(issueStage(item, 6), 'settled');
  assert.equal(resolvedIssueCount(state), 1);
  assert.equal(stripIssueMarkers('a<issue_progress id="x">y</issue_progress>b<issue_reveal id="z"/>'), 'ab');
});

test('游戏行为算进展，但最多到差一步，一天一次', () => {
  let state = revealIssue(unlockIssuesByEvent(base(1), 'training').state, 'overwork');
  for (let day = 1; day <= 4; day += 1) {
    state = applyIssueSignal({ ...state, day }, 'rest').state;
    state = applyIssueSignal({ ...state, day }, 'rest').state;
  }
  const item = normalizeIssues(state.issues, idol).items.overwork;
  assert.equal(item.progress, 2, '目标 3，信号最多算到 2');
  assert.equal(item.status, 'revealed');
  assert.match(item.notes[0].text, /第 1 日这一天没有安排训练/);
  assert.equal(applyIssueSignal(state, 'training_vo').progressed.length, 0, '唱歌课题还没暴露');
});

test('提示词：状态分档、可以流露的课题和标记说明；不在场时不给标记', () => {
  let state = revealIssue(base(2), 'confidence');
  state = applyIssueMarkers(state, { reveals: [], progress: [{ id: 'confidence', note: '指出她今天的舞步比昨天稳' }] }).state;
  state = unlockIssuesByEvent({ ...state, day: 3 }, 'training').state;
  const prompt = buildIssuePrompt(state);
  assert.match(prompt, /【琴音现在的状态】/);
  assert.match(prompt, /不相信自己（在好转，进展 1\/3）：她还是会自我怀疑/);
  assert.match(prompt, /制作人做过：第 2 日指出她今天的舞步比昨天稳/);
  assert.match(prompt, /【这一次可以流露的问题】透支身体/);
  assert.match(prompt, /<issue_reveal id="overwork"\/>/);
  assert.match(prompt, /<issue_progress id="课题id">/);
  assert.match(prompt, /confidence=不相信自己/);
  const absent = buildIssuePrompt(state, { present: false });
  assert.doesNotMatch(absent, /issue_reveal|issue_progress/);
  assert.equal(buildIssuePrompt({ idolId: '花海咲季', day: 3 }), '');
  assert.match(buildIssueStageNote(state), /还没解决的问题（会在登台前后露出来）：不相信自己/);
});

test('补戏：提示词只写这个问题；模板戏是能播的 Beat', () => {
  const state = unlockIssuesByEvent(base(1), 'training').state;
  const prompt = buildIssueRevealScenePrompt(state, 'overwork', { when: 'after_action', background: 'bg-1' });
  assert.match(prompt, /刚刚结束训练/);
  assert.match(prompt, /透支身体/);
  assert.match(prompt, /background 固定为 bg-1/);
  assert.doesNotMatch(prompt, /<issue_reveal/);
  for (const issue of issuePackFor(idol)) {
    const script = buildIssueFallbackScene(state, issue.id, { background: '3d-adv-classroom-00-00-noon' });
    assert.equal(normalizeChatReply(script, { preserveBackground: true }).ok, true, issue.id);
  }
  assert.equal(issueBoard(state).hiddenCount, 6);
});

test('AI 上下文接上课题；担当不在场时不给标记；解决的课题给公演加分', () => {
  const state = revealIssue(refreshIssueUnlocks({ ...createSandboxState({ idolId: idol }), day: 2 }), 'confidence');
  const unlocked = unlockIssuesByEvent(state, 'commission').state;
  const context = buildSandboxAiContext({ ...unlocked, day: 3 });
  assert.match(context, /【琴音现在的状态】/);
  assert.match(context, /不相信自己（问题还很明显）/);
  assert.match(context, /【这一次可以流露的问题】被钱追着跑/);
  const solo = buildSandboxAiContext({ ...unlocked, day: 3 }, { soloAction: true });
  assert.doesNotMatch(solo, /issue_reveal|issue_progress/);
  const stats = { Vo: 100, Da: 100, Vi: 100 };
  assert.equal(evaluateMilestone('debut', { idolId: idol, stats }, { resolvedIssues: 3 }).score - evaluateMilestone('debut', { idolId: idol, stats }).score, 180);
});
