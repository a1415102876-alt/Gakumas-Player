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

const HIRO_ID = '筱泽广';

function hiroState(overrides = {}) {
  const base = createSandboxState({ idolId: HIRO_ID });
  return {
    ...base,
    ...overrides,
    stats: { ...base.stats, ...(overrides.stats || {}) },
    flags: { ...(base.flags || {}), ...(overrides.flags || {}) },
  };
}

test('Hiro AFF tags, issues, bond episodes, shop, SNS, and bookends are configured', () => {
  assert.equal(affinityStageTag(HIRO_ID, 0), 'AFF_HIRO_0');
  assert.equal(affinityStageTag(HIRO_ID, 60), 'AFF_HIRO_60');
  assert.equal(affinityStageTag(HIRO_ID, 100), 'AFF_HIRO_100');

  const ctx = buildSandboxAiContext(hiroState({ day: 1 }));
  assert.match(ctx, /AFF_HIRO_0/);
  assert.doesNotMatch(ctx, /【今日天气/);

  const issues = issuePackFor(HIRO_ID);
  assert.deepEqual(issues.map((i) => i.id), ['hp1_trial', 'interest_void', 'first_frustration', 'cute_from_zero']);

  const bonds = BOND_RANKS[HIRO_ID];
  assert.equal(bonds.length, 5);
  assert.deepEqual(bonds.map((b) => b.id), [2, 3, 4, 5, 6]);

  assert.ok(GIFT_PREFERENCES[HIRO_ID].love.includes('practical'));
  assert.ok(GIFT_PREFERENCES[HIRO_ID].love.includes('sweets'));
  assert.ok(GIFT_PREFERENCES[HIRO_ID].dislike.includes('luxury'));
  assert.equal(CONSOLE_GAME.styles[HIRO_ID].behind, 'guard');

  const state = hiroState({ day: 1 });
  const sns = planNightlyIdolPost(state, { seed: 'hiro-test' });
  assert.equal(sns.post?.id, 'hiro_day1_hp1-1');
  assert.equal(sns.channel, 'sns');

  assert.match(greetingFallback(state).zh, /制作人|活到/);
  assert.match(farewellFallback(state, 1).zh, /制作人|晚安/);
  assert.equal(
    spokenText('<beat speaker="广" cue="说话"><display lang="zh">我想变得可爱。</display></beat>', HIRO_ID),
    '我想变得可爱。',
  );
});

test('Hiro custom Vo/Da/Vi growth tracks persist through normalizeGrowth and trackView', () => {
  assert.equal(growthTracksFor(HIRO_ID, 'Vo')[0].id, 'shro_vo_breath');
  assert.equal(growthTracksFor(HIRO_ID, 'Da')[0].id, 'shro_da_stand');
  assert.equal(growthTracksFor(HIRO_ID, 'Vi')[0].id, 'shro_vi_aura');

  const state = hiroState();
  const session = planTrainingSession(state, { kind: 'lesson', attribute: 'Da', seed: 'hiro-grow', slotIndex: 0 });
  assert.equal(session.pointId, 'shro_da_stand');
  assert.equal(session.step, 'learn');

  const grown = applyTrainingGrowth(state, session, { day: 1, slotIndex: 0, gains: 'Da +12' });
  const reloaded = normalizeGrowth(grown.state.growth);
  assert.equal(reloaded.tracks.Da.shro_da_stand, 'learned');

  const view = trackView(grown.state, 'Da');
  assert.equal(view[0].id, 'shro_da_stand');
  assert.equal(view[0].status, 'learned');
});

test('Hiro classroom presence, rehab stretch & HP1 recovery events, and LINE templates work', () => {
  const state = hiroState();
  assert.match(presenceOpening(state).script, /speaker="筱泽广"/);
  assert.match(resolveArrival(state, 'idol_classroom').script, /广/);
  assert.match(describeIdolOrder(state), /广/);
  assert.equal(
    withoutIdolCast('<beat speaker="筱泽广"><display lang="zh">测试</display></beat>', HIRO_ID),
    '<beat speaker="旁白"><display lang="zh">测试</display></beat>',
  );

  for (const variant of [0, 1]) {
    const rehabInst = { id: 'hiro_rehab_stretch', channel: 'invite', variant, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const rehabView = incidentView(state, rehabInst);
    assert.ok(rehabView?.title && rehabView?.premise);
    assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, rehabView, { background: 'bg' })).script.includes('<beat'));
  }

  const hp1Inst = { id: 'hiro_hp1_recover', channel: 'attach', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
  const hp1View = incidentView(state, hp1Inst);
  assert.match(hp1View?.title || '', /HP1/);
  assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, hp1View, { background: 'bg' })).script.includes('<beat'));

  const kotone = createSandboxState({ idolId: '藤田琴音' });
  for (const id of ['see_you_tomorrow', 'thank_you', 'exam_nerves', 'cant_sleep']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.notEqual(incidentView(state, inst).text, incidentView(kotone, inst).text);
  }
  for (const id of ['hiro_hp_report', 'hiro_ssd_review', 'hiro_contract_check', 'hiro_cute_thought']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.ok(incidentView(state, inst)?.text, `${id} should exist`);
  }
});
