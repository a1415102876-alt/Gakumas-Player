import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAffectionChange,
  applyBondChange,
  buildFreeSandboxContext,
  createFreeSandboxState,
  resolveFreeWorldLocations,
  scheduleIdolMeeting,
} from '../sandbox/sandbox-free-core.js';
import {
  DAILY_SIDE_QUEST_TARGET,
  abandonQuest,
  activateQuest,
  completeQuestStep,
  countOpenSideQuests,
  discoverQuestsAtLocation,
  ensureBondBreakthroughQuests,
  questSnsPosts,
  readyQuestStepsHere,
  relocateQuestActors,
  replenishDailySideQuests,
  resolveQuestEarly,
  startScoutQuest,
  syncAllActiveQuestSchedules,
  validateQuestBlueprint,
} from '../sandbox/sandbox-free-quests.js';

test('Daily 5-quest pool: no builtin quests, splits SNS-clue & hidden quests, preserves unfinished, replenishes to 5 next day', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  // Builtin campus quests are removed: arriving at inner_garden alone discovers nothing before replenishment
  assert.equal(discoverQuestsAtLocation(state, 'inner_garden').newlyUnlocked.length, 0);

  // Day 1 replenishment tops up to 5 (3 SNS-clue active + 2 hidden location-triggered)
  const day1 = replenishDailySideQuests(state);
  state = day1.state;
  assert.equal(day1.added.length, DAILY_SIDE_QUEST_TARGET);
  assert.equal(countOpenSideQuests(state), 5);
  assert.equal(day1.snsAdded, 3);
  assert.equal(day1.hiddenAdded, 2);

  // SNS-clue quests publish posts to 初星圈
  const posts = questSnsPosts(state);
  assert.equal(posts.length, 3);

  // Hidden quests are NOT in free-chat active context until discovered
  const hiddenQuest = state.quests.find((q) => q.status === 'hidden');
  assert.ok(hiddenQuest);
  const ctxBefore = buildFreeSandboxContext(state);
  assert.ok(!ctxBefore.includes(hiddenQuest.title));

  // Arriving at the hidden quest's unlock location discovers & activates it!
  const disc = discoverQuestsAtLocation(state, hiddenQuest.unlockCondition.locationId);
  state = disc.state;
  assert.equal(disc.newlyUnlocked.length, 1);
  assert.equal(disc.newlyUnlocked[0].id, hiddenQuest.id);
  assert.equal(state.quests.find((q) => q.id === hiddenQuest.id).status, 'active');

  // Complete 2 side quests -> 3 open remain; Day 2 replenishment adds ONLY 2 new ones back to 5, keeping unfinished 3!
  const toFinish = state.quests.filter((q) => q.status === 'active').slice(0, 2);
  for (const q of toFinish) {
    state = resolveQuestEarly(state, q.id).state;
  }
  assert.equal(countOpenSideQuests(state), 3);

  state = { ...state, day: 2 };
  const day2 = replenishDailySideQuests(state);
  state = day2.state;
  assert.equal(day2.added.length, 2);
  assert.equal(countOpenSideQuests(state), 5);
});

test('Quest Architect quality gate rejects shallow 1-step fetch quests and accepts structured multi-step quests', () => {
  // Reject flat 1-step fetch quest without hiddenTruth or choicePivot
  const bad = validateQuestBlueprint({
    title: '买饮料',
    archetype: 'object_trail',
    mechanisms: ['生活式展示'],
    surfaceGoal: '帮咲季买饮料',
    hiddenTruth: '帮咲季买饮料',
    keyActors: ['hski'],
    steps: [{ id: 's1', summary: '去便利店买饮料', trigger: { type: 'arrive', locationId: 'outing_convenience' } }],
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 3);

  // Accept structured multi-step quest with contrast, obstacle, choicePivot, and dual rewards
  const good = validateQuestBlueprint({
    title: '失踪的谱子',
    archetype: 'domino_chain',
    mechanisms: ['多层反差', '铺垫回扣'],
    surfaceGoal: '帮麻央找回遗落在音乐室的乐谱',
    hiddenTruth: '乐谱里夹着她偷偷写的帅气台词草稿，生怕被学妹看到',
    keyActors: ['amao', 'hrnm'],
    steps: [
      { id: 's1', summary: '去声乐室打听乐谱去向', trigger: { type: 'arrive', locationId: 'vocal_room', from: '09:00', until: '18:00' }, obstacle: '莉波顺手帮她收了起来，但人已经去茶室了' },
      { id: 's2', summary: '去茶室从莉波手中取回并还给麻央', trigger: { type: 'arrive', locationId: 'school_tearoom', from: '12:00', until: '19:00' }, obstacle: '草稿页滑了出来，制作人瞥见了一行中二台词', choicePivot: ['装作没看见默默塞回去', '认真夸这句台词很有舞台张力'] },
    ],
    rewards: { bond: { amao: 10 }, gameplay: { stat: 'Vo', amount: 14, note: '合练发声技巧' } },
  });
  assert.equal(good.ok, true, JSON.stringify(good.errors));
  assert.equal(good.quest.steps.length, 2);
});

test('Bond episode invitation appears ONLY for produced idols at the next episode threshold (20) and moves the cap to the next episode (40) once watched', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  // Non-produced idol: affection can grow freely, bond stays 0 and must NOT trigger bond breakthrough quest
  state = applyAffectionChange(state, 'hmsz', 50);
  state = applyBondChange(state, 'hmsz', 50);
  assert.equal(state.roster.hmsz.isProduced, false);
  assert.equal(state.roster.hmsz.affection, 50);
  assert.equal(state.roster.hmsz.bond, 0);
  const nonProducedCheck = ensureBondBreakthroughQuests(state);
  assert.equal(nonProducedCheck.created.length, 0);

  // Produced idol reaching bond cap 20 DOES trigger her bond breakthrough quest
  state = applyBondChange(state, 'fktn', 50); // capped at 20
  assert.equal(state.roster.fktn.bond, 20);
  assert.equal(state.roster.fktn.bondCap, 20);

  const enq = ensureBondBreakthroughQuests(state);
  state = enq.state;
  assert.equal(enq.created.length, 1);
  assert.equal(enq.created[0].type, 'bond');
  assert.equal(enq.created[0].bondTargetId, 'fktn');
  assert.ok(enq.created[0].title.includes('不会撤回劝诱吧'));

  const done = completeQuestStep(state, enq.created[0].id, { bondMemory: '她第一次在你面前承认害怕被放弃' });
  state = done.state;
  assert.equal(done.completed, true);
  assert.deepEqual(state.roster.fktn.bondSeen, [2]);
  assert.equal(state.roster.fktn.bondLog[0].memory, '她第一次在你面前承认害怕被放弃');
  assert.equal(state.roster.fktn.bondCap, 40);
  assert.equal(state.roster.fktn.unlockedCap, 40);
  assert.ok(state.roster.fktn.bond > 20);
});

test('Scouting quest requires character-specific negotiation before signing idol as produced', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  state = { ...state, currentLocationId: 'student_council', clockMinutes: 14 * 60 };
  assert.equal(state.roster.jsna.isProduced, false);

  const started = startScoutQuest(state, 'jsna');
  assert.equal(started.ok, true);
  state = started.state;
  // Not signed yet until negotiation completes!
  assert.equal(state.roster.jsna.isProduced, false);
  assert.equal(started.quest.type, 'scout');
  assert.equal(started.quest.steps[0].choicePivot.length, 3);

  const ready = readyQuestStepsHere(state, { presentIdolIds: ['jsna'] });
  assert.equal(ready.length, 1);

  const done = completeQuestStep(state, started.quest.id, { chosenOption: started.quest.steps[0].choicePivot[0] });
  state = done.state;
  assert.equal(done.completed, true);
  assert.equal(state.roster.jsna.isProduced, true);
  assert.ok(state.roster.jsna.affection >= 8);
});

test('Early quest resolution: bumping into Lilja with keychain allows skipping SNS/evening wait, and resolveQuestEarly completes directly', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  state = activateQuest(state, {
    id: 'story_lilja_keychain',
    type: 'side',
    title: '遗失的旋风酱钥匙扣',
    surfaceGoal: '归还钥匙扣',
    hiddenTruth: '莉莉娅的护身符',
    keyActors: ['kllj'],
    steps: [
      { id: 's1', summary: '看初星圈线索', trigger: { type: 'sns_read', postId: 'p1' }, grantItem: { id: 'item_senpuu_keychain', name: '旋风酱钥匙扣' } },
      { id: 's2', summary: '傍晚宿舍归还', trigger: { type: 'item_deliver', locationId: 'dorm_terrace', itemId: 'item_senpuu_keychain', fromMinutes: 17 * 60, untilMinutes: 20 * 60 }, l2Schedule: { idolId: 'kllj', locationId: 'dorm_terrace', fromMinutes: 17 * 60, untilMinutes: 20 * 60 } },
    ],
    rewards: { bond: { kllj: 10 }, gameplay: { stat: 'Vi', amount: 10, note: '奖励' } },
  });
  assert.equal(state.quests[0].currentStepIndex, 0);
  assert.equal(state.keyItems.length, 1);

  // Move to cafeteria at 11:00 (NOT dorm_terrace, NOT evening, SNS unread) where Lilja happens to be!
  state = { ...state, currentLocationId: 'school_cafeteria', clockMinutes: 11 * 60 };
  const ready = readyQuestStepsHere(state, { presentIdolIds: ['kllj'] });
  assert.equal(ready.length, 1);
  assert.equal(ready[0].earlyResolve, true);
  assert.equal(ready[0].targetStepIndex, 1);

  // Clicking the early-resolve option completes the quest immediately, consumes keychain & grants rewards
  const finished = completeQuestStep(state, 'story_lilja_keychain', { targetStepIndex: ready[0].targetStepIndex });
  assert.equal(finished.completed, true);
  assert.equal(finished.state.keyItems.length, 0);
  assert.ok(finished.state.roster.kllj.affection >= 10);

  // Even after reading SNS (on step 1 = evening dorm_terrace), bumping into Lilja at cafeteria 11:00 still triggers early delivery!
  const afterSns = completeQuestStep(state, 'story_lilja_keychain').state;
  const readyAfterSns = readyQuestStepsHere(afterSns, { presentIdolIds: ['kllj'] });
  assert.equal(readyAfterSns.length, 1);
  assert.equal(readyAfterSns[0].earlyResolve, true);

  // Also test resolveQuestEarly via title match (for free-chat <world_delta> quest_resolve)
  const viaDelta = resolveQuestEarly(state, state.quests[0].title);
  assert.equal(viaDelta.completed, true);
  assert.equal(viaDelta.state.keyItems.length, 0);
});

test('AI-generated quest without explicit l2Schedule automatically places key actor at step target location', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  state = { ...state, clockMinutes: 14 * 60 };
  const validated = validateQuestBlueprint({
    title: '图书馆的借书卡',
    archetype: 'domino_chain',
    mechanisms: ['多层反差'],
    surfaceGoal: '去图书馆找筱泽广归还借书卡',
    hiddenTruth: '广其实偷偷借了本高难度物理题集当睡前读物',
    keyActors: ['shro', 'kcna'],
    steps: [
      { id: 's1', summary: '前往图书馆找筱泽广谈谈', trigger: { type: 'arrive', locationId: 'school_library', from: '08:00', until: '20:00' }, obstacle: '广正躲在角落书架后看书' },
      { id: 's2', summary: '和千奈一起在中庭整理笔记', trigger: { type: 'arrive', locationId: 'inner_garden', from: '08:00', until: '20:00' }, obstacle: '风把草稿纸吹散了', choicePivot: ['帮忙按住笔记', '顺手帮广补画公式'] },
    ],
    rewards: { bond: { shro: 8 }, gameplay: { stat: 'Vi', amount: 10, note: '奇妙的阅读启发' } },
  });
  assert.equal(validated.ok, true);
  state = activateQuest(state, validated.quest);

  // Even though L1 puts Hiro elsewhere, L2 quest schedule places Hiro right in school_library!
  const l1Elsewhere = () => ({ shro: { locationId: 'home_classroom', activity: 'L1 在教室' } });
  const locs = resolveFreeWorldLocations(state, { l1Resolver: l1Elsewhere });
  assert.equal(locs.shro.locationId, 'school_library');
  assert.equal(locs.shro.source, 'l2_schedule');

  // Re-syncing after schedule clear (like boot/sleep) restores Hiro at school_library
  state = { ...state, worldOverrides: { stays: {}, schedules: [] } };
  state = syncAllActiveQuestSchedules(state);
  assert.equal(resolveFreeWorldLocations(state, { l1Resolver: l1Elsewhere }).shro.locationId, 'school_library');

  // Phone LINE invite overrides a stale L2 stay and moves the idol to the invited place
  state = {
    ...state,
    worldOverrides: {
      stays: { shro: { locationId: 'dorm_terrace', activity: '旧停留', pinned: true, lastSeenAt: 840, leaveAfterMins: 45 } },
      schedules: [],
    },
  };
  const invited = scheduleIdolMeeting(state, '筱泽广', '去图书馆等你');
  assert.equal(invited.ok, true);
  assert.equal(resolveFreeWorldLocations(invited.state, { l1Resolver: l1Elsewhere }).shro.locationId, 'school_library');

  // Force-relocate & abandon rescue helpers work cleanly
  const relocated = relocateQuestActors(state, validated.quest.id);
  assert.equal(relocated.ok, true);
  assert.equal(resolveFreeWorldLocations(relocated.state, { l1Resolver: l1Elsewhere }).shro.locationId, 'school_library');
  const dropped = abandonQuest(relocated.state, validated.quest.id);
  assert.equal(dropped.ok, true);
  assert.equal(dropped.state.quests.length, 0);
});
