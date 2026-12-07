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

const SENA_ID = '十王星南';

function senaState(overrides = {}) {
  const base = createSandboxState({ idolId: SENA_ID });
  return {
    ...base,
    ...overrides,
    stats: { ...base.stats, ...(overrides.stats || {}) },
    flags: { ...(base.flags || {}), ...(overrides.flags || {}) },
  };
}

test('Sena AFF tags, issues, bond episodes, shop, SNS, and bookends are configured', () => {
  assert.equal(affinityStageTag(SENA_ID, 0), 'AFF_SENA_0');
  assert.equal(affinityStageTag(SENA_ID, 60), 'AFF_SENA_60');
  assert.equal(affinityStageTag(SENA_ID, 100), 'AFF_SENA_100');

  const ctx = buildSandboxAiContext(senaState({ day: 1 }));
  assert.match(ctx, /AFF_SENA_0/);
  assert.doesNotMatch(ctx, /【今日天气/);

  const issues = issuePackFor(SENA_ID);
  assert.deepEqual(issues.map((i) => i.id), ['stagnant_star', 'perfect_shell', 'clumsy_scout', 'outside_fear']);

  const bonds = BOND_RANKS[SENA_ID];
  assert.equal(bonds.length, 5);
  assert.deepEqual(bonds.map((b) => b.id), [2, 3, 4, 5, 6]);

  assert.ok(GIFT_PREFERENCES[SENA_ID].love.includes('luxury'));
  assert.ok(GIFT_PREFERENCES[SENA_ID].love.includes('music'));
  assert.ok(GIFT_PREFERENCES[SENA_ID].dislike.includes('food'));
  assert.equal(CONSOLE_GAME.styles[SENA_ID].behind, 'attack');

  const state = senaState({ day: 1 });
  const sns = planNightlyIdolPost(state, { seed: 'sena-test' });
  assert.equal(sns.post?.id, 'sena_day1_restart-1');
  assert.equal(sns.channel, 'sns');

  assert.match(greetingFallback(state).zh, /前辈/);
  assert.match(farewellFallback(state, 1).zh, /前辈/);
  assert.equal(
    spokenText('<beat speaker="星南" cue="说话"><display lang="zh">早上好，前辈。</display></beat>', SENA_ID),
    '早上好，前辈。',
  );
});

test('Sena custom Vo/Da/Vi growth tracks persist through normalizeGrowth and trackView', () => {
  assert.equal(growthTracksFor(SENA_ID, 'Vo')[0].id, 'jsna_vo_apex');
  assert.equal(growthTracksFor(SENA_ID, 'Da')[0].id, 'jsna_da_crown');
  assert.equal(growthTracksFor(SENA_ID, 'Vi')[0].id, 'jsna_vi_president');

  const state = senaState();
  const session = planTrainingSession(state, { kind: 'lesson', attribute: 'Vo', seed: 'sena-grow', slotIndex: 0 });
  assert.equal(session.pointId, 'jsna_vo_apex');
  assert.equal(session.step, 'learn');

  const grown = applyTrainingGrowth(state, session, { day: 1, slotIndex: 0, gains: 'Vo +12' });
  const reloaded = normalizeGrowth(grown.state.growth);
  assert.equal(reloaded.tracks.Vo.jsna_vo_apex, 'learned');

  const view = trackView(grown.state, 'Vo');
  assert.equal(view[0].id, 'jsna_vo_apex');
  assert.equal(view[0].status, 'learned');
});

test('Sena classroom presence, unscripted disaster & game rematch events, and LINE templates work', () => {
  const state = senaState();
  assert.match(presenceOpening(state).script, /speaker="十王星南"/);
  assert.match(resolveArrival(state, 'idol_classroom').script, /星南/);
  assert.match(describeIdolOrder(state), /星南/);
  assert.equal(
    withoutIdolCast('<beat speaker="十王星南"><display lang="zh">测试</display></beat>', SENA_ID),
    '<beat speaker="旁白"><display lang="zh">测试</display></beat>',
  );

  for (const variant of [0, 1]) {
    const disasterInst = { id: 'sena_unscripted_disaster', channel: 'invite', variant, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const disasterView = incidentView(state, disasterInst);
    assert.ok(disasterView?.title && disasterView?.premise);
    assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, disasterView, { background: 'bg' })).script.includes('<beat'));
  }

  const gameInst = { id: 'sena_game_rematch', channel: 'attach', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
  const gameView = incidentView(state, gameInst);
  assert.match(gameView?.title || '', /复仇战/);
  assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, gameView, { background: 'bg' })).script.includes('<beat'));

  const kotone = createSandboxState({ idolId: '藤田琴音' });
  for (const id of ['see_you_tomorrow', 'thank_you', 'exam_nerves', 'cant_sleep']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const text = incidentView(state, inst).text;
    assert.notEqual(text, incidentView(kotone, inst).text);
    assert.match(text, /前辈/);
  }
  for (const id of ['sena_eval_notes', 'sena_tsubame_coffee', 'sena_crack_proud', 'sena_producer_goal']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.match(incidentView(state, inst)?.text || '', /前辈/);
  }
});
