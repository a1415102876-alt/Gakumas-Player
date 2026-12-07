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

const CASES = [
  {
    id: '紫云清夏',
    short: '清夏',
    aff: 'AFF_SUMIKA',
    issues: ['lazy_armor', 'ballet_knee', 'not_effort_type', 'goodbye_ballet'],
    love: ['cute', 'sweets'],
    dislike: ['fitness'],
    behind: 'throw',
    day1Post: 'sumika_day1_gal-1',
    greetingRe: /Pっち/,
    farewellRe: /Pっち/,
    tracks: { Vo: 'ssmk_vo_spark', Da: 'ssmk_da_base', Vi: 'ssmk_vi_gal' },
    inviteId: 'sumika_arcade_hooky',
    attachId: 'sumika_sns_vibe',
    phones: ['sumika_hooky_tease', 'sumika_knee_ok', 'sumika_lilja_chat', 'sumika_my_place'],
    phoneRe: /Pっち|P酱/,
  },
  {
    id: '有村麻央',
    short: '麻央',
    aff: 'AFF_MAO',
    issues: ['prince_curse', 'little_prince_taboo', 'cute_denial', 'true_self_love'],
    love: ['practical', 'fitness'],
    dislike: ['cute'],
    behind: 'attack',
    day1Post: 'mao_day1_prince-1',
    greetingRe: /Producer|制作人/,
    farewellRe: /Producer|制作人/,
    tracks: { Vo: 'mao_vo_noble', Da: 'mao_da_martial', Vi: 'mao_vi_knight' },
    inviteId: 'mao_dorm_hero',
    attachId: 'mao_movie_hand',
    phones: ['mao_dorm_patrol', 'mao_little_grumble', 'mao_cute_accept', 'mao_like_myself'],
    phoneRe: /Producer|制作人/,
  },
  {
    id: '姬崎莉波',
    short: '莉波',
    aff: 'AFF_RINAMI',
    issues: ['sister_stiff', 'childhood_reunion', 'secretary_overwork', 'morning_star_vow'],
    love: ['sweets', 'luxury'],
    dislike: ['fitness'],
    behind: 'guard',
    day1Post: 'rinami_day1_sister-1',
    greetingRe: /制作人/,
    farewellRe: /制作人/,
    tracks: { Vo: 'hrnm_vo_warm', Da: 'hrnm_da_grace', Vi: 'hrnm_vi_true' },
    inviteId: 'rinami_cafe_care',
    attachId: 'rinami_natural_smile',
    phones: ['rinami_smile_practice', 'rinami_dinner_check', 'rinami_council_rest', 'rinami_moon_view'],
    phoneRe: /制作人/,
  },
  {
    id: '雨夜燕',
    short: '燕',
    aff: 'AFF_TSUBAME',
    issues: ['second_place_scar', 'not_partner_rival', 'secret_otaku', 'surpass_vow'],
    love: ['practical', 'music'],
    dislike: ['cute'],
    behind: 'throw',
    day1Post: 'tsubame_day1_rival-1',
    greetingRe: /制作人/,
    farewellRe: /制作人/,
    tracks: { Vo: 'atbm_vo_blade', Da: 'atbm_da_onetwo', Vi: 'atbm_vi_strict' },
    inviteId: 'tsubame_gacha_cover',
    attachId: 'tsubame_strict_tutor',
    phones: ['tsubame_rank_drive', 'tsubame_sena_goods', 'tsubame_anime_hype', 'tsubame_oath_check'],
    phoneRe: /制作人|竞争对手/,
  },
];

function stateFor(idolId, overrides = {}) {
  const base = createSandboxState({ idolId });
  return {
    ...base,
    ...overrides,
    stats: { ...base.stats, ...(overrides.stats || {}) },
    flags: { ...(base.flags || {}), ...(overrides.flags || {}) },
  };
}

for (const cfg of CASES) {
  test(`${cfg.id}: AFF tags, issues, bonds, shop, SNS, and bookends are configured`, () => {
    assert.equal(affinityStageTag(cfg.id, 0), `${cfg.aff}_0`);
    assert.equal(affinityStageTag(cfg.id, 60), `${cfg.aff}_60`);
    assert.equal(affinityStageTag(cfg.id, 100), `${cfg.aff}_100`);

    const ctx = buildSandboxAiContext(stateFor(cfg.id, { day: 1 }));
    assert.match(ctx, new RegExp(`${cfg.aff}_0`));
    assert.doesNotMatch(ctx, /【今日天气/);

    assert.deepEqual(issuePackFor(cfg.id).map((i) => i.id), cfg.issues);
    const bonds = BOND_RANKS[cfg.id];
    assert.equal(bonds.length, 5);
    assert.deepEqual(bonds.map((b) => b.id), [2, 3, 4, 5, 6]);

    for (const tag of cfg.love) assert.ok(GIFT_PREFERENCES[cfg.id].love.includes(tag));
    for (const tag of cfg.dislike) assert.ok(GIFT_PREFERENCES[cfg.id].dislike.includes(tag));
    assert.equal(CONSOLE_GAME.styles[cfg.id].behind, cfg.behind);

    const state = stateFor(cfg.id, { day: 1 });
    const sns = planNightlyIdolPost(state, { seed: `${cfg.short}-test` });
    assert.equal(sns.post?.id, cfg.day1Post);
    assert.equal(sns.channel, 'sns');

    assert.match(greetingFallback(state).zh, cfg.greetingRe);
    assert.match(farewellFallback(state, 1).zh, cfg.farewellRe);
    assert.equal(
      spokenText(`<beat speaker="${cfg.short}" cue="说话"><display lang="zh">测试台词</display></beat>`, cfg.id),
      '测试台词',
    );
  });

  test(`${cfg.id}: custom Vo/Da/Vi growth tracks persist through normalizeGrowth and trackView`, () => {
    for (const attr of ['Vo', 'Da', 'Vi']) {
      assert.equal(growthTracksFor(cfg.id, attr)[0].id, cfg.tracks[attr]);
    }
    const state = stateFor(cfg.id);
    const session = planTrainingSession(state, { kind: 'lesson', attribute: 'Da', seed: `${cfg.short}-grow`, slotIndex: 0 });
    assert.equal(session.pointId, cfg.tracks.Da);
    assert.equal(session.step, 'learn');

    const grown = applyTrainingGrowth(state, session, { day: 1, slotIndex: 0, gains: 'Da +12' });
    const reloaded = normalizeGrowth(grown.state.growth);
    assert.equal(reloaded.tracks.Da[cfg.tracks.Da], 'learned');

    const view = trackView(grown.state, 'Da');
    assert.equal(view[0].id, cfg.tracks.Da);
    assert.equal(view[0].status, 'learned');
  });

  test(`${cfg.id}: classroom presence, exclusive random events, and nightly LINE templates work`, () => {
    const state = stateFor(cfg.id);
    assert.match(presenceOpening(state).script, new RegExp(`speaker="${cfg.id}"`));
    assert.match(resolveArrival(state, 'idol_classroom').script, new RegExp(cfg.short));
    assert.match(describeIdolOrder(state), new RegExp(cfg.short));
    assert.equal(
      withoutIdolCast(`<beat speaker="${cfg.id}"><display lang="zh">测试</display></beat>`, cfg.id),
      '<beat speaker="旁白"><display lang="zh">测试</display></beat>',
    );

    for (const variant of [0, 1]) {
      const inv = { id: cfg.inviteId, channel: 'invite', variant, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
      const view = incidentView(state, inv);
      assert.ok(view?.title && view?.premise);
      assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, view, { background: 'bg' })).script.includes('<beat'));
    }

    const att = { id: cfg.attachId, channel: 'attach', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
    const attView = incidentView(state, att);
    assert.ok(attView?.title && attView?.premise);
    assert.ok(normalizeChatReply(buildIncidentFallbackScene(state, attView, { background: 'bg' })).script.includes('<beat'));

    const kotone = createSandboxState({ idolId: '藤田琴音' });
    for (const id of ['see_you_tomorrow', 'thank_you', 'exam_nerves', 'cant_sleep']) {
      const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
      const text = incidentView(state, inst).text;
      assert.notEqual(text, incidentView(kotone, inst).text);
    }
    for (const id of cfg.phones) {
      const inst = { id, channel: 'phone', variant: 0, actorId: '', modifiers: [], effects: {}, declineEffects: {} };
      assert.match(incidentView(state, inst)?.text || '', cfg.phoneRe);
    }
  });
}
