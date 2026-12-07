import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyGameResult, buildGameScenePrompt, buildGiftScenePrompt, buyItem, canBuy, canGiveGift, equipOutfit, gameScore, giftReaction, giveGift,
  idolGameMove, injectCostume, knownGiftHint, noteGiftSaid, ownedCount, ownsUnlock, playGameRound, roundResult, setLocalOutfitsAvailable, shopContextLine, shopItemsFor, shopView, wearingCostume,
} from '../sandbox/sandbox-shop.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';

const idol = '藤田琴音';
const rich = (coins = 5000, extra = {}) => {
  const base = createSandboxState({ idolId: idol });
  return { ...base, day: 3, ...extra, wallet: { ...base.wallet, coins }, stats: { ...base.stats, trust: 10, stress: 30 } };
};

test('买东西：扣初星币，礼物能叠，服装和小物件只能买一次', () => {
  let state = rich(400);
  assert.equal(canBuy(state, 'gift_perfume').ok, false);
  assert.match(canBuy(state, 'gift_perfume').reason, /还差 500/);
  state = buyItem(state, 'gift_pudding').state;
  state = buyItem(state, 'gift_pudding').state;
  assert.equal(ownedCount(state, 'gift_pudding'), 2);
  assert.equal(state.wallet.coins, 280);
  state = rich(5000);
  state = buyItem(state, 'goods_console').state;
  assert.equal(ownsUnlock(state, 'console'), true);
  assert.equal(canBuy(state, 'goods_console').ok, false);
  assert.equal(ownedCount(state, 'outfit_casual'), 1, '私服本来就有');
});

test('送礼：按喜好反应，每天一次，再送减半，摸清的喜好会标出来', () => {
  assert.equal(giftReaction(idol, 'gift_rice'), 'love');
  assert.equal(giftReaction(idol, 'gift_pudding'), 'like');
  assert.equal(giftReaction(idol, 'gift_macaron'), 'dislike', '奢侈压过甜食');
  assert.equal(giftReaction('未配置偶像', 'gift_rice'), 'normal');

  let state = buyItem(buyItem(rich(), 'gift_rice').state, 'gift_rice').state;
  assert.equal(canGiveGift(state, 'gift_rice', { present: false }).ok, false);
  assert.equal(knownGiftHint(state, 'gift_croquette'), '', '还没送过就不知道');
  const first = giveGift(state, 'gift_rice');
  assert.equal(first.gift.reaction, 'love');
  assert.equal(first.gift.trust, 5);
  assert.equal(first.gift.stress, -6);
  assert.equal(first.state.stats.trust, 15);
  assert.equal(first.state.stats.stress, 24);
  assert.deepEqual(first.gift.discovered.sort(), ['food', 'practical']);
  assert.equal(knownGiftHint(first.state, 'gift_croquette'), 'love', '送过米就知道她爱吃的');
  assert.match(canGiveGift(first.state, 'gift_rice').reason, /今天已经送过/);
  state = { ...first.state, day: 4 };
  const second = giveGift(state, 'gift_rice');
  assert.equal(second.gift.trust, 2, '同一样东西再送减半');
  assert.equal(second.gift.times, 2);
  assert.equal(ownedCount(second.state, 'gift_rice'), 0);
});

test('换装：第一次穿有反应且固定好感 +10，重复换装不重复加，剧本给她的第一个 beat 加服装', () => {
  let state = rich();
  assert.equal(wearingCostume(state), 'Default');
  assert.equal(equipOutfit(state, 'outfit_solo1').ok, false);
  state = buyItem(state, 'outfit_solo1').state;
  assert.equal(state.stats.trust, 10, '购买本身不加好感');
  const first = equipOutfit(state, 'outfit_solo1');
  assert.equal(first.firstTime, true);
  assert.equal(first.trust, 10);
  assert.equal(first.state.stats.trust, 20, '首次换上买下的衣服固定好感 +10');
  assert.equal(wearingCostume(first.state), 'Solo1');
  const backToCasual = equipOutfit(first.state, 'outfit_casual');
  assert.equal(backToCasual.firstTime, false);
  assert.equal(backToCasual.trust, 0);
  assert.equal(backToCasual.state.stats.trust, 20, '换回自带私服不加好感');
  const second = equipOutfit(backToCasual.state, 'outfit_solo1');
  assert.equal(second.firstTime, false);
  assert.equal(second.trust, 0);
  assert.equal(second.state.stats.trust, 20, '同一件衣服再次换上不重复加好感');
  const capped = equipOutfit(buyItem({ ...second.state, stats: { ...second.state.stats, trust: 95 } }, 'outfit_gym').state, 'outfit_gym');
  assert.equal(capped.trust, 10);
  assert.equal(capped.state.stats.trust, 100, '好感上限为 100');

  const script = '<beat speaker="旁白" cue="idle"><display lang="zh">。</display></beat><beat speaker="藤田琴音" cue="说话"><display lang="zh">嗯</display></beat><beat speaker="藤田琴音"><display lang="zh">啊</display></beat>';
  const dressed = injectCostume(script, idol, 'Solo1');
  assert.equal((dressed.match(/costume="Solo1"/g) || []).length, 1);
  assert.match(dressed, /<beat speaker="藤田琴音" cue="说话" costume="Solo1">/);
  assert.equal(injectCostume(script, idol, 'Default'), script);
  const own = '<beat speaker="藤田琴音" costume="Default">x</beat>';
  assert.equal(injectCostume(own, idol, 'Solo1'), own, '剧本自己写了服装就不动');
  const forced = injectCostume(
    '<beat speaker="旁白">a</beat><beat speaker="藤田琴音" costume="Default">x</beat><beat speaker="藤田琴音" costume="演出服">y</beat>',
    idol,
    'outfit:fktn-cstm-0027',
    { force: true },
  );
  assert.match(forced, /<beat speaker="藤田琴音" costume="fktn-cstm-0027">x<\/beat>/);
  assert.match(forced, /<beat speaker="藤田琴音">y<\/beat>/);
});

test('游戏机对战：三招相克，先赢两局，结果减压加好感', () => {
  assert.equal(roundResult('attack', 'throw'), 'win');
  assert.equal(roundResult('throw', 'guard'), 'win');
  assert.equal(roundResult('guard', 'attack'), 'win');
  assert.equal(roundResult('attack', 'guard'), 'lose');
  assert.equal(roundResult('guard', 'guard'), 'draw');
  assert.equal(idolGameMove(idol, { seed: 's', round: 1 }), idolGameMove(idol, { seed: 's', round: 1 }), '同一个种子出同一招');

  let rounds = [];
  for (let i = 0; i < 10 && !gameScore(rounds).done; i += 1) rounds = playGameRound(rounds, 'attack', idol, 'seed-x');
  const score = gameScore(rounds);
  assert.equal(score.done, true);
  assert.ok(rounds.length <= 5);
  assert.equal(playGameRound(rounds, 'attack', idol, 'seed-x'), rounds, '打完了就不能再打');

  const fixed = [{ player: 'attack', idol: 'guard', result: 'lose' }, { player: 'guard', idol: 'attack', result: 'win' }, { player: 'throw', idol: 'attack', result: 'lose' }];
  const before = rich();
  const result = applyGameResult(before, fixed);
  assert.equal(result.game.result, 'lose');
  assert.equal(result.game.score, '1:2');
  assert.equal(result.state.stats.stress, 18);
  assert.equal(result.state.stats.trust, 20);
  assert.equal(result.state.stats.Vo, before.stats.Vo + 20);
  assert.equal(result.state.stats.Da, before.stats.Da + 20);
  assert.equal(result.state.stats.Vi, before.stats.Vi + 20);
  const prompt = buildGameScenePrompt(result.state, result.game, { background: 'bg' });
  assert.match(prompt, /第1回合：制作人进攻，琴音防守，琴音赢/);
  assert.match(prompt, /最终比分 1:2/);
  assert.match(prompt, /输不起/);
});

test('提示词和之后的对话：礼物、衣服、对战都会被提起', () => {
  let state = buyItem(rich(), 'gift_macaron').state;
  const given = giveGift(state, 'gift_macaron');
  const prompt = buildGiftScenePrompt(given.state, given.gift, { background: 'bg', locationLabel: '家·教室' });
  assert.match(prompt, /【礼物】高级马卡龙礼盒/);
  assert.match(prompt, /心疼钱/);
  assert.match(prompt, /background 固定为 bg/);
  state = noteGiftSaid(given.state, '这个很贵吧……');
  state = equipOutfit(buyItem(state, 'outfit_solo1').state, 'outfit_solo1').state;
  state = applyGameResult(state, [{ player: 'attack', idol: 'throw', result: 'win' }, { player: 'attack', idol: 'throw', result: 'win' }]).state;
  const line = shopContextLine(state);
  assert.match(line, /穿着制作人买的「演出服「世界一可爱的私」」/);
  assert.match(line, /高级马卡龙礼盒（不太喜欢，她说「这个很贵吧……」）/);
  assert.match(line, /2:0，制作人赢了/);
  assert.match(buildSandboxAiContext(state), /【和制作人之间的小事】/);
  assert.equal(shopContextLine(rich()), '');
});

test('商店界面数据', () => {
  const state = buyItem(rich(700), 'gift_rice').state;
  const view = shopView(state);
  assert.equal(view.coins, 480);
  assert.deepEqual(view.categories.map((row) => row.id), ['gift', 'outfit', 'goods']);
  const gifts = view.categories[0].items;
  assert.equal(gifts.find((item) => item.id === 'gift_rice').count, 1);
  assert.equal(gifts.find((item) => item.id === 'gift_perfume').canBuy, false);
  assert.equal(view.categories[1].items.find((item) => item.id === 'outfit_casual').wearing, true);
  assert.equal(view.giftsLeft, 1);
  assert.equal(view.console, false);
});

test('导出的游戏服装：本机有文件才上架，没有就退回私服', () => {
  let state = rich();
  state = buyItem(state, 'outfit_ybb').state;
  const worn = equipOutfit(state, 'outfit_ybb');
  assert.equal(worn.ok, true);
  assert.equal(wearingCostume(worn.state), 'outfit:fktn-cstm-0027');
  assert.ok(shopItemsFor(idol, 'outfit').some((item) => item.id === 'outfit_ybb'));
  setLocalOutfitsAvailable(false);
  try {
    assert.equal(shopItemsFor(idol, 'outfit').some((item) => item.id === 'outfit_ybb'), false);
    assert.equal(wearingCostume(worn.state), 'Default', '文件不在时不让她穿着读不出来的衣服');
    assert.equal(canBuy(rich(), 'outfit_hajime').ok, false);
    assert.equal(equipOutfit(state, 'outfit_ybb').ok, false);
    assert.ok(shopItemsFor(idol, 'outfit').some((item) => item.id === 'outfit_solo1'), 'Solo1 不受影响');
  } finally {
    setLocalOutfitsAvailable(true);
  }
});

test('全部 14 位偶像的现有服装均已入店，带分类 group 且可正常购买换装', () => {
  const fktnOutfits = shopItemsFor('藤田琴音', 'outfit');
  assert.equal(fktnOutfits.length, 46, '藤田琴音全部 46 套服装入店');
  assert.ok(fktnOutfits.every((item) => item.name && item.group), '每套都有名称和 group 分类');

  const hskiOutfits = shopItemsFor('花海咲季', 'outfit');
  assert.equal(hskiOutfits.length, 47, '花海咲季全部 47 套服装入店');
  let sakiState = { ...createSandboxState({ idolId: '花海咲季' }), wallet: { coins: 5000 }, stats: { trust: 10, stress: 20 } };
  assert.equal(wearingCostume(sakiState), 'Default');
  const sakiItem = hskiOutfits.find((item) => item.costume === 'outfit:hski-cstm-0053');
  assert.ok(sakiItem, '花海咲季包含 Campus mode!! 演出服');
  sakiState = buyItem(sakiState, sakiItem.id).state;
  const equipped = equipOutfit(sakiState, sakiItem.id);
  assert.equal(equipped.ok, true);
  assert.equal(equipped.firstTime, true);
  assert.equal(equipped.trust, 10);
  assert.equal(equipped.state.stats.trust, 20);
  assert.equal(wearingCostume(equipped.state), 'outfit:hski-cstm-0053');

  const beat = '<beat speaker="花海咲季" cue="说话"><display lang="zh">走吧</display></beat>';
  assert.match(injectCostume(beat, '花海咲季', 'outfit:hski-cstm-0053'), /costume="outfit:hski-cstm-0053"/);
  const klljBeat = '<beat speaker="葛城リーリヤ" cue="说话"><display lang="zh">好</display></beat>';
  assert.match(injectCostume(klljBeat, '葛城莉莉娅', 'Solo1'), /costume="Solo1"/);
});
