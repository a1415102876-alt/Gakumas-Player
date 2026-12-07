import test from 'node:test';
import assert from 'node:assert/strict';
import { GROWTH_TRACKS, ISSUE_TRAINING_LINKS, PRACTICE_METHODS, SESSION_TIERS } from '../sandbox/sandbox-growth-catalog.js';
import {
  applyTrainingGrowth, buildTrainingFallbackScene, buildTrainingScenePrompt, extractGrowthNote, growthCardView, growthContextLine,
  growthJournalView, growthStageLine, normalizeGrowth, planTrainingSession, sessionTier, setGrowthNote, trackView, trainingObstacle,
} from '../sandbox/sandbox-growth.js';
import { IDOL_ISSUE_PACKS, issuePackFor } from '../sandbox/sandbox-idol-issues.js';
import { refreshIssueUnlocks, revealIssue, unlockIssuesByEvent } from '../sandbox/sandbox-issues.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import { normalizeChatReply } from '../beat-chat.js';

const idol = '藤田琴音';
const fresh = (day = 2, extra = {}) => refreshIssueUnlocks({ ...createSandboxState({ idolId: idol }), day, ...extra });

/** 按顺序练几次，返回最后的 state 和每次的 session。 */
function train(state, steps) {
  const sessions = [];
  let next = state;
  steps.forEach(([kind, attribute], index) => {
    const session = planTrainingSession(next, { kind, attribute, seed: 't', slotIndex: index });
    sessions.push(session);
    next = applyTrainingGrowth(next, session, { slotIndex: index, gains: `${attribute}+30` }).state;
  });
  return { state: next, sessions };
}

test('成长线目录：每条线 6 个点，字段齐全，模板台词能播', () => {
  const ids = new Set();
  for (const [attribute, points] of Object.entries(GROWTH_TRACKS)) {
    assert.equal(points.length, 6, attribute);
    assert.ok(PRACTICE_METHODS[attribute].length >= 4, attribute);
    for (const point of points) {
      assert.ok(!ids.has(point.id), `重复的 id ${point.id}`);
      ids.add(point.id);
      for (const key of ['title', 'learn', 'practice', 'sign']) assert.ok(point[key], `${point.id}.${key}`);
      for (const step of ['learn', 'master']) {
        assert.ok(point.fallback[step].length >= 2, `${point.id} ${step}`);
        for (const row of point.fallback[step]) {
          assert.ok(['idol', 'narrator', 'producer'].includes(row.who), point.id);
          if (row.who === 'idol') assert.ok(row.ja, `${point.id} 缺日语`);
        }
      }
    }
  }
  const issueIds = new Set(Object.values(IDOL_ISSUE_PACKS).flat().map((issue) => issue.id));
  for (const id of Object.keys(ISSUE_TRAINING_LINKS)) assert.ok(issueIds.has(id), `课题 ${id} 不存在`);
  assert.deepEqual(Object.keys(SESSION_TIERS).sort(), ['smooth', 'steady', 'struggle']);
});

test('上课学新点，训练把学到的练熟；没学过时训练自己摸索，全部练熟后精修', () => {
  const start = fresh();
  const first = planTrainingSession(start, { kind: 'lesson', attribute: 'Vo', seed: 't' });
  assert.equal(first.step, 'learn');
  assert.equal(first.pointId, 'vo_breath');
  assert.equal(first.firstTime, true);
  assert.equal(first.callback, null);

  const selfStudy = planTrainingSession(start, { kind: 'training', attribute: 'Da', seed: 't' });
  assert.equal(selfStudy.step, 'self_learn');
  assert.equal(selfStudy.pointId, 'da_rhythm');

  const { state, sessions } = train(start, [['lesson', 'Vo'], ['lesson', 'Vo'], ['training', 'Vo']]);
  assert.deepEqual(sessions.map((s) => `${s.step}:${s.pointId}`), ['learn:vo_breath', 'learn:vo_long', 'master:vo_breath']);
  assert.equal(normalizeGrowth(state.growth).tracks.Vo.vo_breath, 'mastered');
  assert.equal(normalizeGrowth(state.growth).tracks.Vo.vo_long, 'learned');
  assert.deepEqual(trackView(state, 'Vo').map((p) => p.status), ['mastered', 'learned', 'locked', 'locked', 'locked', 'locked']);

  // 学完 6 个点后，上课也会帮她练熟；全部练熟后进入精修。
  const all = train(start, [...Array(6)].map(() => ['lesson', 'Vi']));
  const afterLessons = planTrainingSession(all.state, { kind: 'lesson', attribute: 'Vi', seed: 't' });
  assert.equal(afterLessons.step, 'master');
  const done = train(all.state, [...Array(6)].map(() => ['training', 'Vi']));
  const refine = planTrainingSession(done.state, { kind: 'training', attribute: 'Vi', seed: 't' });
  assert.equal(refine.step, 'refine');
  assert.equal(refine.pointId, '');
  // 练熟的点不会被"学到"降级。
  const relearn = applyTrainingGrowth(done.state, { ...refine, step: 'learn', pointId: 'vi_smile' }).state;
  assert.equal(normalizeGrowth(relearn.growth).tracks.Vi.vi_smile, 'mastered');
});

test('每次都接上上一次：上次的收获、记录和最近摘要进入下一次的提示词', () => {
  const start = fresh();
  const lesson = planTrainingSession(start, { kind: 'lesson', attribute: 'Vo', seed: 't', slotIndex: 0 });
  const applied = applyTrainingGrowth(start, lesson, { slotIndex: 0, gains: 'Vo+65' });
  const noted = setGrowthNote(applied.state, applied.entry.id, '唱长句前先把气沉到小腹，句尾不再断');
  const next = planTrainingSession(noted, { kind: 'training', attribute: 'Vo', seed: 't', slotIndex: 1 });
  assert.equal(next.callback.title, '稳住气息');
  assert.equal(next.callback.note, '唱长句前先把气沉到小腹，句尾不再断');
  assert.equal(next.sessionNumber, 2);
  const prompt = buildTrainingScenePrompt(noted, next, { background: '3d-adv-vocalroom-00-00-noon', slotLabel: '上午', locationLabel: '声乐练习室' });
  assert.match(prompt, /【上次的收获】/);
  assert.match(prompt, /句尾不再断/);
  assert.match(prompt, /把之前学到的「稳住气息」练熟/);
  assert.match(prompt, /【最近的训练记录】/);
  assert.match(prompt, /<growth>/);
  assert.match(prompt, /background 固定为 3d-adv-vocalroom-00-00-noon/);
  assert.doesNotMatch(prompt, /<option>/);

  const firstPrompt = buildTrainingScenePrompt(start, lesson, { background: 'x' });
  assert.match(firstPrompt, /【第一次声乐训练】/);
  assert.match(firstPrompt, /声乐老师教新的东西：「稳住气息」/);
  assert.match(firstPrompt, /一开口就会紧张地憋气/, '琴音特有的难处写进提示词');
});

test('同一个时段重来结果不变；练法不和上一次重复；状态跟着体力和压力走', () => {
  const start = fresh();
  const a = planTrainingSession(start, { kind: 'training', attribute: 'Da', seed: 's1', slotIndex: 2 });
  const b = planTrainingSession(start, { kind: 'training', attribute: 'Da', seed: 's1', slotIndex: 2 });
  assert.deepEqual(a, b);

  let state = start;
  let lastMethod = '';
  for (let i = 0; i < 8; i += 1) {
    const session = planTrainingSession(state, { kind: 'training', attribute: 'Da', seed: 'm', slotIndex: i });
    assert.notEqual(session.method, lastMethod);
    lastMethod = session.method;
    state = applyTrainingGrowth(state, session).state;
  }

  const tired = { ...start, stats: { ...start.stats, stamina: 10, stress: 80 } };
  const rested = { ...start, stats: { ...start.stats, stamina: 100, stress: 0 } };
  for (let i = 0; i < 10; i += 1) {
    assert.equal(sessionTier(tired, { key: `k${i}` }), 'struggle');
    assert.equal(sessionTier(rested, { key: `k${i}` }), 'smooth');
  }
});

test('课题卡在相关的训练上；刚解决的课题演成迈过去', () => {
  let state = fresh(7);
  state = unlockIssuesByEvent(state, 'exam').state;
  state = revealIssue(state, 'singing');
  const vo = trainingObstacle(state, 'Vo', 'x');
  assert.ok(vo, 'Vo 训练会被课题卡住');
  const voPrompt = buildTrainingScenePrompt(state, planTrainingSession(state, { kind: 'lesson', attribute: 'Vo', seed: 'x' }), { background: 'b' });
  assert.match(voPrompt, /【今天的阻碍】|【今天的转变】/);
  // 唱歌的心病不会卡在舞蹈上（舞蹈只会被和舞蹈有关的课题卡住）。
  const daRows = issuePackFor(idol).filter((issue) => (ISSUE_TRAINING_LINKS[issue.id] || ['Vo', 'Da', 'Vi']).includes('Da')).map((issue) => issue.id);
  const da = trainingObstacle(state, 'Da', 'x');
  if (da) assert.ok(daRows.includes(da.id));
  assert.notEqual(da?.id, 'singing');

  const items = { ...state.issues.items, singing: { ...state.issues.items.singing, status: 'resolved', resolvedDay: 7 } };
  const solved = { ...state, issues: { ...state.issues, items } };
  const onlySinging = { ...solved, issues: { ...solved.issues, items: Object.fromEntries(Object.entries(items).map(([id, item]) => [id, id === 'singing' ? item : { ...item, status: 'locked' }])) } };
  const turned = trainingObstacle(onlySinging, 'Vo', 'x');
  assert.equal(turned.id, 'singing');
  assert.equal(turned.resolved, true);
});

test('AI 回复里的 <growth> 被取出，剩下的剧本能正常解析；模板戏能播', () => {
  const raw = '<beat speaker="藤田琴音" cue="说话" face="高兴" look="camera" position="center" background="b" shot="medium"><display lang="zh">做到了！</display><tts lang="ja">できた！</tts></beat>\n<growth>吸气时肚子先鼓起来，肩膀不再耸</growth>';
  const { note, script } = extractGrowthNote(raw);
  assert.equal(note, '吸气时肚子先鼓起来，肩膀不再耸');
  assert.doesNotMatch(script, /growth/);
  assert.ok(normalizeChatReply(script, { preserveBackground: true }).ok);
  assert.equal(extractGrowthNote('<beat></beat>').note, '');

  const state = fresh();
  for (const [kind, attribute] of [['lesson', 'Vo'], ['training', 'Da'], ['lesson', 'Vi']]) {
    const session = planTrainingSession(state, { kind, attribute, seed: 'f' });
    const fallback = buildTrainingFallbackScene(state, session, { background: '3d-adv-classroom-00-00-noon', extraLines: [{ who: 'narrator', zh: '附带的事。' }] });
    assert.ok(normalizeChatReply(fallback, { preserveBackground: true }).ok, `${kind} ${attribute}`);
    assert.doesNotMatch(fallback, /\{idol\}/);
    assert.match(fallback, /附带的事/);
    const absent = buildTrainingFallbackScene(state, session, { background: 'b', present: false });
    assert.doesNotMatch(absent, /speaker="藤田琴音"/);
  }
});

test('成长卡、手账、考试公演和闲聊都能看到成长', () => {
  const start = fresh(4);
  const { state, sessions } = train(start, [['lesson', 'Vo'], ['training', 'Vo'], ['lesson', 'Da']]);
  const card = growthCardView(sessions[1], { id: 2 }, { Vo: 30, Da: 3, Vi: 0, stress: 2 });
  assert.equal(card.stepLabel, '练熟了');
  assert.equal(card.title, '稳住气息');
  assert.equal(card.gains, 'Vo +30 · Da +3');

  const journal = growthJournalView(state);
  assert.equal(journal.tracks.length, 3);
  assert.equal(journal.tracks[0].mastered, 1);
  assert.equal(journal.tracks[1].learned, 1);
  assert.equal(journal.recent.length, 3);
  assert.equal(journal.recent[0].attribute, 'Da', '最新的在最前面');

  const stage = growthStageLine(state);
  assert.match(stage, /已经练熟.*稳住气息/);
  assert.match(stage, /学到了但还没练熟.*踩准节拍/);
  assert.equal(growthStageLine(start), '');

  assert.match(growthContextLine(state), /【最近的训练】/);
  assert.match(buildSandboxAiContext(state, { locationLabel: '家·教室' }), /【最近的训练】/);
});

test('旧存档没有 growth 也能读；坏数据被清掉', () => {
  const empty = normalizeGrowth(undefined);
  assert.deepEqual(empty.tracks, { Vo: {}, Da: {}, Vi: {} });
  assert.deepEqual(empty.log, []);
  const messy = normalizeGrowth({ tracks: { Vo: { vo_breath: 'mastered', nope: 'learned', vo_long: 'weird' } }, log: [null, { id: 5, attribute: 'Xx', step: 'zzz', note: 'a' }], seq: 2 });
  assert.deepEqual(messy.tracks.Vo, { vo_breath: 'mastered' });
  assert.equal(messy.log.length, 1);
  assert.equal(messy.log[0].attribute, 'Vo');
  assert.equal(messy.log[0].step, 'refine');
  assert.equal(messy.seq, 5);
});
