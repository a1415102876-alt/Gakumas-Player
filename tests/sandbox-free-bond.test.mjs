import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildFreeBondEpisodePrompt,
  extractFreeBondMemory,
  freeBondCap,
  freeBondContextLine,
  freeBondJournal,
  freeBondLevel,
  freeBondPerkValue,
  freeBondStatus,
  legacyBondSeen,
  markFreeBondSeenEntry,
  normalizeFreeBond,
} from '../sandbox/sandbox-free-bond.js';
import {
  applyBondChange,
  buildFreeSandboxContext,
  createFreeSandboxState,
  normalizeFreeSandboxState,
  performLocationActivity,
  sleepToNextDay,
} from '../sandbox/sandbox-free-core.js';
import { ensureBondBreakthroughQuests, resolveQuestEarly } from '../sandbox/sandbox-free-quests.js';

const kotone = (over = {}) => ({ idolId: 'fktn', name: '藤田琴音', short: '琴音', isProduced: true, bond: 0, bondSeen: [], bondLog: [], affection: 30, stats: { Vo: 40, Da: 50, Vi: 60 }, relationTags: [], memoryHooks: [], ...over });

test('羁绊剧情按育成模式的五话走：上限停在下一话门槛，看完才升级', () => {
  const entry = kotone();
  assert.equal(freeBondLevel(entry), 1);
  assert.equal(freeBondCap(entry), 20);
  assert.equal(freeBondStatus(entry).status, 'need_bond');
  const ready = freeBondStatus({ ...entry, bond: 20 });
  assert.equal(ready.ready, true);
  assert.equal(ready.rank.title, '不会撤回劝诱吧');

  const seen = markFreeBondSeenEntry({ ...entry, bond: 20 }, ready.rank, { day: 3, memory: '她问你会不会后悔' });
  assert.deepEqual(seen.bondSeen, [2]);
  assert.equal(freeBondLevel(seen), 2);
  assert.equal(seen.bondCap, 40);
  assert.ok(seen.relationTags.includes('相互试探'));
  assert.ok(seen.memoryHooks.at(-1).includes('不会撤回劝诱吧'));
  assert.equal(freeBondPerkValue(seen, 'tier'), 4, 'first episode unlocks the training perk');

  // The attitude after the episode goes into every later prompt.
  const line = freeBondContextLine(seen);
  assert.match(line, /羁绊 Lv\.2/);
  assert.match(line, /《不会撤回劝诱吧》（她问你会不会后悔）/);
  assert.match(line, /她现在对制作人的态度：她不再在你面前硬撑/);
  assert.equal(freeBondContextLine(entry), '');
});

test('最后一话要等初次公演之后', () => {
  const four = [2, 3, 4, 5];
  const entry = kotone({ bond: 100, bondSeen: four });
  assert.equal(freeBondStatus(entry).status, 'need_condition');
  assert.match(freeBondStatus(entry).reason, /初次公演之后/);
  assert.equal(freeBondStatus({ ...entry, firstLiveCleared: true }).ready, true);
  assert.equal(freeBondCap({ ...entry, bondSeen: [2, 3, 4, 5, 6] }), 100);
});

test('旧存档的 bondCap 换算成看过的话', () => {
  assert.deepEqual(legacyBondSeen('藤田琴音', 20), []);
  assert.deepEqual(legacyBondSeen('藤田琴音', 45), [2]);
  assert.deepEqual(legacyBondSeen('藤田琴音', 70), [2, 3]);
  assert.deepEqual(normalizeFreeBond('藤田琴音', { bondCap: 45 }), { bondSeen: [2], bondLog: [], bondCap: 40 });
  const saved = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  const raw = JSON.parse(JSON.stringify(saved));
  delete raw.roster.fktn.bondSeen;
  raw.roster.fktn.bondCap = 70;
  raw.roster.fktn.unlockedCap = 70;
  const loaded = normalizeFreeSandboxState(raw);
  assert.deepEqual(loaded.roster.fktn.bondSeen, [2, 3]);
  assert.equal(loaded.roster.fktn.bondCap, 60);
});

test('羁绊邀约：到了门槛才出现，闲聊里不能结束它，看过的话的邀约会被清掉', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  state = applyBondChange(state, 'fktn', 30);
  assert.equal(state.roster.fktn.bond, 20);
  const enq = ensureBondBreakthroughQuests(state);
  state = enq.state;
  assert.equal(enq.created[0].id, 'bond_fktn_rank_2');
  assert.equal(enq.created[0].steps[0].trigger.locationId, 'dance_room');
  assert.equal(resolveQuestEarly(state, enq.created[0].title).completed, false, 'chat cannot resolve a bond episode');

  // Watched elsewhere (e.g. an old save): the invitation goes away.
  state = { ...state, roster: { ...state.roster, fktn: markFreeBondSeenEntry(state.roster.fktn, enq.created[0] && { id: 2, title: '不会撤回劝诱吧', stage: '相互试探', relation: 'x' }) } };
  assert.ok(state.worldOverrides.schedules.some((s) => s.id.startsWith('q-l2-bond_fktn_rank_2-')));
  const after = ensureBondBreakthroughQuests(state);
  assert.equal(after.state.quests.some((q) => q.id === 'bond_fktn_rank_2'), false);
  assert.equal(after.state.worldOverrides.schedules.some((s) => s.id.startsWith('q-l2-bond_fktn_rank_2-')), false, 'her waiting schedule goes too');
});

test('对话上下文写入她现在的态度，等着的羁绊剧情不让闲聊提前演完', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  state = applyBondChange(state, 'fktn', 30);
  state = ensureBondBreakthroughQuests(state).state;
  state = { ...state, currentLocationId: 'dance_room', clockMinutes: 10 * 60, companions: [{ idolId: 'fktn' }] };
  const context = buildFreeSandboxContext(state);
  assert.match(context, /羁绊剧情《不会撤回劝诱吧》还没演/);
  assert.doesNotMatch(context, /quest_resolve": \["羁绊/);
  const watched = { ...state, roster: { ...state.roster, fktn: { ...state.roster.fktn, bondSeen: [2], bondLog: [{ id: 2, day: 1, title: '不会撤回劝诱吧', memory: '约好不放弃' }] } } };
  assert.match(buildFreeSandboxContext(watched), /她现在对制作人的态度：她不再在你面前硬撑/);
});

test('养成帮助在自由沙盒里生效：特训、休息、夜里自练', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  state = { ...state, currentLocationId: 'vocal_room', companions: [{ idolId: 'fktn' }], energy: 100, coins: 1000 };
  const base = performLocationActivity(state, 'train_Vo', { presentIdolIds: ['fktn'] });
  const withPerk = performLocationActivity({ ...state, roster: { ...state.roster, fktn: { ...state.roster.fktn, bondSeen: [2] } } }, 'train_Vo', { presentIdolIds: ['fktn'] });
  assert.equal(withPerk.state.roster.fktn.stats.Vo - base.state.roster.fktn.stats.Vo, 4);

  const tired = { ...state, energy: 10, roster: { ...state.roster, fktn: { ...state.roster.fktn, bondSeen: [2, 3] } } };
  assert.equal(performLocationActivity(tired, 'rest_meal').state.energy, 10 + 35 + 5);

  const solo = { ...state, roster: { ...state.roster, fktn: { ...state.roster.fktn, bondSeen: [2, 3, 4], stats: { Vo: 10, Da: 50, Vi: 60 } } } };
  assert.equal(sleepToNextDay(solo).roster.fktn.stats.Vo, 12);
});

test('羁绊剧情提示词：从旧距离感演到新关系，带回忆，最后留一句记忆', () => {
  const entry = kotone({ bond: 40, bondSeen: [2] });
  const rank = freeBondStatus(entry).rank;
  const prompt = buildFreeBondEpisodePrompt({ entry, rank, background: 'bg', placeLabel: '制作人科教室', clockText: '17:00', producerName: '小林', recent: '- 一起去过游乐园' });
  assert.match(prompt, /第3话《不许偷偷打工》（羁绊 Lv\.2 → Lv\.3）/);
  assert.match(prompt, /【这一话之前】她对制作人的态度：她不再在你面前硬撑/);
  assert.match(prompt, /【这一话之后】她对制作人的态度会变成：她开始接受你的照顾/);
  assert.match(prompt, /一起去过游乐园/);
  assert.match(prompt, /12 到 20 个 <beat>/);
  assert.match(prompt, /<bond_memory>/);
  assert.deepEqual(extractFreeBondMemory('<beat>a</beat>\n<bond_memory>她答应先休息</bond_memory>'), { memory: '她答应先休息', script: '<beat>a</beat>' });
});

test('名录里的羁绊一栏', () => {
  const rows = freeBondJournal(kotone({ bond: 40, bondSeen: [2], bondLog: [{ id: 2, day: 2, title: '不会撤回劝诱吧', memory: '约好不放弃' }] }), { placeLabel: (id) => `<${id}>` });
  assert.deepEqual(rows.map((row) => row.state), ['seen', 'ready', 'locked', 'locked', 'locked']);
  assert.equal(rows[0].reason, '约好不放弃');
  assert.equal(rows[1].reason, '去「<home_classroom>」赴约就能观看');
});
