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

const SAKI_ID = '花海咲季';

function sakiState(overrides = {}) {
  const base = createSandboxState({ idolId: SAKI_ID });
  return {
    ...base,
    ...overrides,
    stats: { ...base.stats, ...(overrides.stats || {}) },
    flags: { ...(base.flags || {}), ...(overrides.flags || {}) },
  };
}

test('Saki AFF tags, issues, bond episodes, shop, SNS, and bookends are configured', () => {
  assert.equal(affinityStageTag(SAKI_ID, 0), 'AFF_SAKI_0');
  assert.equal(affinityStageTag(SAKI_ID, 60), 'AFF_SAKI_60');
  assert.equal(affinityStageTag(SAKI_ID, 100), 'AFF_SAKI_100');

  const ctx = buildSandboxAiContext(sakiState({ day: 1 }));
  assert.match(ctx, /AFF_SAKI_0/);
  assert.doesNotMatch(ctx, /【今日天气/);

  const issues = issuePackFor(SAKI_ID);
  assert.deepEqual(issues.map((i) => i.id), ['precocious_wall', 'sister_lie', 'stage_edge', 'command_plea']);

  const bonds = BOND_RANKS[SAKI_ID];
  assert.equal(bonds.length, 5);
  assert.deepEqual(bonds.map((b) => b.id), [2, 3, 4, 5, 6]);

  assert.ok(GIFT_PREFERENCES[SAKI_ID].love.includes('fitness'));
  assert.ok(GIFT_PREFERENCES[SAKI_ID].dislike.includes('sweets'));
  assert.equal(CONSOLE_GAME.styles[SAKI_ID].behind, 'attack');

  const state = sakiState({ day: 1 });
  const sns = planNightlyIdolPost(state, { seed: 'saki-test' });
  assert.equal(sns.post?.id, 'saki_day1_plan-1');
  assert.equal(sns.channel, 'sns');

  assert.match(greetingFallback(state).zh, /制作人|状态|训练/);
  assert.match(farewellFallback(state, 1).zh, /晚安|制作人/);
  assert.equal(
    spokenText('<beat speaker="咲季" cue="说话"><display lang="zh">明天准时集合！</display></beat>', SAKI_ID),
    '明天准时集合！',
  );
});

test('Saki custom Vo/Da/Vi growth tracks persist through normalizeGrowth and trackView', () => {
  assert.equal(growthTracksFor(SAKI_ID, 'Vo')[0].id, 'hski_vo_power');
  assert.equal(growthTracksFor(SAKI_ID, 'Da')[0].id, 'hski_da_sharp');
  assert.equal(growthTracksFor(SAKI_ID, 'Vi')[0].id, 'hski_vi_pose');

  const state = sakiState();
  const session = planTrainingSession(state, { kind: 'lesson', attribute: 'Da', seed: 'saki-grow', slotIndex: 0 });
  assert.equal(session.pointId, 'hski_da_sharp');
  assert.equal(session.step, 'learn');

  const grown = applyTrainingGrowth(state, session, { day: 1, slotIndex: 0, gains: 'Da +12' });
  const reloaded = normalizeGrowth(grown.state.growth);
  assert.equal(reloaded.tracks.Da.hski_da_sharp, 'learned');

  const view = trackView(grown.state, 'Da');
  assert.equal(view[0].id, 'hski_da_sharp');
  assert.equal(view[0].status, 'learned');
});

test('Saki classroom presence, special bento & protein drink random events, and LINE templates work', () => {
  const state = sakiState();
  assert.match(presenceOpening(state).script, /speaker="花海咲季"/);
  assert.match(resolveArrival(state, 'school_classroom').script, /咲季/);
  assert.match(describeIdolOrder(state), /咲季/);
  assert.equal(
    withoutIdolCast('<beat speaker="花海咲季"><display lang="zh">测试</display></beat>', SAKI_ID),
    '<beat speaker="旁白"><display lang="zh">测试</display></beat>',
  );

  // Special bento invite event (both variants) + post-training protein drink attach event
  for (const variant of [0, 1]) {
    const bentoInst = { id: 'saki_special_bento', channel: 'invite', variant, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const bentoView = incidentView(state, bentoInst);
    assert.ok(bentoView?.title && bentoView?.premise);
    const script = buildIncidentFallbackScene(state, bentoView, { background: 'bg' });
    assert.ok(normalizeChatReply(script).script.includes('<beat'));
  }

  const drinkInst = { id: 'saki_protein_drink', channel: 'attach', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
  const drinkView = incidentView(state, drinkInst);
  assert.match(drinkView?.title || '', /营养饮/);
  assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, drinkView, { background: 'bg' })).script.includes('<beat'));

  // Nightly LINE templates
  const kotone = createSandboxState({ idolId: '藤田琴音' });
  for (const id of ['see_you_tomorrow', 'thank_you', 'exam_nerves', 'cant_sleep']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.notEqual(incidentView(state, inst).text, incidentView(kotone, inst).text);
  }
  for (const id of ['saki_menu_check', 'saki_ume_rival', 'saki_stage_spark', 'saki_command_trust']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.ok(incidentView(state, inst)?.text, `${id} should exist`);
  }
});
