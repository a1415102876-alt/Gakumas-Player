/**
 * 初星商店：买东西、送礼、换装、公寓的游戏机对战。
 *
 * - 钱是 state.wallet.coins（委托赚来的初星币）。
 * - 商店的东西记在 state.shop：背包、送礼记录、知道的喜好、身上的衣服、对战记录。
 * - 送礼、首次换上买下的服装和对战会改好感（stats.trust）；好感上限由 sandbox-bond.js 在存档时统一处理。
 * - 每件事都留给 AI 一句话（shopContextLine），之后的对话会接上。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
import {
  CONSOLE_GAME, GIFTS_PER_DAY, GIFT_PREFERENCES, GIFT_STRESS, GIFT_TRUST, OUTFIT_TRUST, SHOP_CATEGORIES, SHOP_ITEMS, TAG_LABELS,
} from './sandbox-shop-catalog.js?v=20261202-game-buff-v1';
import { beatRules } from './sandbox-outing.js?v=20261125-calendar-v1';

const SHOP_ITEM_BY_ID = new Map(SHOP_ITEMS.map((item) => [item.id, item]));

const IDOL_SPEAKER_ALIASES = Object.freeze({
  藤田琴音: ['kotone', 'Kotone', 'fktn', 'ことね'],
  月村手毬: ['temari', 'Temari', 'ttmr', '手毬'],
  花海咲季: ['saki', 'Saki', 'hski', '咲季'],
  秦谷美铃: ['秦谷美鈴', 'misuzu', 'hmsz', '美铃', '美鈴'],
  筱泽广: ['篠澤広', '篠泽广', 'hiro', 'shro', '广', '広'],
  十王星南: ['sena', 'jsna', '星南'],
  花海佑芽: ['ume', 'hume', '佑芽'],
  仓本千奈: ['倉本千奈', 'china', 'kcna', '千奈'],
  葛城莉莉娅: ['葛城リーリヤ', 'lilja', 'kllj', '莉莉娅', 'リーリヤ'],
  紫云清夏: ['紫雲清夏', 'sumika', 'ssmk', '清夏'],
  有村麻央: ['mao', 'amao', '麻央'],
  姬崎莉波: ['姫崎莉波', 'rinami', 'hrnm', '莉波'],
  雨夜燕: ['tsubame', 'atbm', '燕'],
  贺阳燐羽: ['賀陽燐羽', 'rinha', 'krnh', '燐羽'],
});

function text(value, max = 200) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function int(value, fallback = 0) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

function shortName(idolId) {
  const name = text(idolId, 20);
  return name === '藤田琴音' ? '琴音' : name || '担当';
}

function hash(value) {
  let h = 2166136261;
  for (const char of String(value)) {
    h ^= char.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

const REACTION_LABELS = Object.freeze({ love: '非常喜欢', like: '喜欢', normal: '普通', dislike: '不太喜欢' });
export { REACTION_LABELS };

// ---------- 存档 ----------

/** state.shop 的标准形状。 */
export function normalizeShop(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const owned = {};
  for (const [id, count] of Object.entries(source.owned && typeof source.owned === 'object' ? source.owned : {})) {
    if (SHOP_ITEM_BY_ID.has(id) && int(count, 0) > 0) owned[id] = Math.min(99, int(count, 0));
  }
  const wearing = {};
  for (const [idol, id] of Object.entries(source.wearing && typeof source.wearing === 'object' ? source.wearing : {})) {
    const item = SHOP_ITEM_BY_ID.get(id);
    if (item && item.category === 'outfit') wearing[idol] = id;
  }
  const known = {};
  for (const [idol, tags] of Object.entries(source.known && typeof source.known === 'object' ? source.known : {})) {
    known[idol] = Array.isArray(tags) ? [...new Set(tags.filter((tag) => TAG_LABELS[tag]))] : [];
  }
  const giftLog = (Array.isArray(source.giftLog) ? source.giftLog : [])
    .filter((row) => row && SHOP_ITEM_BY_ID.has(row.itemId))
    .map((row) => ({ day: Math.max(1, int(row.day, 1)), idolId: text(row.idolId, 20), itemId: row.itemId, reaction: REACTION_LABELS[row.reaction] ? row.reaction : 'normal', trust: int(row.trust, 0), said: text(row.said, 120) }))
    .slice(-40);
  const games = (Array.isArray(source.games) ? source.games : [])
    .filter((row) => row && ['win', 'lose', 'draw'].includes(row.result))
    .map((row) => ({ day: Math.max(1, int(row.day, 1)), result: row.result, score: text(row.score, 10), said: text(row.said, 120) }))
    .slice(-20);
  const worn = Array.isArray(source.worn) ? source.worn.filter((id) => SHOP_ITEM_BY_ID.has(id)) : [];
  return { owned, wearing, known, giftLog, games, worn: [...new Set(worn)] };
}

function withShop(state, patch) {
  return { ...state, shop: { ...normalizeShop(state?.shop), ...patch } };
}

function coinsOf(state) {
  return Math.max(0, int(state?.wallet?.coins, 0));
}

// ---------- 商品 ----------

/** outfit: 开头的服装读本机导出目录，只有本机有那批文件时才可用（sandbox-home 启动时探测一次）。 */
let localOutfitsAvailable = true;
export function setLocalOutfitsAvailable(value) {
  localOutfitsAvailable = Boolean(value);
}
export function isLocalOutfit(item) {
  return String(item?.costume || '').startsWith('outfit:');
}
function itemAvailable(item) {
  return Boolean(item) && (!isLocalOutfit(item) || localOutfitsAvailable);
}

export function shopItem(id) {
  return SHOP_ITEM_BY_ID.get(id) || null;
}

/** 这个偶像能用的商品（服装只列她的）。 */
export function shopItemsFor(idolId, category = '') {
  return SHOP_ITEMS.filter((item) => (!category || item.category === category) && (!item.idols || item.idols.includes(idolId)) && itemAvailable(item));
}

export function ownedCount(state, id) {
  const item = shopItem(id);
  if (!item) return 0;
  if (item.owned) return 1;
  return normalizeShop(state?.shop).owned[id] || 0;
}

export function ownsUnlock(state, unlock) {
  return SHOP_ITEMS.some((item) => item.unlock === unlock && ownedCount(state, item.id) > 0);
}

export function canBuy(state, id) {
  const item = shopItem(id);
  if (!itemAvailable(item)) return { ok: false, reason: '没有这件商品。' };
  if (item.category !== 'gift' && ownedCount(state, id) > 0) return { ok: false, reason: '已经有了。' };
  if (coinsOf(state) < item.price) return { ok: false, reason: `初星币不够（还差 ${item.price - coinsOf(state)}）。` };
  return { ok: true, reason: '' };
}

export function buyItem(state, id) {
  const check = canBuy(state, id);
  if (!check.ok) return { ok: false, reason: check.reason, state };
  const item = shopItem(id);
  const shop = normalizeShop(state?.shop);
  const owned = { ...shop.owned, [id]: (shop.owned[id] || 0) + 1 };
  return {
    ok: true,
    item,
    state: { ...withShop(state, { owned }), wallet: { ...(state?.wallet || {}), coins: coinsOf(state) - item.price } },
  };
}

// ---------- 送礼 ----------

function preferencesFor(idolId) {
  return GIFT_PREFERENCES[idolId] || { love: [], like: [], dislike: [], note: '' };
}

/** 这件礼物她的反应。不喜欢的标签压过喜欢的。 */
export function giftReaction(idolId, itemId) {
  const item = shopItem(itemId);
  const prefs = preferencesFor(idolId);
  const tags = item?.tags || [];
  if (tags.some((tag) => prefs.dislike.includes(tag))) return 'dislike';
  if (tags.some((tag) => prefs.love.includes(tag))) return 'love';
  if (tags.some((tag) => prefs.like.includes(tag))) return 'like';
  return 'normal';
}

export function giftsToday(state, day = state?.day) {
  return normalizeShop(state?.shop).giftLog.filter((row) => row.day === int(day, 0) && row.idolId === state?.idolId).length;
}

/** 现在能不能送礼。present：担当在不在身边。 */
export function canGiveGift(state, itemId, { present = true } = {}) {
  const item = shopItem(itemId);
  if (!item || item.category !== 'gift') return { ok: false, reason: '这不是礼物。' };
  if (ownedCount(state, itemId) < 1) return { ok: false, reason: '背包里没有这样东西，先买一个。' };
  if (!present) return { ok: false, reason: `${shortName(state?.idolId)}不在身边。找到她再送。` };
  if (giftsToday(state) >= GIFTS_PER_DAY) return { ok: false, reason: '今天已经送过礼物了，明天再送吧。' };
  return { ok: true, reason: '' };
}

/** 送出礼物：扣背包、加好感、记下她的喜好。返回 { state, gift }。 */
export function giveGift(state, itemId) {
  const item = shopItem(itemId);
  const idolId = state?.idolId;
  const shop = normalizeShop(state?.shop);
  const reaction = giftReaction(idolId, itemId);
  const times = shop.giftLog.filter((row) => row.idolId === idolId && row.itemId === itemId).length;
  const base = GIFT_TRUST[reaction] || 0;
  const trust = times > 0 ? Math.floor(base / 2) : base;
  const stress = GIFT_STRESS[reaction] || 0;
  const prefs = preferencesFor(idolId);
  const discovered = (item.tags || []).filter((tag) => [...prefs.love, ...prefs.like, ...prefs.dislike].includes(tag) && !(shop.known[idolId] || []).includes(tag));
  const owned = { ...shop.owned, [itemId]: Math.max(0, (shop.owned[itemId] || 0) - 1) };
  if (!owned[itemId]) delete owned[itemId];
  const gift = { day: Math.max(1, int(state?.day, 1)), idolId, itemId, reaction, trust, stress, said: '' };
  const next = withShop(state, {
    owned,
    known: { ...shop.known, [idolId]: [...new Set([...(shop.known[idolId] || []), ...discovered])] },
    giftLog: [...shop.giftLog, gift].slice(-40),
  });
  const stats = {
    ...(next.stats || {}),
    trust: Math.max(0, Math.min(100, int(next.stats?.trust, 0) + trust)),
    stress: Math.max(0, Math.min(100, int(next.stats?.stress, 0) + stress)),
  };
  return { state: { ...next, stats }, gift: { ...gift, item, times: times + 1, discovered } };
}

/** 记下她收礼时说的话（给之后的对话用）。 */
export function noteGiftSaid(state, said) {
  const shop = normalizeShop(state?.shop);
  if (!shop.giftLog.length) return state;
  const giftLog = shop.giftLog.slice();
  giftLog[giftLog.length - 1] = { ...giftLog.at(-1), said: text(said, 120) };
  return withShop(state, { giftLog });
}

/** 已经摸清的喜好，给商店界面用：tag → love/like/dislike。 */
export function knownPreferences(state, idolId = state?.idolId) {
  const prefs = preferencesFor(idolId);
  const known = normalizeShop(state?.shop).known[idolId] || [];
  const result = {};
  for (const tag of known) {
    if (prefs.dislike.includes(tag)) result[tag] = 'dislike';
    else if (prefs.love.includes(tag)) result[tag] = 'love';
    else if (prefs.like.includes(tag)) result[tag] = 'like';
  }
  return result;
}

/** 商店里给一件礼物标上「她喜欢 / 她不喜欢」：只用已经摸清的喜好。 */
export function knownGiftHint(state, itemId) {
  const known = knownPreferences(state);
  const tags = shopItem(itemId)?.tags || [];
  const hits = tags.map((tag) => known[tag]).filter(Boolean);
  if (!hits.length) return '';
  if (hits.includes('dislike')) return 'dislike';
  if (hits.includes('love')) return 'love';
  return 'like';
}

const REACTION_DIRECTIONS = Object.freeze({
  love: '非常喜欢：惊喜得藏不住，说出为什么喜欢（和她的生活、性格有关的具体理由），可以有点得意忘形。',
  like: '挺高兴：好好道谢，带一点她自己的小反应。',
  normal: '礼貌收下：有点不知道怎么反应，可以说一句客套话或者转移话题。',
  dislike: '不太喜欢：嘴上道谢，但明显在心疼钱或者觉得用不上，会小声吐槽或者开玩笑说想折现。不要让她失礼或生气。',
});

export function buildGiftScenePrompt(state, gift, { background = '', locationLabel = '', scenes = [] } = {}) {
  const idol = shortName(state?.idolId);
  const prefs = preferencesFor(state?.idolId);
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写制作人送给${idol}一件礼物的小片段。${locationLabel ? `地点：${locationLabel}。` : ''}`,
    `【礼物】${gift.item.name}：${gift.item.desc}`,
    `【她的反应】${REACTION_DIRECTIONS[gift.reaction]}`,
    prefs.note ? `【她对礼物的看法】${prefs.note}` : '',
    gift.times > 1 ? `这已经是第 ${gift.times} 次收到这样东西了，反应会淡一些，可以拿这件事开玩笑。` : '',
    shopContextLine(state, { skipLatestGift: true }),
    `在场的偶像（只有这些人能开口）：${state.idolId}（担当）。制作人也在场。`,
    `【这一段】写 1 到 3 个 <beat>，主要是${idol}开口（可以加一句制作人递礼物的台词或旁白）。不要写数值，不要输出 <choice> 或任何标记。`,
    beatRules(background, state.idolId, scenes),
  ].filter(Boolean).join('\n');
}

export function giftFallbackLine(state, gift) {
  const name = gift?.item?.name || '礼物';
  const lines = {
    love: { zh: `诶、${name}！？给我的？……制作人，你太懂我了吧！我会好好珍惜的！`, ja: 'えっ、これ私にですか！？……プロデューサー、分かってますね！大事にします！' },
    like: { zh: `${name}？谢谢制作人！我很开心哦～`, ja: 'ありがとうございます、プロデューサー！嬉しいです～' },
    normal: { zh: `啊，${name}……谢、谢谢！我收下了。`, ja: 'あ、ありがとうございます！いただきますね。' },
    dislike: { zh: `${name}……这个很贵吧？谢谢……不过下次换成能吃的就更好了啦。`, ja: 'これ、高かったですよね……？ありがとうございます……でも次は食べられる物がいいなぁ。' },
  };
  return lines[gift?.reaction] || lines.normal;
}

// ---------- 服装 ----------

export function wearingItem(state, idolId = state?.idolId) {
  const id = normalizeShop(state?.shop).wearing[idolId];
  const item = id ? shopItem(id) : null;
  if (itemAvailable(item) && ownedCount(state, item.id) > 0) return item;
  return shopItemsFor(idolId, 'outfit').find((row) => row.owned) || null;
}

/** 舞台用的服装名（Default 表示不用改）。 */
export function wearingCostume(state, idolId = state?.idolId) {
  return wearingItem(state, idolId)?.costume || 'Default';
}

/** 换上一件衣服（首次换上买下的衣服固定好感 +10）。返回 { ok, state, item, firstTime, trust }。 */
export function equipOutfit(state, id) {
  const item = shopItem(id);
  if (!item || item.category !== 'outfit') return { ok: false, reason: '这不是衣服。', state };
  if (!itemAvailable(item)) return { ok: false, reason: '这件衣服的模型不在这台电脑上。', state };
  if (item.idols && !item.idols.includes(state?.idolId)) return { ok: false, reason: '这件不是她的尺码。', state };
  if (ownedCount(state, id) < 1) return { ok: false, reason: '还没买这件衣服。', state };
  const shop = normalizeShop(state?.shop);
  const firstTime = !item.owned && !shop.worn.includes(id);
  const trust = firstTime ? OUTFIT_TRUST : 0;
  const next = withShop(state, { wearing: { ...shop.wearing, [state.idolId]: id }, worn: [...new Set([...shop.worn, id])] });
  const stats = trust
    ? { ...(next.stats || {}), trust: Math.max(0, Math.min(100, int(next.stats?.trust, 0) + trust)) }
    : next.stats;
  return {
    ok: true,
    item,
    firstTime,
    trust,
    state: trust ? { ...next, stats } : next,
  };
}

export function buildOutfitScenePrompt(state, item, { background = '', locationLabel = '', scenes = [] } = {}) {
  const idol = shortName(state?.idolId);
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写${idol}第一次穿上制作人买的衣服的小片段。${locationLabel ? `地点：${locationLabel}。` : ''}`,
    `【衣服】${item.name}：${item.desc}`,
    `她换好衣服出来给制作人看：先有点害羞或得意，再问制作人好不好看，按她的性格来（${idol}会在意可爱和值多少钱）。`,
    `在场的偶像（只有这些人能开口）：${state.idolId}（担当）。制作人也在场。`,
    `【这一段】写 1 到 3 个 <beat>，主要是${idol}开口。不要写数值，不要输出 <choice> 或任何标记。`,
    beatRules(background, state.idolId, scenes),
  ].filter(Boolean).join('\n');
}

export function outfitFallbackLine(item) {
  return {
    zh: `锵锵～！${item?.name || '新衣服'}，怎么样？……很可爱吧？可爱的话就要说出来哦，制作人！`,
    ja: 'じゃーん！どうですか？……可愛いですよね？可愛いなら言ってくださいよ、プロデューサー！',
  };
}

/**
 * 给剧本里担当的第一个 beat 加上服装（舞台按第一个 beat 的服装一直穿下去）。
 * force=false 时剧本自己写了 costume 的不动；force=true 时会清除 AI 误写的 costume 属性并强制使用当前穿着。
 */
export function injectCostume(script, idolId, costume, { force = false } = {}) {
  const source = String(script ?? '');
  const cleanCostume = String(costume || '').trim().replace(/^outfit:/i, '');
  if (!cleanCostume || cleanCostume === 'Default' || !idolId) return source;
  const names = new Set([idolId, shortName(idolId), ...(IDOL_SPEAKER_ALIASES[idolId] || [])]);
  if (force) {
    let injected = false;
    return source.replace(/<beat\b([^>]*)>/gi, (full, attrs) => {
      const speaker = (attrs.match(/\bspeaker=(?:"([^"]*)"|'([^']*)')/i) || [])[1]
        || (attrs.match(/\bspeaker=(?:"([^"]*)"|'([^']*)')/i) || [])[2] || '';
      if (!names.has(speaker.trim())) return full;
      const stripped = attrs.replace(/\s+costume=(?:"[^"]*"|'[^']*')/gi, '');
      if (!injected) {
        injected = true;
        return `<beat${stripped} costume="${cleanCostume}">`;
      }
      return `<beat${stripped}>`;
    });
  }
  const pattern = /<beat\b([^>]*)>/gi;
  let match;
  while ((match = pattern.exec(source))) {
    const attrs = match[1];
    const speaker = (attrs.match(/\bspeaker="([^"]*)"/) || [])[1] || '';
    if (!names.has(speaker)) continue;
    if (/\bcostume=/.test(attrs)) return source;
    const at = match.index + match[0].length - 1;
    return `${source.slice(0, at)} costume="${costume}"${source.slice(at)}`;
  }
  return source;
}

// ---------- 游戏机对战 ----------

export function gameMove(id) {
  return CONSOLE_GAME.moves.find((move) => move.id === id) || null;
}

/** 一回合的胜负（从玩家角度）。 */
export function roundResult(playerMove, idolMove) {
  if (playerMove === idolMove) return 'draw';
  return gameMove(playerMove)?.beats === idolMove ? 'win' : 'lose';
}

/** 偶像这一回合出什么：按种子随机，落后时按她的打法偏向某一招。 */
export function idolGameMove(idolId, { seed = '', round = 1, playerWins = 0, idolWins = 0 } = {}) {
  const moves = CONSOLE_GAME.moves.map((move) => move.id);
  const roll = hash(`${seed}|${round}`);
  const style = CONSOLE_GAME.styles[idolId];
  if (style?.behind && idolWins < playerWins && roll < 0.5) return style.behind;
  return moves[Math.floor(hash(`${seed}|${round}|pick`) * moves.length) % moves.length];
}

/** 目前的比分和是否结束。rounds：[{ player, idol, result }]。 */
export function gameScore(rounds = []) {
  const playerWins = rounds.filter((row) => row.result === 'win').length;
  const idolWins = rounds.filter((row) => row.result === 'lose').length;
  const done = playerWins >= CONSOLE_GAME.winsNeeded || idolWins >= CONSOLE_GAME.winsNeeded || rounds.length >= CONSOLE_GAME.maxRounds;
  let result = '';
  if (done) result = playerWins > idolWins ? 'win' : playerWins < idolWins ? 'lose' : 'draw';
  return { playerWins, idolWins, done, result, score: `${playerWins}:${idolWins}` };
}

/** 打一回合。返回新的 rounds。 */
export function playGameRound(rounds, playerMove, idolId, seed) {
  const score = gameScore(rounds);
  if (score.done || !gameMove(playerMove)) return rounds;
  const idol = idolGameMove(idolId, { seed, round: rounds.length + 1, playerWins: score.playerWins, idolWins: score.idolWins });
  return [...rounds, { player: playerMove, idol, result: roundResult(playerMove, idol) }];
}

/** 对战结束：减压、加好感、提升三项能力并记下来。 */
export function applyGameResult(state, rounds) {
  const score = gameScore(rounds);
  const result = score.result || 'draw';
  const shop = normalizeShop(state?.shop);
  const bonus = CONSOLE_GAME.stats || {};
  const stats = {
    ...(state?.stats || {}),
    Vo: Math.max(0, int(state?.stats?.Vo, 0) + int(bonus.Vo, 0)),
    Da: Math.max(0, int(state?.stats?.Da, 0) + int(bonus.Da, 0)),
    Vi: Math.max(0, int(state?.stats?.Vi, 0) + int(bonus.Vi, 0)),
    stress: Math.max(0, Math.min(100, int(state?.stats?.stress, 0) + CONSOLE_GAME.stress)),
    trust: Math.max(0, Math.min(100, int(state?.stats?.trust, 0) + (CONSOLE_GAME.trust[result] || 0))),
  };
  const game = { day: Math.max(1, int(state?.day, 1)), result, score: score.score, said: '' };
  return { state: { ...withShop(state, { games: [...shop.games, game].slice(-20) }), stats }, game: { ...game, rounds } };
}

export function noteGameSaid(state, said) {
  const shop = normalizeShop(state?.shop);
  if (!shop.games.length) return state;
  const games = shop.games.slice();
  games[games.length - 1] = { ...games.at(-1), said: text(said, 120) };
  return withShop(state, { games });
}

const RESULT_TEXT = Object.freeze({ win: '制作人赢了', lose: `担当赢了`, draw: '打平了' });

export function buildGameScenePrompt(state, game, { background = '', locationLabel = '', scenes = [] } = {}) {
  const idol = shortName(state?.idolId);
  const style = CONSOLE_GAME.styles[state?.idolId];
  const turns = game.rounds.map((row, index) => `第${index + 1}回合：制作人${gameMove(row.player)?.label}，${idol}${gameMove(row.idol)?.label}，${row.result === 'win' ? '制作人赢' : row.result === 'lose' ? `${idol}赢` : '平手'}`).join('；');
  const past = normalizeShop(state?.shop).games.slice(0, -1).slice(-3);
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写制作人和${idol}在制作人公寓用游戏机打${CONSOLE_GAME.title}的小片段，是训练之余的放松。${locationLabel ? `地点：${locationLabel}。` : ''}`,
    `【对战经过】${turns}。最终比分 ${game.score}（制作人:${idol}），${game.result === 'lose' ? `${idol}赢了` : RESULT_TEXT[game.result]}。`,
    style?.note ? `【她打游戏的样子】${style.note}` : '',
    past.length ? `【以前的对战】${past.map((row) => `第${row.day}日 ${row.score}${row.said ? `，她说「${row.said}」` : ''}`).join('；')}。可以接上以前的胜负。` : '这是第一次一起打游戏。',
    `在场的偶像（只有这些人能开口）：${state.idolId}（担当）。制作人也在场。`,
    `【这一段】写 2 到 4 个 <beat>：对战最后的高潮和结束后的反应，按结果和她的性格来（输了不服气、赢了得意），最后带一点轻松的余韵。不要写数值，不要输出 <choice> 或任何标记。`,
    beatRules(background, state.idolId, scenes),
  ].filter(Boolean).join('\n');
}

export function gameFallbackLine(game) {
  if (game?.result === 'lose') return { zh: '耶～我赢啦！制作人，愿赌服输，下次的可乐饼你请哦！', ja: 'やったー、私の勝ちです！プロデューサー、次のコロッケはおごりですよ！' };
  if (game?.result === 'win') return { zh: '呜……再、再来一局！刚才那是手滑！绝对是手滑！', ja: 'うう……も、もう一回！今のは手が滑っただけです！' };
  return { zh: '平手！？……哼，下次一定分出胜负！', ja: '引き分け！？……次こそ決着つけますからね！' };
}

// ---------- 提示词里的一句 ----------

/** 写进之后的对话：身上的衣服、最近的礼物、最近一次对战。 */
export function shopContextLine(state, { skipLatestGift = false } = {}) {
  const idolId = state?.idolId;
  const idol = shortName(idolId);
  const shop = normalizeShop(state?.shop);
  const lines = [];
  const outfit = wearingItem(state, idolId);
  if (outfit && !outfit.owned) lines.push(`${idol}现在穿着制作人买的「${outfit.name}」。`);
  const gifts = shop.giftLog.filter((row) => row.idolId === idolId);
  const recent = (skipLatestGift ? gifts.slice(0, -1) : gifts).slice(-3);
  if (recent.length) {
    lines.push(`最近收到的礼物：${recent.map((row) => `第${row.day}日 ${shopItem(row.itemId)?.name}（${REACTION_LABELS[row.reaction]}${row.said ? `，她说「${row.said}」` : ''}）`).join('；')}。`);
  }
  const game = shop.games.at(-1);
  if (game) lines.push(`第${game.day}日在制作人公寓打游戏，${game.score}${game.result === 'lose' ? `，${idol}赢了` : game.result === 'win' ? '，制作人赢了' : '，打平'}。`);
  if (!lines.length) return '';
  return `【和制作人之间的小事】${lines.join('')}可以偶尔自然地提起，不要每句都提。`;
}

// ---------- 界面 ----------

export function shopView(state) {
  const idolId = state?.idolId;
  const coins = coinsOf(state);
  const wearing = wearingItem(state, idolId);
  const categories = SHOP_CATEGORIES.map((category) => ({
    ...category,
    items: shopItemsFor(idolId, category.id).map((item) => {
      const count = ownedCount(state, item.id);
      const buy = canBuy(state, item.id);
      return {
        id: item.id,
        group: item.group || '',
        name: item.name,
        desc: item.desc,
        price: item.price,
        count,
        owned: count > 0,
        canBuy: buy.ok,
        buyReason: buy.reason,
        wearing: item.category === 'outfit' && wearing?.id === item.id,
        hint: item.category === 'gift' ? knownGiftHint(state, item.id) : '',
        tags: (item.tags || []).map((tag) => TAG_LABELS[tag]),
      };
    }),
  }));
  const known = Object.entries(knownPreferences(state)).map(([tag, reaction]) => ({ tag, label: TAG_LABELS[tag], reaction, reactionLabel: REACTION_LABELS[reaction] }));
  return { coins, categories, known, giftsLeft: Math.max(0, GIFTS_PER_DAY - giftsToday(state)), console: ownsUnlock(state, 'console') };
}
