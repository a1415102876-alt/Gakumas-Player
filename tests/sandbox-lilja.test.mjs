import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeChatReply } from '../beat-chat.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { affinityStageTag, buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import { issuePackFor } from '../sandbox/sandbox-idol-issues.js';
import { BOND_RANKS } from '../sandbox/sandbox-bond-catalog.js';
import { growthTracksFor } from '../sandbox/sandbox-growth-catalog.js';
import { applyTrainingGrowth, normalizeGrowth, planTrainingSession, trackView } from '../sandbox/sandbox-growth.js';
import { CONSOLE_GAME, GIFT_PREFERENCES } from '../sandbox/sandbox-shop-catalog.js';
import { planNightlyIdolPost } from '../sandbox/sandbox-sns.js';
import { farewellFallback, greetingFallback, spokenText } from '../sandbox/sandbox-day-bookends.js';
import { describeIdolOrder, presenceOpening, resolveArrival, withoutIdolCast } from '../sandbox/sandbox-orders.js';
import { buildIncidentFallbackScene, incidentView } from '../sandbox/sandbox-incidents.js';

const LILJA_ID = '葛城莉莉娅';

function liljaState(overrides = {}) {
  const base = createSandboxState({ idolId: LILJA_ID });
  return {
    ...base,
    ...overrides,
    stats: { ...base.stats, ...(overrides.stats || {}) },
    flags: { ...(base.flags || {}), ...(overrides.flags || {}) },
  };
}

test('Lilja AFF tags, issues, bond episodes, shop, SNS, and bookends are configured', () => {
  assert.equal(affinityStageTag(LILJA_ID, 0), 'AFF_LILIA_0');
  assert.equal(affinityStageTag(LILJA_ID, 60), 'AFF_LILIA_60');
  assert.equal(affinityStageTag(LILJA_ID, 100), 'AFF_LILIA_100');

  const ctx = buildSandboxAiContext(liljaState({ day: 1 }));
  assert.match(ctx, /AFF_LILIA_0/);
  assert.doesNotMatch(ctx, /【今日天气/);

  const issues = issuePackFor(LILJA_ID);
  assert.deepEqual(issues.map((i) => i.id), ['foreign_doubt', 'stage_fright', 'overtrain_prove', 'sumika_promise']);

  const bonds = BOND_RANKS[LILJA_ID];
  assert.equal(bonds.length, 5);
  assert.deepEqual(bonds.map((b) => b.id), [2, 3, 4, 5, 6]);

  assert.ok(GIFT_PREFERENCES[LILJA_ID].love.includes('sweets'));
  assert.ok(GIFT_PREFERENCES[LILJA_ID].dislike.includes('luxury'));
  assert.equal(CONSOLE_GAME.styles[LILJA_ID].behind, 'guard');

  const state = liljaState({ day: 1 });
  const sns = planNightlyIdolPost(state, { seed: 'lilja-test' });
  assert.equal(sns.post?.id, 'lilja_day1_notebook-1');
  assert.equal(sns.channel, 'sns');

  assert.match(greetingFallback(state).zh, /前辈/);
  assert.match(farewellFallback(state, 1).zh, /前辈/);
  assert.equal(
    spokenText('<beat speaker="莉莉娅" cue="说话"><display lang="zh">谢谢您，前辈！</display></beat>', LILJA_ID),
    '谢谢您，前辈！',
  );
});

test('Lilja custom Vo/Da/Vi growth tracks persist through normalizeGrowth and trackView', () => {
  assert.equal(growthTracksFor(LILJA_ID, 'Vo')[0].id, 'kllj_vo_clear');
  assert.equal(growthTracksFor(LILJA_ID, 'Da')[0].id, 'kllj_da_step');
  assert.equal(growthTracksFor(LILJA_ID, 'Vi')[0].id, 'kllj_vi_eyes');

  const state = liljaState();
  const session = planTrainingSession(state, { kind: 'lesson', attribute: 'Vi', seed: 'lilja-grow', slotIndex: 0 });
  assert.equal(session.pointId, 'kllj_vi_eyes');
  assert.equal(session.step, 'learn');

  const grown = applyTrainingGrowth(state, session, { day: 1, slotIndex: 0, gains: 'Vi +12' });
  const reloaded = normalizeGrowth(grown.state.growth);
  assert.equal(reloaded.tracks.Vi.kllj_vi_eyes, 'learned');

  const view = trackView(grown.state, 'Vi');
  assert.equal(view[0].id, 'kllj_vi_eyes');
  assert.equal(view[0].status, 'learned');
});

test('Lilja classroom presence, anime expo, Swedish fika, gamer spark, and LINE templates work', () => {
  const state = liljaState();
  assert.match(presenceOpening(state).script, /speaker="葛城莉莉娅"/);
  assert.match(resolveArrival(state, 'idol_classroom').script, /莉莉娅/);
  assert.match(describeIdolOrder(state), /莉莉娅/);
  assert.equal(
    withoutIdolCast('<beat speaker="葛城莉莉娅"><display lang="zh">测试</display></beat>', LILJA_ID),
    '<beat speaker="旁白"><display lang="zh">测试</display></beat>',
  );

  // Anime expo invite (both variants)
  for (const variant of [0, 1]) {
    const expoInst = { id: 'lilja_anime_expo', channel: 'invite', variant, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const expoView = incidentView(state, expoInst);
    assert.match(expoView?.title || '', /漫展/);
    assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, expoView, { background: 'bg' })).script.includes('<beat'));
  }

  // Swedish fika invite
  const fikaInst = { id: 'lilja_swedish_fika', channel: 'invite', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
  const fikaView = incidentView(state, fikaInst);
  assert.match(fikaView?.title || '', /瑞典/);
  assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, fikaView, { background: 'bg' })).script.includes('<beat'));

  // Gamer spark attach
  const gamerInst = { id: 'lilja_gamer_spark', channel: 'attach', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
  const gamerView = incidentView(state, gamerInst);
  assert.match(gamerView?.title || '', /动漫|游戏/);
  assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, gamerView, { background: 'bg' })).script.includes('<beat'));

  // Nightly LINE templates (addressing Producer as 前辈)
  const kotone = createSandboxState({ idolId: '藤田琴音' });
  for (const id of ['see_you_tomorrow', 'thank_you', 'exam_nerves', 'cant_sleep']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const text = incidentView(state, inst).text;
    assert.notEqual(text, incidentView(kotone, inst).text);
    assert.match(text, /前辈/);
  }
  for (const id of ['lilja_japanese_note', 'lilja_sumika_talk', 'lilja_rest_promise', 'lilja_fika_thanks']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.match(incidentView(state, inst)?.text || '', /前辈/);
  }
});
