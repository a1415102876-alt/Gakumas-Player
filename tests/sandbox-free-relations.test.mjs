import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWorldDelta,
  buildFreeSandboxContext,
  createFreeSandboxState,
  sleepToNextDay,
  writeFreeSandboxSave,
} from '../sandbox/sandbox-free-core.js';
import {
  getRelation,
  listRelationsForGraph,
  relationKey,
} from '../sandbox/sandbox-free-relations.js';

test('canon idol relations initialize, persist, and update via world_delta relation_deltas', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  const syngUp = getRelation(state, '月村手毬', '秦谷美铃');
  assert.ok(syngUp);
  assert.equal(syngUp.tag, '藏着心结的旧组合搭档');
  assert.ok(syngUp.tension >= 70);

  // Player mediates & brings Misuzu and Kotone closer via <world_delta> relation_deltas
  state = applyWorldDelta(state, {
    time_cost_mins: 10,
    relation_deltas: [
      { pair: ['秦谷美铃', '藤田琴音'], affinity: 12, tension: 0, tag: '互相分享省钱与午睡心得的好友', note: '在制作人教室聊得非常投机' },
      { pair: ['月村手毬', '秦谷美铃'], affinity: 6, tension: -12, tag: '开始重新对话的旧搭档', note: '制作人从中搭桥让两人说开了心结' },
    ],
  });
  state = writeFreeSandboxSave(state);

  const mk = getRelation(state, 'hmsz', 'fktn');
  assert.equal(mk.affinity, 22);
  assert.equal(mk.tag, '互相分享省钱与午睡心得的好友');
  assert.ok(mk.history.includes('在制作人教室聊得非常投机'));

  const tm = getRelation(state, 'ttmr', 'hmsz');
  assert.equal(tm.tag, '开始重新对话的旧搭档');
  assert.equal(tm.tension, syngUp.tension - 12);

  const graph = listRelationsForGraph(state);
  assert.equal(graph.nodes.length, 13);
  assert.ok(graph.edges.some((e) => e.key === relationKey('hmsz', 'fktn')));
});

test('buildFreeSandboxContext injects pairwise relations ONLY for present idols', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  state = { ...state, currentLocationId: 'home_classroom' };
  const l1TwoHere = () => ({
    hmsz: { locationId: 'home_classroom', activity: '在教室小憩' },
    fktn: { locationId: 'home_classroom', activity: '在教室整理笔记' },
    hski: { locationId: 'dance_room', activity: '在舞蹈室训练' },
    hume: { locationId: 'dance_room', activity: '在舞蹈室训练' },
  });

  const ctx = buildFreeSandboxContext(state, { l1Resolver: l1TwoHere });
  const relSection = ctx.split('【在场偶像之间的关系网')[1]?.split('【自由沙盒状态增量协议')[0] || '';
  assert.ok(relSection.includes('藤田琴音'));
  assert.ok(relSection.includes('秦谷美铃'));
  // Off-screen Hanami sisters must NOT be dumped into the present relation block
  assert.ok(!relSection.includes('花海咲季'));
  assert.ok(!relSection.includes('花海佑芽'));
});

test('sleepToNextDay rolls gentle daily relation micro-events (<= ±2) without overwriting canon tags', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  const beforeTags = Object.fromEntries(Object.entries(state.relations).map(([k, v]) => [k, v.tag]));
  const beforeAff = Object.fromEntries(Object.entries(state.relations).map(([k, v]) => [k, v.affinity]));
  const beforeTen = Object.fromEntries(Object.entries(state.relations).map(([k, v]) => [k, v.tension]));

  state = sleepToNextDay(state);
  state = writeFreeSandboxSave(state);

  assert.ok(state.dailyRelationNews.length >= 1 && state.dailyRelationNews.length <= 2);
  for (const news of state.dailyRelationNews) {
    assert.ok(Math.abs(news.dAff) <= 2);
    assert.ok(Math.abs(news.dTen) <= 2);
    assert.equal(state.relations[news.key].tag, beforeTags[news.key]);
    assert.ok(Math.abs(state.relations[news.key].affinity - beforeAff[news.key]) <= 2);
    assert.ok(Math.abs(state.relations[news.key].tension - beforeTen[news.key]) <= 2);
  }
});
