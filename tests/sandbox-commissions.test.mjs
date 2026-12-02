import test from 'node:test';
import assert from 'node:assert/strict';
import { createSandboxState, normalizeSandboxState } from '../sandbox/sandbox-core.js?v=20261029-commission-v1';
import { normalizeChatReply } from '../beat-chat.js';
import {
  buildCommissionPlanPrompt,
  buildCommissionResultFallback,
  buildCommissionResultPrompt,
  buildCommissionSceneFallback,
  buildCommissionScenePrompt,
  commissionBoardFromPool,
  commissionChoiceForText,
  commissionsNeedPlan,
  emptyCommissionBoard,
  parseCommissionBoard,
  rememberCommissionScene,
  resolveCommissionLocation,
  setActiveCommission,
  settleCommission,
  tierForCommissionChoice,
} from '../sandbox/sandbox-commissions.js?v=20261202-commission-fix-v1';

test('a fresh save has an empty commission board and needs one for the day', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  assert.equal(state.commissions.slots.length, 0);
  assert.equal(commissionsNeedPlan(state.commissions, 1), true);
  const saved = normalizeSandboxState(state);
  assert.equal(saved.commissions.day, 1);
  assert.equal(commissionsNeedPlan(commissionBoardFromPool({ day: 1, idolName: '藤田琴音', fame: 0 }), 2), true);
});

test('the static board copies the old sandbox pool: three commercial jobs, one diet when available', () => {
  const board = commissionBoardFromPool({ day: 4, idolName: '花海咲季', fame: 0 });
  assert.equal(board.slots.length, 3);
  assert.equal(board.source, 'static');
  assert.ok(board.slots.some((slot) => slot.tag === 'diet'));
  for (const slot of board.slots) {
    assert.match(slot.locationId, /^outing_/);
    assert.ok(slot.title);
    assert.equal(slot.status, 'open');
  }
  assert.deepEqual(resolveCommissionLocation({ locationId: 'shopping_mall' }), {
    locationId: 'outing_mall',
    locationName: '购物中心',
  });
});

test('an ai board is padded to three and keeps the commercial location ids', () => {
  const text = `【初星支线开始】
{"quests":[{"title":"商场中庭迷你舞台","desc":"近邻商场邀请担当在中庭完成两首短曲。","tag":"stage","locationId":"shopping_mall"}]}
【初星支线结束】`;
  const board = parseCommissionBoard(text, { day: 2, idolName: '藤田琴音', fame: 0 });
  assert.equal(board.slots.length, 3);
  assert.equal(board.slots[0].locationId, 'outing_mall');
  assert.equal(board.slots[0].source, 'ai');
  assert.equal(board.source, 'ai');
  assert.equal(commissionsNeedPlan(board, 2), false);
  const prompt = buildCommissionPlanPrompt({ idolName: '藤田琴音', day: 2, fame: 0 });
  assert.match(prompt, /今日 3 条/);
  assert.match(prompt, /shopping_street/);
  assert.match(prompt, /禁止写成以下类型/);
});

test('the four on-site actions settle in the old order and pay the frontend reward', () => {
  assert.deepEqual(
    [0, 1, 2, 3].map((index) => tierForCommissionChoice(index)),
    ['pass_low', 'pass', 'perfect', 'fail'],
  );
  const board = commissionBoardFromPool({ day: 1, idolName: '藤田琴音', fame: 0 });
  const scene = buildCommissionSceneFallback(board.slots[0], '藤田琴音');
  const armed = rememberCommissionScene(board, 0, scene.options);
  assert.equal(armed.ok, true);
  const choice = commissionChoiceForText(armed.board, scene.options[1]);
  assert.equal(choice.tier, 'pass');
  const state = createSandboxState({ idolId: '藤田琴音' });
  state.commissions = armed.board;
  state.time.clockMinutes = 9 * 60;
  const settled = settleCommission(state, choice.slotIndex, choice.tier);
  assert.equal(settled.ok, true);
  assert.equal(settled.state.wallet.coins, 280);
  assert.equal(settled.state.wallet.fame, 6);
  assert.equal(settled.state.stats.trust, 5);
  assert.equal(settled.state.time.clockMinutes, 11 * 60);
  assert.equal(settled.state.commissions.slots[0].status, 'done');
  assert.equal(settled.state.dailyTimeline.at(-1).kind, 'commission');
  assert.equal(settleCommission(settled.state, 0, 'pass').ok, false);
  const active = setActiveCommission(settled.state.commissions, 1);
  assert.equal(active.ok, true);
  assert.equal(active.board.activeSlotIndex, 1);
});

test('a finished day board is replaced by an empty board for the next day', () => {
  const state = createSandboxState({ idolId: '藤田琴音', day: 2 });
  state.commissions = emptyCommissionBoard(2);
  const saved = normalizeSandboxState(state);
  assert.equal(saved.commissions.day, 2);
  assert.equal(saved.commissions.slots.length, 0);
  assert.equal(commissionsNeedPlan(saved.commissions, 2), true);
});

test('commission scene/result prompts and fallbacks follow Beat format with explicit background', () => {
  const board = commissionBoardFromPool({ day: 2, idolName: '藤田琴音', fame: 0 });
  const slot = board.slots[0];
  const bg = 'env_2d_adv_shopping-street-00-noon.png';

  const openPrompt = buildCommissionScenePrompt({
    idolName: '藤田琴音',
    day: 2,
    clockLabel: '下午 15:00',
    slot,
    locationLabel: '商店街',
    locationDescription: '站前商店街',
    background: bg,
  });
  assert.match(openPrompt, /\[HATSU_OUTPUT_MODE:BEAT_CHAT\]/);
  assert.match(openPrompt, new RegExp(bg.replace('.', '\\.')));
  assert.match(openPrompt, /<beat speaker="藤田琴音"/);
  assert.match(openPrompt, /<choice><option>/);

  const openFallback = buildCommissionSceneFallback(slot, '藤田琴音', { background: bg });
  assert.match(openFallback.script, new RegExp(`background="${bg.replace('.', '\\.')}"`));
  const parsedOpen = normalizeChatReply(openFallback.source, { background: bg, preserveStaging: true });
  assert.equal(parsedOpen.ok, true);
  assert.equal(parsedOpen.options.length, 4);

  const resultPrompt = buildCommissionResultPrompt({
    idolName: '藤田琴音',
    day: 2,
    clockLabel: '下午 15:00',
    slot,
    tier: 'perfect',
    choiceText: '临时加一段亮点',
    background: bg,
  });
  assert.match(resultPrompt, /\[HATSU_OUTPUT_MODE:BEAT_CHAT\]/);
  assert.match(resultPrompt, new RegExp(bg.replace('.', '\\.')));
  assert.match(resultPrompt, /<sns_buzz>/);

  const resultFallback = buildCommissionResultFallback(slot, 'perfect', '藤田琴音', { background: bg });
  assert.match(resultFallback, new RegExp(`background="${bg.replace('.', '\\.')}"`));
  assert.equal(normalizeChatReply(resultFallback, { background: bg, preserveStaging: true }).ok, true);
});
