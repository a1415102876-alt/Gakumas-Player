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

const UME_ID = '花海佑芽';

function umeState(overrides = {}) {
  const base = createSandboxState({ idolId: UME_ID });
  return {
    ...base,
    ...overrides,
    stats: { ...base.stats, ...(overrides.stats || {}) },
    flags: { ...(base.flags || {}), ...(overrides.flags || {}) },
  };
}

test('Ume AFF tags, issues, bond episodes, shop, SNS, and bookends are configured', () => {
  assert.equal(affinityStageTag(UME_ID, 0), 'AFF_UME_0');
  assert.equal(affinityStageTag(UME_ID, 60), 'AFF_UME_60');
  assert.equal(affinityStageTag(UME_ID, 100), 'AFF_UME_100');

  const ctx = buildSandboxAiContext(umeState({ day: 1 }));
  assert.match(ctx, /AFF_UME_0/);
  assert.doesNotMatch(ctx, /【今日天气/);

  const issues = issuePackFor(UME_ID);
  assert.deepEqual(issues.map((i) => i.id), ['loser_habit', 'late_bloomer', 'sister_motive', 'equal_rival_fear']);

  const bonds = BOND_RANKS[UME_ID];
  assert.equal(bonds.length, 5);
  assert.deepEqual(bonds.map((b) => b.id), [2, 3, 4, 5, 6]);

  assert.ok(GIFT_PREFERENCES[UME_ID].love.includes('food'));
  assert.ok(GIFT_PREFERENCES[UME_ID].love.includes('fitness'));
  assert.ok(GIFT_PREFERENCES[UME_ID].dislike.includes('luxury'));
  assert.equal(CONSOLE_GAME.styles[UME_ID].behind, 'attack');

  const state = umeState({ day: 1 });
  const sns = planNightlyIdolPost(state, { seed: 'ume-test' });
  assert.equal(sns.post?.id, 'ume_day1_start-1');
  assert.equal(sns.channel, 'sns');

  assert.match(greetingFallback(state).zh, /制作人/);
  assert.match(farewellFallback(state, 1).zh, /制作人/);
  assert.equal(
    spokenText('<beat speaker="佑芽" cue="说话"><display lang="zh">放马过来吧，姐姐！</display></beat>', UME_ID),
    '放马过来吧，姐姐！',
  );
});

test('Ume custom Vo/Da/Vi growth tracks persist through normalizeGrowth and trackView', () => {
  assert.equal(growthTracksFor(UME_ID, 'Vo')[0].id, 'hume_vo_pitch');
  assert.equal(growthTracksFor(UME_ID, 'Da')[0].id, 'hume_da_control');
  assert.equal(growthTracksFor(UME_ID, 'Vi')[0].id, 'hume_vi_sun');

  const state = umeState();
  const session = planTrainingSession(state, { kind: 'lesson', attribute: 'Da', seed: 'ume-grow', slotIndex: 0 });
  assert.equal(session.pointId, 'hume_da_control');
  assert.equal(session.step, 'learn');

  const grown = applyTrainingGrowth(state, session, { day: 1, slotIndex: 0, gains: 'Da +12' });
  const reloaded = normalizeGrowth(grown.state.growth);
  assert.equal(reloaded.tracks.Da.hume_da_control, 'learned');

  const view = trackView(grown.state, 'Da');
  assert.equal(view[0].id, 'hume_da_control');
  assert.equal(view[0].status, 'learned');
});

test('Ume classroom presence, secret manga with Hiro, stamina race, and LINE templates work', () => {
  const state = umeState();
  assert.match(presenceOpening(state).script, /speaker="花海佑芽"/);
  assert.match(resolveArrival(state, 'idol_classroom').script, /佑芽/);
  assert.match(describeIdolOrder(state), /佑芽/);
  assert.equal(
    withoutIdolCast('<beat speaker="花海佑芽"><display lang="zh">测试</display></beat>', UME_ID),
    '<beat speaker="旁白"><display lang="zh">测试</display></beat>',
  );

  // Secret romance manga with Hiro (both variants)
  for (const variant of [0, 1]) {
    const mangaInst = { id: 'ume_romance_manga', channel: 'invite', variant, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const mangaView = incidentView(state, mangaInst);
    assert.match(mangaView?.premise || '', /筱泽广/);
    assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, mangaView, { background: 'bg' })).script.includes('<beat'));
  }

  // Sudden stamina race attach
  const raceInst = { id: 'ume_stamina_race', channel: 'attach', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
  const raceView = incidentView(state, raceInst);
  assert.match(raceView?.title || '', /体能/);
  assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, raceView, { background: 'bg' })).script.includes('<beat'));

  // Nightly LINE templates
  const kotone = createSandboxState({ idolId: '藤田琴音' });
  for (const id of ['see_you_tomorrow', 'thank_you', 'exam_nerves', 'cant_sleep']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.notEqual(incidentView(state, inst).text, incidentView(kotone, inst).text);
  }
  for (const id of ['ume_no_lose_vow', 'ume_saki_massage', 'ume_manga_recommend', 'ume_morning_run']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.ok(incidentView(state, inst)?.text, `${id} should exist`);
  }
});
