import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APARTMENT_LOCATION_ID,
  STORY_MEMORY_WINDOW,
  storySummaryBatch,
  advanceFreeMinutes,
  appendStoryTurn,
  applyAffectionChange,
  applyBondChange,
  applyWorldDelta,
  buildFreeSandboxContext,
  buildStorySummaryPrompt,
  buyFreeOutfit,
  collectScheduleReminders,
  commitStorySummary,
  createFreeSandboxState,
  deleteFreeSaveSlot,
  detectPlayerMoveHint,
  equipFreeOutfit,
  listFreeSaveSlots,
  loadFreeSandboxFromSlot,
  parseFreeSandboxImport,
  parseWorldDelta,
  peopleAtFreeLocation,
  pinPresentActors,
  recruitAsProduced,
  relationTierFor,
  resolveFreeWorldLocations,
  resolveLocationIntent,
  saveFreeSandboxToSlot,
  serializeFreeSandboxExport,
  sleepToNextDay,
  updateProducerProfile,
  stripWorldDelta,
  writeFreeSandboxSave,
} from '../sandbox/sandbox-free-core.js';

const fixedL1 = () => ({
  jsna: { locationId: 'home_classroom', activity: 'L1 在教室' },
  fktn: { locationId: 'school_cafeteria', activity: 'L1 在食堂' },
  hski: { locationId: 'dance_room', activity: 'L1 在舞蹈室' },
});

test('opening modes: encounter starts solo without produced idol; picked starts with chosen idol as companion', () => {
  const enc = createFreeSandboxState({ startMode: 'encounter', romanceMode: 'poly' });
  assert.equal(enc.mode, 'free_sandbox');
  assert.equal(enc.companions.length, 0);
  assert.equal(Object.values(enc.roster).filter((r) => r.isProduced).length, 0);
  assert.equal(enc.settings.romanceMode, 'poly');

  const picked = createFreeSandboxState({ startMode: 'picked', initialIdolId: '十王星南', romanceMode: 'monogamy' });
  assert.equal(picked.roster.jsna.isProduced, true);
  assert.equal(picked.roster.jsna.met, true);
  assert.equal(picked.companions[0].idolId, 'jsna');

  const multi = recruitAsProduced(picked, '藤田琴音');
  assert.equal(multi.roster.jsna.isProduced, true);
  assert.equal(multi.roster.fktn.isProduced, true);
});

test('L1 + L2 location resolution: pinned stay prevents mid-conversation teleport and L2 schedule overrides L1 at 12:00', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  state = { ...state, currentLocationId: 'student_council', clockMinutes: 11 * 60 + 50 };

  // Sena is talking to player in student council, and says she'll go to shopping street at 12:00
  state = applyWorldDelta(state, {
    time_cost_mins: 5,
    schedules: [
      { idol: '十王星南', location: 'outing_shopping_street', from: '12:00', until: '13:00', activity: '中午去商店街采购' },
    ],
  });
  // Pin Sena at student_council while talking
  state.worldOverrides.stays.jsna = {
    locationId: 'student_council',
    activity: '处理学生会事务并和制作人交谈',
    pinned: true,
    lastSeenAt: state.clockMinutes,
    leaveAfterMins: 30,
  };

  // Clock crosses 12:05: Sena stays pinned in student_council (no mid-chat teleport!), AND soft reminder fires
  state = advanceFreeMinutes(state, 10);
  const locsWhileChatting = resolveFreeWorldLocations(state, { l1Resolver: fixedL1 });
  assert.equal(locsWhileChatting.jsna.locationId, 'student_council');
  assert.equal(locsWhileChatting.jsna.source, 'l2_stay');

  const reminders = collectScheduleReminders(state, ['jsna']);
  assert.ok(reminders.some((line) => line.includes('十王星南') && line.includes('商店街')));

  // Once Sena departs in dialogue, L2 schedule takes over and places her at outing_shopping_street (overriding L1 home_classroom!)
  state = applyWorldDelta(state, {
    time_cost_mins: 5,
    departed: [{ idol: '十王星南' }],
  });
  const locsAfterDepart = resolveFreeWorldLocations(state, { l1Resolver: fixedL1 });
  assert.equal(locsAfterDepart.jsna.locationId, 'outing_shopping_street');
  assert.equal(locsAfterDepart.jsna.source, 'l2_schedule');
});

test('stay TTL expires 30 minutes after player leaves the room', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  state = { ...state, currentLocationId: 'school_cafeteria', clockMinutes: 12 * 60 };
  state = pinPresentActors(state, 'school_cafeteria', { l1Resolver: fixedL1 });
  assert.equal(state.worldOverrides.stays.fktn.pinned, true);

  // Player moves away to dance_room -> fktn stay becomes unpinned
  state = { ...state, currentLocationId: 'dance_room', clockMinutes: 12 * 60 + 10 };
  state = pinPresentActors(state, 'dance_room', { l1Resolver: fixedL1 });
  assert.equal(state.worldOverrides.stays.fktn.pinned, false);

  // Within 30 min: still in school_cafeteria via L2 stay; after 35 min: falls back to L1
  const l1Moved = () => ({ fktn: { locationId: 'vocal_room', activity: 'L1 去声乐室' } });
  assert.equal(resolveFreeWorldLocations(state, { l1Resolver: l1Moved }).fktn.locationId, 'school_cafeteria');

  state = advanceFreeMinutes(state, 35);
  assert.equal(resolveFreeWorldLocations(state, { l1Resolver: l1Moved }).fktn.locationId, 'vocal_room');
});

test('affection grows freely while bond only rises for produced idols, plus curfew reminders and cohabitation', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  // Non-produced idol: affection grows freely (not capped at 20), but bond stays 0
  state = applyAffectionChange(state, 'fktn', 35);
  assert.equal(state.roster.fktn.affection, 35);
  assert.equal(relationTierFor(state.roster.fktn).id, 'acquainted');
  state = applyBondChange(state, 'fktn', 25);
  assert.equal(state.roster.fktn.bond, 0);

  // Produced idol: bond rises and caps at bondCap (20)
  state = recruitAsProduced(state, 'fktn');
  state = applyBondChange(state, 'fktn', 35);
  assert.equal(state.roster.fktn.bond, 20);
  assert.equal(state.roster.fktn.bondCap, 20);

  // Stranger at 19:30 triggers firm curfew reminder
  state = { ...state, clockMinutes: 19 * 60 + 30 };
  const strangerReminders = collectScheduleReminders(state, ['hski']);
  assert.ok(strangerReminders.some((r) => r.includes('初识') && r.includes('回宿舍')));

  // Cohabiting idol defaults to producer apartment at night (21:30) and wakes up there next day
  state.roster.fktn.isLover = true;
  state.roster.fktn.cohabiting = true;
  state = { ...state, clockMinutes: 21 * 60 + 30 };
  const nightLocs = resolveFreeWorldLocations(state, { l1Resolver: fixedL1 });
  assert.equal(nightLocs.fktn.locationId, APARTMENT_LOCATION_ID);
  assert.equal(nightLocs.fktn.source, 'cohabiting');

  const nextDay = sleepToNextDay(state);
  assert.equal(nextDay.day, 2);
  assert.equal(nextDay.clockMinutes, 8 * 60);
  assert.equal(nextDay.currentLocationId, APARTMENT_LOCATION_ID);
  assert.deepEqual(nextDay.worldOverrides.schedules, []);
});

test('world_delta parsing, stripping, fault tolerance, and on-demand context injection', () => {
  const raw = `<beat speaker="fktn">走吧，去食堂！</beat>\n<world_delta>{"time_cost_mins":10,"companion_join":["藤田琴音"],"move_with":"食堂","affection_deltas":{"藤田琴音":3},"memory_hooks":[{"idol":"藤田琴音","text":"一起去食堂吃午饭"}]}</world_delta>`;
  const parsed = parseWorldDelta(raw);
  assert.equal(parsed.ok, true);
  assert.equal(stripWorldDelta(raw), '<beat speaker="fktn">走吧，去食堂！</beat>');

  // Malformed JSON degrades gracefully
  assert.equal(parseWorldDelta('<world_delta>{bad json</world_delta>').ok, false);

  let state = createFreeSandboxState({ startMode: 'encounter' });
  state = applyWorldDelta(state, parsed.delta);
  assert.equal(state.currentLocationId, 'school_cafeteria');
  assert.equal(state.companions[0].idolId, 'fktn');
  assert.equal(state.roster.fktn.affection, 3);
  assert.ok(state.roster.fktn.memoryHooks.includes('一起去食堂吃午饭'));

  // On-demand context includes present fktn but does NOT dump off-screen idols
  const ctx = buildFreeSandboxContext(state, { l1Resolver: fixedL1 });
  const headerPart = ctx.split('【自由沙盒状态增量协议')[0];
  assert.ok(headerPart.includes('藤田琴音'));
  assert.ok(!headerPart.includes('十王星南'));
  assert.ok(!headerPart.includes('花海咲季'));
  assert.ok(headerPart.includes('当前正式担当：暂无'));

  const savedWithOptions = writeFreeSandboxSave({
    ...state,
    suggestedActions: ['先听她说完。', '顺着刚才的话问下去。', '提出一个具体做法。', '先看看旁边。'],
  });
  assert.deepEqual(savedWithOptions.suggestedActions, ['先听她说完。', '顺着刚才的话问下去。', '提出一个具体做法。', '先看看旁边。']);
});

test('completed quests & rolling 10-turn story memory + summary compression are persisted and injected into context', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  state = {
    ...state,
    quests: [
      {
        id: 'story_lilja_keychain',
        title: '旋风酱钥匙扣的失主',
        status: 'completed',
        keyActors: ['kllj'],
        lastChoice: '提前当面还给莉莉娅',
      },
    ],
  };

  for (let i = 1; i <= STORY_MEMORY_WINDOW + 1; i += 1) {
    state = appendStoryTurn(state, {
      kind: 'chat',
      playerText: `第${i}次发言`,
      rawReply: `<beat speaker="葛城莉莉娅" cue="talk" background="courtyard"><display lang="zh">这是第${i}次完整回复内容。</display><tts lang="ja">テスト</tts></beat><choice><option>1</option><option>2</option><option>3</option><option>4</option></choice>`,
    });
  }
  state = writeFreeSandboxSave(state);
  assert.equal(state.storyMemory.recentTurns.length, 11);
  assert.equal(state.storyMemory.totalTurns, 11);

  const summaryPrompt = buildStorySummaryPrompt(state.storyMemory.recentTurns.slice(0, STORY_MEMORY_WINDOW));
  assert.ok(summaryPrompt.includes('第 1~10 幕'));
  assert.ok(summaryPrompt.includes('这是第10次完整回复内容。'));

  state = commitStorySummary(state, {
    count: STORY_MEMORY_WINDOW,
    summaryText: '制作人在中庭捡到旋风酱钥匙扣并提前还给了葛城莉莉娅。',
  });
  state = writeFreeSandboxSave(state);
  assert.equal(state.storyMemory.summaries.length, 1);
  assert.equal(state.storyMemory.summaries[0].range, '第1~10幕');
  assert.equal(state.storyMemory.recentTurns.length, 1);
  assert.equal(state.storyMemory.recentTurns[0].index, 11);

  const ctx = buildFreeSandboxContext(state, { l1Resolver: fixedL1 });
  assert.ok(ctx.includes('已完成任务'));
  assert.ok(ctx.includes('旋风酱钥匙扣的失主'));
  assert.ok(ctx.includes('前情剧情总结'));
  assert.ok(ctx.includes('制作人在中庭捡到旋风酱钥匙扣并提前还给了葛城莉莉娅。'));
  assert.ok(ctx.includes('最近剧情全文记录'));
  assert.ok(ctx.includes('这是第11次完整回复内容。'));
});

test('dialogue scene movement: zero extra tokens on normal chat, exact alias resolution, and ambiguous area picker', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  state = { ...state, currentLocationId: 'home_classroom', clockMinutes: 12 * 60 };

  // Normal non-moving chat injects ZERO location list tokens
  assert.equal(detectPlayerMoveHint('今天天气真不错呀', state), '');
  const normalCtx = buildFreeSandboxContext(state, { l1Resolver: fixedL1, playerText: '今天天气真不错呀' });
  assert.ok(!normalCtx.includes('本轮对话移动候选'));

  // Natural Chinese alias exact match
  const cafeIntent = resolveLocationIntent('去咖啡馆喝咖啡');
  assert.equal(cafeIntent.kind, 'exact');
  assert.equal(cafeIntent.locationId, 'outing_cafe');

  // Player move hint injects ONLY the matched destination & its background
  const moveCtx = buildFreeSandboxContext(state, { l1Resolver: fixedL1, playerText: '我们一起去咖啡馆喝杯咖啡吧' });
  assert.ok(moveCtx.includes('本轮对话移动候选'));
  assert.ok(moveCtx.includes('locationId: outing_cafe'));
  assert.ok(!moveCtx.includes('locationId: outing_hotspring'));

  // Ambiguous broad area returns sub-location candidates
  const mallIntent = resolveLocationIntent('去商场逛逛');
  assert.equal(mallIntent.kind, 'ambiguous');
  assert.ok(mallIntent.candidates.length > 3);

  // applyWorldDelta resolves natural Chinese move_with alias and moves player
  const moved = applyWorldDelta(state, { time_cost_mins: 5, move_with: '喝咖啡' });
  assert.equal(moved.currentLocationId, 'outing_cafe');
});

test('ending companionship via companion_leave or stay_here keeps idol pinned in place via L2 stay instead of teleporting to L1', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'hmsz' });
  state = { ...state, currentLocationId: 'idol_classroom', clockMinutes: 10 * 60 };
  // L1 says Misuzu would normally be in dorm_terrace
  const l1Elsewhere = () => ({ hmsz: { locationId: 'dorm_terrace', activity: 'L1 在宿舍' } });

  // Case A: dialogue says Misuzu stays in idol_classroom -> overrides companion status & pins L2 stay
  const afterStay = applyWorldDelta(state, {
    time_cost_mins: 5,
    stay_here: [{ idol: '秦谷美铃', activity: '留在教室补眠' }],
  });
  assert.equal(afterStay.companions.length, 0);
  const locsA = resolveFreeWorldLocations(afterStay, { l1Resolver: l1Elsewhere });
  assert.equal(locsA.hmsz.locationId, 'idol_classroom');
  assert.equal(locsA.hmsz.source, 'l2_stay');
  assert.equal(locsA.hmsz.activity, '留在教室补眠');

  // Case B: companion_leave without departed ALSO keeps Misuzu in idol_classroom instead of teleporting to L1
  const afterLeave = applyWorldDelta(state, {
    time_cost_mins: 5,
    companion_leave: ['秦谷美铃'],
  });
  assert.equal(afterLeave.companions.length, 0);
  const locsB = resolveFreeWorldLocations(afterLeave, { l1Resolver: l1Elsewhere });
  assert.equal(locsB.hmsz.locationId, 'idol_classroom');
  assert.equal(locsB.hmsz.source, 'l2_stay');
});

test('clothing shop: buying an outfit deducts coins, persists wardrobe, and first equip grants +8 affection', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  const sampleOutfit = { id: 'outfit_hmsz_solo1', category: 'outfit', name: '美铃 Solo1 舞台服', price: 500, costume: 'Solo1' };

  const bought = buyFreeOutfit(state, sampleOutfit);
  assert.equal(bought.ok, true);
  assert.equal(bought.state.coins, 700);
  assert.equal(bought.state.wardrobe.owned.outfit_hmsz_solo1, true);

  // Buying again fails cleanly
  assert.equal(buyFreeOutfit(bought.state, sampleOutfit).ok, false);

  // First equip grants +8 affection and persists through writeFreeSandboxSave
  const eq1 = equipFreeOutfit(bought.state, '秦谷美铃', sampleOutfit);
  assert.equal(eq1.ok, true);
  assert.equal(eq1.firstWear, true);
  assert.equal(eq1.affectionGain, 8);
  state = writeFreeSandboxSave(eq1.state);
  assert.equal(state.wardrobe.wearing['秦谷美铃'], 'outfit_hmsz_solo1');
  assert.equal(state.roster.hmsz.affection, 8);

  // Second equip does not double-grant affection
  const eq2 = equipFreeOutfit(state, '秦谷美铃', sampleOutfit);
  assert.equal(eq2.ok, true);
  assert.equal(eq2.firstWear, false);
  assert.equal(eq2.affectionGain, 0);
});

test('save slots (save/load/delete), JSON export/import, and producer profile persistence', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'hmsz' });
  state = updateProducerProfile(state, { name: '夏目', bio: '温和但认真的新人制作人，随身带笔记本' });
  state = { ...state, day: 3, coins: 2350 };

  const ctx = buildFreeSandboxContext(state, { l1Resolver: fixedL1 });
  assert.match(ctx, /制作人名称：夏目/);
  assert.match(ctx, /随身带笔记本/);

  // Save to slot 2
  const saved = saveFreeSandboxToSlot(2, state, { note: '准备告白前', storage });
  assert.equal(saved.ok, true);
  const slots = listFreeSaveSlots(storage);
  assert.equal(slots.length, 6);
  assert.equal(slots[1].empty, false);
  assert.equal(slots[1].note, '准备告白前');
  assert.equal(slots[1].meta.day, 3);
  assert.equal(slots[1].meta.producerName, '夏目');

  // Load from slot 2
  const loaded = loadFreeSandboxFromSlot(2, { storage });
  assert.equal(loaded.ok, true);
  assert.equal(loaded.state.coins, 2350);
  assert.equal(loaded.state.producerProfile.name, '夏目');

  // Export & re-import JSON
  const exported = serializeFreeSandboxExport(state);
  const imported = parseFreeSandboxImport(exported);
  assert.equal(imported.ok, true);
  assert.equal(imported.state.day, 3);
  assert.equal(imported.state.producerProfile.bio, '温和但认真的新人制作人，随身带笔记本');
  assert.equal(parseFreeSandboxImport('{"mode":"other"}').ok, false);

  // Delete slot 2
  assert.equal(deleteFreeSaveSlot(2, { storage }), true);
  assert.equal(listFreeSaveSlots(storage)[1].empty, true);
});

test('剧情总结每 10 幕一次；失败后隔几幕再试，不会每幕都请求', () => {
  const turn = (state, i) => appendStoryTurn(state, { playerText: `第${i}次发言`, rawReply: `<beat speaker="葛城莉莉娅"><display lang="zh">第${i}幕。</display></beat>` });
  let state = createFreeSandboxState();
  const askedAt = [];
  for (let i = 1; i <= 41; i += 1) {
    state = turn(state, i);
    const batch = storySummaryBatch(state);
    if (!batch) continue;
    assert.equal(batch.length, STORY_MEMORY_WINDOW);
    askedAt.push(i);
    state = commitStorySummary(state, { summaryText: `总结 ${i}` });
  }
  assert.deepEqual(askedAt, [11, 21, 31, 41]);
  assert.deepEqual(state.storyMemory.summaries.map((s) => s.range), ['第1~10幕', '第11~20幕', '第21~30幕', '第31~40幕']);

  let failing = createFreeSandboxState();
  let retryAt = 0;
  const failedAt = [];
  for (let i = 1; i <= 17; i += 1) {
    failing = turn(failing, i);
    if (storySummaryBatch(failing, { retryAt })) {
      failedAt.push(i);
      retryAt = i + 3;
    }
  }
  assert.deepEqual(failedAt, [11, 14, 17]);
});
