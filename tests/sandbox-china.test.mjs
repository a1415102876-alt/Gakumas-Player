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

const CHINA_ID = '仓本千奈';

function chinaState(overrides = {}) {
  const base = createSandboxState({ idolId: CHINA_ID });
  return {
    ...base,
    ...overrides,
    stats: { ...base.stats, ...(overrides.stats || {}) },
    flags: { ...(base.flags || {}), ...(overrides.flags || {}) },
  };
}

test('China AFF tags, issues, bond episodes, shop, SNS, and bookends are configured', () => {
  assert.equal(affinityStageTag(CHINA_ID, 0), 'AFF_CHINA_0');
  assert.equal(affinityStageTag(CHINA_ID, 60), 'AFF_CHINA_60');
  assert.equal(affinityStageTag(CHINA_ID, 100), 'AFF_CHINA_100');

  const ctx = buildSandboxAiContext(chinaState({ day: 1 }));
  assert.match(ctx, /AFF_CHINA_0/);
  assert.doesNotMatch(ctx, /【今日天气/);

  const issues = issuePackFor(CHINA_ID);
  assert.deepEqual(issues.map((i) => i.id), ['last_place_shame', 'cover_backlash', 'grandpa_deadline', 'stomachache_stage']);

  const bonds = BOND_RANKS[CHINA_ID];
  assert.equal(bonds.length, 5);
  assert.deepEqual(bonds.map((b) => b.id), [2, 3, 4, 5, 6]);

  assert.ok(GIFT_PREFERENCES[CHINA_ID].love.includes('sweets'));
  assert.ok(GIFT_PREFERENCES[CHINA_ID].love.includes('luxury'));
  assert.ok(GIFT_PREFERENCES[CHINA_ID].dislike.includes('fitness'));
  assert.equal(CONSOLE_GAME.styles[CHINA_ID].behind, 'attack');

  const state = chinaState({ day: 1 });
  const sns = planNightlyIdolPost(state, { seed: 'china-test' });
  assert.equal(sns.post?.id, 'china_day1_ojou-1');
  assert.equal(sns.channel, 'sns');

  assert.match(greetingFallback(state).zh, /老师/);
  assert.match(farewellFallback(state, 1).zh, /老师/);
  assert.equal(
    spokenText('<beat speaker="千奈" cue="说话"><display lang="zh">贵安，老师！</display></beat>', CHINA_ID),
    '贵安，老师！',
  );
});

test('China custom Vo/Da/Vi growth tracks persist through normalizeGrowth and trackView', () => {
  assert.equal(growthTracksFor(CHINA_ID, 'Vo')[0].id, 'kcna_vo_tune');
  assert.equal(growthTracksFor(CHINA_ID, 'Da')[0].id, 'kcna_da_run');
  assert.equal(growthTracksFor(CHINA_ID, 'Vi')[0].id, 'kcna_vi_cover');

  const state = chinaState();
  const session = planTrainingSession(state, { kind: 'lesson', attribute: 'Vi', seed: 'china-grow', slotIndex: 0 });
  assert.equal(session.pointId, 'kcna_vi_cover');
  assert.equal(session.step, 'learn');

  const grown = applyTrainingGrowth(state, session, { day: 1, slotIndex: 0, gains: 'Vi +12' });
  const reloaded = normalizeGrowth(grown.state.growth);
  assert.equal(reloaded.tracks.Vi.kcna_vi_cover, 'learned');

  const view = trackView(grown.state, 'Vi');
  assert.equal(view[0].id, 'kcna_vi_cover');
  assert.equal(view[0].status, 'learned');
});

test('China classroom presence, royal tea & teacher heal events, and LINE templates work', () => {
  const state = chinaState();
  assert.match(presenceOpening(state).script, /speaker="仓本千奈"/);
  assert.match(resolveArrival(state, 'idol_classroom').script, /千奈/);
  assert.match(describeIdolOrder(state), /千奈/);
  assert.equal(
    withoutIdolCast('<beat speaker="仓本千奈"><display lang="zh">测试</display></beat>', CHINA_ID),
    '<beat speaker="旁白"><display lang="zh">测试</display></beat>',
  );

  for (const variant of [0, 1]) {
    const teaInst = { id: 'china_royal_tea', channel: 'invite', variant, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const teaView = incidentView(state, teaInst);
    assert.ok(teaView?.title && teaView?.premise);
    assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, teaView, { background: 'bg' })).script.includes('<beat'));
  }

  const healInst = { id: 'china_teacher_heal', channel: 'attach', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
  const healView = incidentView(state, healInst);
  assert.match(healView?.title || '', /老师/);
  assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, healView, { background: 'bg' })).script.includes('<beat'));

  const kotone = createSandboxState({ idolId: '藤田琴音' });
  for (const id of ['see_you_tomorrow', 'thank_you', 'exam_nerves', 'cant_sleep']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const text = incidentView(state, inst).text;
    assert.notEqual(text, incidentView(kotone, inst).text);
    assert.match(text, /老师/);
  }
  for (const id of ['china_running_cry', 'china_cover_pose', 'china_grandpa_report', 'china_only_teacher']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.match(incidentView(state, inst)?.text || '', /老师/);
  }
});
