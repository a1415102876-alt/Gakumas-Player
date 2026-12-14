import assert from 'node:assert/strict';
import test from 'node:test';
import { createFreeSandboxState, normalizeFreeSandboxState } from '../sandbox/sandbox-free-core.js';
import {
  GUIDE_REWARD_COINS,
  dismissGuide,
  guideActive,
  guideSteps,
  idolWhereabouts,
  markGuide,
  markIntroSeen,
  nextGuideStep,
  openingScript,
} from '../sandbox/sandbox-free-guide.js';

test('a new run starts with the opening unseen and the checklist active', () => {
  const state = createFreeSandboxState({ startMode: 'encounter' });
  assert.equal(state.guide.introSeen, false);
  assert.equal(guideActive(state), true);
  assert.deepEqual(guideSteps(state).map((step) => step.key), ['profile', 'api', 'move', 'talk', 'bond', 'sleep']);
  assert.equal(nextGuideStep(state).key, 'profile');
  assert.deepEqual(guideSteps(state, { stHost: true }).map((step) => step.key), ['profile', 'move', 'talk', 'bond', 'sleep']);
});

test('saves from before the guide skip the opening and the checklist', () => {
  const old = createFreeSandboxState({ startMode: 'encounter' });
  delete old.guide;
  const loaded = normalizeFreeSandboxState(old);
  assert.equal(loaded.guide.introSeen, true);
  assert.equal(guideActive(loaded), false);
});

test('the bond step depends on the start: invite in encounter, train in picked', () => {
  const encounter = guideSteps(createFreeSandboxState({ startMode: 'encounter' })).find((step) => step.key === 'bond');
  const picked = guideSteps(createFreeSandboxState({ startMode: 'picked', initialIdolId: 'hski' })).find((step) => step.key === 'bond');
  assert.match(encounter.title, /担当/);
  assert.match(picked.title, /特训/);
});

test('steps tick off once, in any order, and the last one pays the reward once', () => {
  let state = createFreeSandboxState({ startMode: 'encounter' });
  const coins = state.coins;
  for (const key of ['profile', 'api', 'move', 'talk', 'bond']) {
    const res = markGuide(state, key);
    assert.equal(res.changed, true);
    assert.equal(res.completed, false);
    state = res.state;
  }
  assert.equal(markGuide(state, 'move').changed, false);
  assert.equal(markGuide(state, 'unknown').changed, false);
  const last = markGuide(state, 'sleep');
  assert.equal(last.completed, true);
  assert.equal(last.rewardCoins, GUIDE_REWARD_COINS);
  assert.equal(last.state.coins, coins + GUIDE_REWARD_COINS);
  assert.equal(guideActive(last.state), false);
  // Progress survives a save round trip.
  const saved = normalizeFreeSandboxState(JSON.parse(JSON.stringify(last.state)));
  assert.deepEqual(saved.guide.done.sort(), ['api', 'bond', 'move', 'profile', 'sleep', 'talk']);
  assert.equal(saved.guide.rewarded, true);
});

test('a dismissed guide stops tracking', () => {
  const state = dismissGuide(createFreeSandboxState({ startMode: 'encounter' }));
  assert.equal(guideActive(state), false);
  assert.equal(markGuide(state, 'move').changed, false);
  assert.equal(markIntroSeen(state).guide.introSeen, true);
});

test('whereabouts list distinct places other than the current one', () => {
  const state = createFreeSandboxState({ startMode: 'encounter' });
  const locations = {
    fktn: { locationId: 'hall' },
    hski: { locationId: 'hall' },
    ttmr: { locationId: 'dance_room' },
    amao: { locationId: 'toschool' },
    kllj: { locationId: 'school_ground' },
  };
  const labels = { hall: '大堂', dance_room: '舞蹈练习室', toschool: '上学路', school_ground: '运动场' };
  const rows = idolWhereabouts(state, locations, (id) => labels[id], { excludeLocationId: 'toschool', limit: 3 });
  assert.deepEqual(rows.map((row) => [row.short, row.place]), [['琴音', '大堂'], ['手毬', '舞蹈练习室'], ['莉莉娅', '运动场']]);
});

test('the opening is 3D Asari-sensei freshman orientation, plus the 担当 on stage for a picked start', () => {
  const encounter = openingScript(createFreeSandboxState({ startMode: 'encounter' }), {
    background: 'bg-a',
    whereabouts: [{ short: '琴音', place: '大堂' }],
  });
  assert.equal((encounter.match(/<beat /g) || []).length, 4);
  assert.match(encounter, /speaker="亚纱里老师"/);
  assert.match(encounter, /<tts lang="ja">/);
  assert.match(encounter, /档案/);
  assert.match(encounter, /设置/);
  assert.match(encounter, /地图/);
  assert.match(encounter, /琴音正在大堂/);
  const stEncounter = openingScript(createFreeSandboxState({ startMode: 'encounter' }), {
    background: 'bg-a',
    stHost: true,
  });
  assert.match(stEncounter, /酒馆的预设和世界书已经连好/);
  const picked = openingScript(createFreeSandboxState({ startMode: 'picked', initialIdolId: 'ttmr' }), {
    background: 'bg-b',
    lead: { name: '月村手毬' },
  });
  assert.equal((picked.match(/<beat /g) || []).length, 5);
  assert.match(picked, /speaker="亚纱里老师"/);
  assert.match(picked, /speaker="月村手毬"/);
  assert.match(picked, /background="bg-b"/);
  // The idol only gestures: no invented lines in her voice.
  assert.match(picked, /speaker="月村手毬"[^>]*><display lang="zh">……<\/display>/);
});

test('recorded 初星圈 clue posts are kept in the save, once each', async () => {
  const { archiveSnsPost } = await import('../sandbox/sandbox-free-core.js');
  let state = createFreeSandboxState({ startMode: 'encounter' });
  const post = { questId: 'story_lilja_keychain', stepId: 's1', questTitle: '遗失的旋风酱钥匙扣', author: '匿名用户', text: '有人捡到挂件吗？' };
  state = archiveSnsPost(state, post, { time: '08:05' });
  state = archiveSnsPost(state, post, { time: '08:10' });
  const saved = normalizeFreeSandboxState(JSON.parse(JSON.stringify(state)));
  assert.equal(saved.snsArchive.length, 1);
  assert.deepEqual(
    { key: saved.snsArchive[0].key, time: saved.snsArchive[0].time, day: saved.snsArchive[0].day, author: saved.snsArchive[0].author },
    { key: 'quest:story_lilja_keychain:s1', time: '08:10', day: 1, author: '匿名用户' },
  );
});
