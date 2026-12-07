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

const TEMARI_ID = '月村手毬';

function temariState(overrides = {}) {
  const base = createSandboxState({ idolId: TEMARI_ID });
  return {
    ...base,
    ...overrides,
    stats: { ...base.stats, ...(overrides.stats || {}) },
    flags: { ...(base.flags || {}), ...(overrides.flags || {}) },
  };
}

test('Temari AFF tags, issues, bond episodes, shop, SNS, and bookends are configured', () => {
  assert.equal(affinityStageTag(TEMARI_ID, 0), 'AFF_TEMARI_0');
  assert.equal(affinityStageTag(TEMARI_ID, 60), 'AFF_TEMARI_60');
  assert.equal(affinityStageTag(TEMARI_ID, 100), 'AFF_TEMARI_100');

  const ctx = buildSandboxAiContext(temariState({ day: 1 }));
  assert.match(ctx, /AFF_TEMARI_0/);
  assert.doesNotMatch(ctx, /【今日天气/);

  const issues = issuePackFor(TEMARI_ID);
  assert.deepEqual(issues.map((i) => i.id), ['cool_shell', 'burnout_drive', 'syngup_guilt', 'tsundere_wall']);

  const bonds = BOND_RANKS[TEMARI_ID];
  assert.equal(bonds.length, 5);
  assert.deepEqual(bonds.map((b) => b.id), [2, 3, 4, 5, 6]);

  assert.ok(GIFT_PREFERENCES[TEMARI_ID].love.includes('sweets'));
  assert.ok(GIFT_PREFERENCES[TEMARI_ID].dislike.includes('luxury'));
  assert.equal(CONSOLE_GAME.styles[TEMARI_ID].behind, 'throw');

  const state = temariState({ day: 1 });
  const sns = planNightlyIdolPost(state, { seed: 'temari-test' });
  assert.equal(sns.post?.id, 'temari_day1_cool-1');
  assert.equal(sns.channel, 'sns');

  assert.match(greetingFallback(state).zh, /制作人|安排|早安/);
  assert.match(farewellFallback(state, 1).zh, /晚安|制作人/);
  assert.equal(
    spokenText('<beat speaker="手毬" cue="说话"><display lang="zh">明天别迟到。</display></beat>', TEMARI_ID),
    '明天别迟到。',
  );
});

test('Temari custom Vo/Da/Vi growth tracks persist through normalizeGrowth and trackView', () => {
  assert.equal(growthTracksFor(TEMARI_ID, 'Vo')[0].id, 'ttmr_vo_edge');
  assert.equal(growthTracksFor(TEMARI_ID, 'Da')[0].id, 'ttmr_da_line');
  assert.equal(growthTracksFor(TEMARI_ID, 'Vi')[0].id, 'ttmr_vi_cool');

  const state = temariState();
  const session = planTrainingSession(state, { kind: 'lesson', attribute: 'Vo', seed: 'temari-grow', slotIndex: 0 });
  assert.equal(session.pointId, 'ttmr_vo_edge');
  assert.equal(session.step, 'learn');

  const grown = applyTrainingGrowth(state, session, { day: 1, slotIndex: 0, gains: 'Vo +12' });
  const reloaded = normalizeGrowth(grown.state.growth);
  assert.equal(reloaded.tracks.Vo.ttmr_vo_edge, 'learned');

  const view = trackView(grown.state, 'Vo');
  assert.equal(view[0].id, 'ttmr_vo_edge');
  assert.equal(view[0].status, 'learned');
});

test('Temari classroom presence, midnight snack & revenge photo random events, and LINE templates work', () => {
  const state = temariState();
  assert.match(presenceOpening(state).script, /speaker="月村手毬"/);
  assert.match(resolveArrival(state, 'idol_classroom').script, /手毬/);
  assert.match(describeIdolOrder(state), /手毬/);
  assert.equal(
    withoutIdolCast('<beat speaker="月村手毬"><display lang="zh">测试</display></beat>', TEMARI_ID),
    '<beat speaker="旁白"><display lang="zh">测试</display></beat>',
  );

  for (const variant of [0, 1]) {
    const snackInst = { id: 'temari_midnight_snack', channel: 'invite', variant, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const snackView = incidentView(state, snackInst);
    assert.ok(snackView?.title && snackView?.premise);
    assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, snackView, { background: 'bg' })).script.includes('<beat'));
  }

  const photoInst = { id: 'temari_revenge_photo', channel: 'attach', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
  const photoView = incidentView(state, photoInst);
  assert.match(photoView?.title || '', /反拍/);
  assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, photoView, { background: 'bg' })).script.includes('<beat'));

  const kotone = createSandboxState({ idolId: '藤田琴音' });
  for (const id of ['see_you_tomorrow', 'thank_you', 'exam_nerves', 'cant_sleep']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.notEqual(incidentView(state, inst).text, incidentView(kotone, inst).text);
  }
  for (const id of ['temari_diet_slip', 'temari_overtrain_check', 'temari_syngup_echo', 'temari_call_check']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    assert.ok(incidentView(state, inst)?.text, `${id} should exist`);
  }
});
