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
import { incidentView } from '../sandbox/sandbox-incidents.js';
import {
  MISUZU_ID,
  MISUZU_INTRUSION_TRUST,
  MISUZU_SKIP_CHOICES,
  applyMisuzuIntrusionRewards,
  buildMisuzuIntrusionFallback,
  buildMisuzuIntrusionPrompt,
  buildMisuzuSkipChoiceFallback,
  buildMisuzuSkipChoicePrompt,
  buildMisuzuSkipFoundFallback,
  buildMisuzuSkipFoundPrompt,
  isMisuzu,
  misuzuWeatherOnDay,
  misuzuWeatherPromptLine,
  rollMisuzuSkipClass,
  shouldTriggerMisuzuIntrusion,
} from '../sandbox/sandbox-misuzu-mechanics.js';

function misuzuState(overrides = {}) {
  const base = createSandboxState({ idolId: MISUZU_ID });
  return {
    ...base,
    ...overrides,
    stats: { ...base.stats, ...(overrides.stats || {}) },
    flags: { ...(base.flags || {}), ...(overrides.flags || {}) },
  };
}

test('Misuzu AFF tags, issues, bond episodes, shop, SNS, and bookends are configured', () => {
  assert.equal(isMisuzu(MISUZU_ID), true);
  assert.equal(isMisuzu('藤田琴音'), false);

  assert.equal(affinityStageTag(MISUZU_ID, 0), 'AFF_MISUZU_0');
  assert.equal(affinityStageTag(MISUZU_ID, 65), 'AFF_MISUZU_60');
  assert.equal(affinityStageTag(MISUZU_ID, 100), 'AFF_MISUZU_100');
  assert.equal(affinityStageTag('月村手毬', 40), 'AFF_TEMARI_40');

  const issues = issuePackFor(MISUZU_ID);
  assert.deepEqual(issues.map((i) => i.id), ['slacking', 'syngup_ghost', 'solo_shell', 'overcare_distance']);

  const bonds = BOND_RANKS[MISUZU_ID];
  assert.equal(bonds.length, 5);
  assert.deepEqual(bonds.map((b) => b.id), [2, 3, 4, 5, 6]);

  assert.ok(GIFT_PREFERENCES[MISUZU_ID].love.includes('sweets'));
  assert.ok(GIFT_PREFERENCES[MISUZU_ID].dislike.includes('fitness'));
  assert.equal(CONSOLE_GAME.styles[MISUZU_ID].behind, 'guard');

  const state = misuzuState({ day: 1 });
  const sns = planNightlyIdolPost(state, { seed: 'msz-test' });
  assert.equal(sns.post?.id, 'misuzu_day1_tearoom-1');
  assert.equal(sns.channel, 'sns');

  assert.match(greetingFallback(state).zh, /步调|茶|制作人/);
  assert.match(farewellFallback(state, 1).zh, /晚安|制作人/);
  assert.equal(
    spokenText('<beat speaker="美铃" cue="说话"><display lang="zh">晚安，制作人。</display></beat>', MISUZU_ID),
    '晚安，制作人。',
  );
});

test('Misuzu custom Vo/Da/Vi growth tracks persist through normalizeGrowth and trackView', () => {
  assert.equal(growthTracksFor(MISUZU_ID, 'Vo')[0].id, 'msz_vo_release');
  assert.equal(growthTracksFor(MISUZU_ID, 'Da')[0].id, 'msz_da_groove');
  assert.equal(growthTracksFor(MISUZU_ID, 'Vi')[0].id, 'msz_vi_gaze');
  // Other idols still receive generic tracks
  assert.equal(growthTracksFor('藤田琴音', 'Vo')[0].id, 'vo_breath');

  const state = misuzuState();
  const session = planTrainingSession(state, { kind: 'lesson', attribute: 'Vo', seed: 'msz-grow', slotIndex: 0 });
  assert.equal(session.pointId, 'msz_vo_release');
  assert.equal(session.step, 'learn');

  const grown = applyTrainingGrowth(state, session, { day: 1, slotIndex: 0, gains: 'Vo +12' });
  const reloaded = normalizeGrowth(grown.state.growth);
  assert.equal(reloaded.tracks.Vo.msz_vo_release, 'learned');

  const view = trackView(grown.state, 'Vo');
  assert.equal(view[0].id, 'msz_vo_release');
  assert.equal(view[0].status, 'learned');
});

test('Misuzu weather is deterministic, balanced over 10 days, and injected into AI context only for Misuzu', () => {
  const days = Array.from({ length: 10 }, (_, i) => misuzuWeatherOnDay(i + 1, 'seed-alpha'));
  assert.notEqual(days[0].id, 'rainy'); // Day 1 is never rainy
  const counts = { sunny: 0, cloudy: 0, rainy: 0 };
  for (const w of days) counts[w.id] += 1;
  assert.equal(counts.sunny, 4);
  assert.equal(counts.cloudy, 3);
  assert.equal(counts.rainy, 3);
  // Deterministic across repeated calls
  assert.equal(misuzuWeatherOnDay(4, 'seed-alpha').id, days[3].id);

  const mszCtx = buildSandboxAiContext(misuzuState({ day: 1 }));
  assert.match(mszCtx, /【今日天气/);
  assert.match(mszCtx, /AFF_MISUZU_0/);

  const kotoneState = createSandboxState({ idolId: '藤田琴音' });
  assert.equal(misuzuWeatherPromptLine(kotoneState), '');
  assert.doesNotMatch(buildSandboxAiContext(kotoneState), /【今日天气/);
});

test('Misuzu never skips on rainy days, can skip on non-rainy days, and skips less once slacking resolves', () => {
  // Find a rainy day and a sunny day for seed-beta
  let rainyDay = 1;
  let sunnyDay = 1;
  for (let d = 1; d <= 10; d += 1) {
    const w = misuzuWeatherOnDay(d, 'seed-beta');
    if (w.id === 'rainy') rainyDay = d;
    if (w.id === 'sunny') sunnyDay = d;
  }

  // Rainy day: 0% skip across all slots
  const rainyState = misuzuState({ day: rainyDay, incidents: { seed: 'seed-beta' } });
  for (let slot = 0; slot < 4; slot += 1) {
    const res = rollMisuzuSkipClass(rainyState, { kind: 'training', attribute: 'Vo', slotIndex: slot, seed: 'seed-beta' });
    assert.equal(res.skipped, false);
    assert.equal(res.chance, 0);
    assert.equal(res.reason, 'rainy');
  }

  // Sunny day: chance is 0.5 initially, drops to 0.1 when slacking is resolved
  const sunnyState = misuzuState({ day: sunnyDay, incidents: { seed: 'seed-beta' } });
  const initialRoll = rollMisuzuSkipClass(sunnyState, { kind: 'training', attribute: 'Vo', slotIndex: 0, seed: 'seed-beta' });
  assert.equal(initialRoll.chance, 0.5);

  // Across many seeds/slots on a sunny day, skip definitely triggers at least once and returns a valid spot
  let foundSkip = null;
  for (let i = 0; i < 20; i += 1) {
    const r = rollMisuzuSkipClass(sunnyState, { kind: 'lesson', attribute: 'Da', slotIndex: i, seed: `seed-s-${i}` });
    if (r.skipped) {
      foundSkip = r;
      break;
    }
  }
  assert.ok(foundSkip, 'expected at least one skip on sunny day across 20 trials');
  assert.ok(['school_tearoom', 'inner_garden', 'idol_rooftop'].includes(foundSkip.spotId));

  const resolvedState = misuzuState({
    day: sunnyDay,
    issues: {
      items: {
        slacking: { status: 'resolved', progress: 3, resolvedDay: 1 },
      },
    },
  });
  const resolvedRoll = rollMisuzuSkipClass(resolvedState, { kind: 'training', attribute: 'Vo', slotIndex: 0, seed: 'seed-beta' });
  assert.equal(resolvedRoll.chance, 0.1);

  // Non-Misuzu never skips
  const kotone = createSandboxState({ idolId: '藤田琴音', day: sunnyDay });
  assert.equal(rollMisuzuSkipClass(kotone, { kind: 'training', attribute: 'Vo', slotIndex: 0 }).skipped, false);
});

test('Misuzu high-affinity apartment intrusion triggers at trust >= 60 with 2-day cooldown and rewards', () => {
  const lowTrust = misuzuState({ day: 4, stats: { trust: MISUZU_INTRUSION_TRUST - 1 } });
  assert.equal(shouldTriggerMisuzuIntrusion(lowTrust), false);

  const highTrust = misuzuState({ day: 4, stats: { trust: MISUZU_INTRUSION_TRUST, stamina: 50, stress: 30 } });
  assert.equal(shouldTriggerMisuzuIntrusion(highTrust), true);

  const rewarded = applyMisuzuIntrusionRewards(highTrust);
  assert.equal(rewarded.firstTime, true);
  assert.equal(rewarded.state.stats.stamina, 62);
  assert.equal(rewarded.state.stats.stress, 20);
  assert.equal(rewarded.state.stats.trust, 63);
  assert.deepEqual(rewarded.state.flags.misuzuIntrusionDays, [4]);

  // Same day or next day (Day 5) is on cooldown; Day 6 can trigger again
  assert.equal(shouldTriggerMisuzuIntrusion(rewarded.state), false);
  assert.equal(shouldTriggerMisuzuIntrusion({ ...rewarded.state, day: 5 }), false);
  assert.equal(shouldTriggerMisuzuIntrusion({ ...rewarded.state, day: 6 }), true);

  // Non-Misuzu never triggers intrusion
  const kotoneHigh = createSandboxState({ idolId: '藤田琴音' });
  kotoneHigh.stats.trust = 90;
  assert.equal(shouldTriggerMisuzuIntrusion(kotoneHigh), false);
});

test('All Misuzu prompts and fallback scripts are valid beat scripts', () => {
  const state = misuzuState({ day: 2, stats: { trust: 70 } });
  const skipInfo = {
    skipped: true,
    weather: misuzuWeatherOnDay(1, 'seed-x'),
    spotId: 'school_tearoom',
    spotLabel: '学园茶室',
    spotDesc: '午后斜阳洒在榻榻米上',
    kind: 'training',
    attribute: 'Vo',
  };

  assert.match(buildMisuzuSkipFoundPrompt(state, skipInfo, { background: 'bg' }), /学园茶室/);
  const foundFallback = buildMisuzuSkipFoundFallback(state, skipInfo, { background: 'bg' });
  assert.ok(normalizeChatReply(foundFallback).script.includes('<beat'));

  for (const choice of MISUZU_SKIP_CHOICES) {
    assert.match(buildMisuzuSkipChoicePrompt(state, skipInfo, choice.id, { background: 'bg' }), /秦谷美铃/);
    const choiceFallback = buildMisuzuSkipChoiceFallback(state, skipInfo, choice.id, { background: 'bg' });
    assert.ok(normalizeChatReply(choiceFallback).script.includes('<beat'));
  }

  assert.match(buildMisuzuIntrusionPrompt(state, { background: 'bg' }), /制作人公寓/);
  const intrusionFallback1 = buildMisuzuIntrusionFallback(state, { background: 'bg' });
  assert.ok(normalizeChatReply(intrusionFallback1).script.includes('<beat'));

  const intrusionFallback2 = buildMisuzuIntrusionFallback(
    misuzuState({ flags: { misuzuIntrusionDays: [3] } }),
    { background: 'bg' },
  );
  assert.ok(normalizeChatReply(intrusionFallback2).script.includes('<beat'));
});

test('Classroom presenceOpening and arrival use the produced idol speaker instead of hardcoded kotone', () => {
  const state = misuzuState();
  const opening = presenceOpening(state);
  assert.match(opening.script, /speaker="秦谷美铃"/);
  assert.doesNotMatch(opening.script, /speaker="kotone"/);

  const arrival = resolveArrival(state, 'school_classroom');
  assert.match(arrival.script, /speaker="秦谷美铃"/);
  assert.match(arrival.script, /美铃/);
  assert.doesNotMatch(arrival.script, /琴音/);

  assert.match(describeIdolOrder(state), /美铃/);
  assert.equal(
    withoutIdolCast('<beat speaker="秦谷美铃"><display lang="zh">测试</display></beat>', MISUZU_ID),
    '<beat speaker="旁白"><display lang="zh">测试</display></beat>',
  );
});

test('Nightly LINE phone incidents use Misuzu-specific voice instead of Kotone templates', () => {
  const msz = misuzuState();
  const kotone = createSandboxState({ idolId: '藤田琴音' });

  for (const id of ['see_you_tomorrow', 'thank_you', 'exam_nerves', 'cant_sleep']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const mszView = incidentView(msz, inst);
    const kotoneView = incidentView(kotone, inst);
    assert.ok(mszView?.text);
    assert.notEqual(mszView.text, kotoneView.text, `${id} should differ between Misuzu and Kotone`);
    assert.doesNotMatch(mszView.text, /啦！|加油的～/);
  }

  for (const id of ['msz_tea_night', 'msz_temari_worry', 'msz_solo_ambition', 'msz_dinner_care']) {
    const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const view = incidentView(msz, inst);
    assert.ok(view?.text, `${id} should exist`);
  }
});
