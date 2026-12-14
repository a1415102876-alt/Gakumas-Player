/**
 * 自由沙盒「初星牌店」纯数据与抽包/组卡逻辑（无 DOM 依赖）。
 * - 1 包 = 100 初星币，含 10 张卡
 * - 每张卡出 SSR 概率严格为 1%（0.01）
 * - 组卡规则：30 张标准卡组，普通卡限 2，SSR 限 1，仅限本主将专属 + 中立卡，且不超过已拥有张数
 */

export const TCG_PACK_PRICE = 100;
export const TCG_PACK_SIZE = 10;
export const TCG_SSR_RATE = 0.01;
export const TCG_DECK_SIZE = 30;
export const TCG_NORMAL_COPY_LIMIT = 2;
export const TCG_SSR_COPY_LIMIT = 1;

export const TCG_COMMANDERS = Object.freeze({
  kotone: Object.freeze({
    id: 'kotone',
    name: '藤田琴音',
    monogram: 'KF',
    roleTag: '金币奇迹流',
    accent: '#F37F1C',
    summary: '前期攒金币铺账本，后期开大清仓金币爆发反杀。',
  }),
  saki: Object.freeze({
    id: 'saki',
    name: '花海咲季',
    monogram: 'SH',
    roleTag: '高数值中速流',
    accent: '#EE4E7E',
    summary: '超模高数值中速压制，辅以拆道具与墓地二次冲线。',
  }),
  hiro: Object.freeze({
    id: 'hiro',
    name: '筱泽广',
    monogram: 'HS',
    roleTag: '等差疲劳流',
    accent: '#06B6D4',
    summary: '负分起跑的等差疲劳引擎，靠《光景》与成长衍生卡永动逆袭。',
  }),
});

export const TCG_CARD_ART = Object.freeze({
  k_schedule: './assets/tcg/k_schedule.jpg',
  k_ledger: './assets/tcg/k_ledger.jpg',
  k_contacts: './assets/tcg/k_contacts.jpg',
  k_nightshift: './assets/tcg/k_nightshift.jpg',
  k_cleaning: './assets/tcg/k_cleaning.jpg',
  k_network: './assets/tcg/k_network.jpg',
  k_highpay: './assets/tcg/k_highpay.jpg',
  k_viralpv: './assets/tcg/k_viralpv.jpg',
  k_cute_me: './assets/tcg/k_cute_me.mp4',
  s_protein: './assets/tcg/s_protein.jpg',
  s_startline: './assets/tcg/s_startline.jpg',
  s_training: './assets/tcg/s_training.jpg',
  s_sprint: './assets/tcg/s_sprint.jpg',
  s_warmup: './assets/tcg/s_warmup.jpg',
  s_aura: './assets/tcg/s_aura.jpg',
  s_majesty: './assets/tcg/s_majesty.jpg',
  s_confidence: './assets/tcg/s_confidence.jpg',
  s_fighting: './assets/tcg/s_fighting.mp4',
  h_towel: './assets/tcg/h_towel.jpg',
  h_physics: './assets/tcg/h_physics.jpg',
  h_wrist: './assets/tcg/h_wrist.jpg',
  h_gasp: './assets/tcg/h_gasp.jpg',
  h_fall: './assets/tcg/h_fall.jpg',
  h_breath: './assets/tcg/h_breath.jpg',
  h_challenge: './assets/tcg/h_challenge.jpg',
  h_joy: './assets/tcg/h_joy.jpg',
  h_koukei: './assets/tcg/h_koukei.mp4',
  n_uniform: './assets/tcg/n_uniform.jpg',
  n_drink: './assets/tcg/n_drink.jpg',
  n_mic: './assets/tcg/n_mic.jpg',
  n_vocal: './assets/tcg/n_vocal.jpg',
  n_costume: './assets/tcg/n_costume.jpg',
  n_inspire: './assets/tcg/n_inspire.jpg',
  n_encourage: './assets/tcg/n_encourage.jpg',
  n_glitch: './assets/tcg/n_glitch.jpg',
  n_encore: './assets/tcg/n_encore.jpg',
  n_asari: './assets/tcg/n_asari.jpg',
  n_ace_plan: './assets/tcg/n_ace_plan.jpg',
});

export const TCG_CARDS = Object.freeze([
  // 琴音专属 (9)
  Object.freeze({ id: 'k_schedule', name: '兼职排班表', type: 'prop', cost: 1, ssr: false, faction: 'kotone', tag: '专属', desc: '回合开始时，获得 1 枚金币。' }),
  Object.freeze({ id: 'k_ledger', name: '精装账本', type: 'prop', cost: 2, ssr: false, faction: 'kotone', tag: '专属', desc: '每触发 1 次消耗金币的效果，+3 PT。' }),
  Object.freeze({ id: 'k_contacts', name: '人脉通讯录', type: 'prop', cost: 2, ssr: false, faction: 'kotone', tag: '专属', desc: '进场抽 1 张牌；离场进入墓地时，+2 金币。' }),
  Object.freeze({ id: 'k_nightshift', name: '便利店夜班', type: 'skill', cost: 1, ssr: false, faction: 'kotone', tag: '专属', desc: '获得 2 枚金币。' }),
  Object.freeze({ id: 'k_cleaning', name: '甜点兼职', type: 'skill', cost: 1, ssr: false, faction: 'kotone', tag: '专属', desc: '获得 1 枚金币，抽 1 张牌。' }),
  Object.freeze({ id: 'k_network', name: '人脉经营', type: 'skill', cost: 1, ssr: false, faction: 'kotone', tag: '专属', desc: '耗 1 金币，抽 2 张牌（每回合限 1 次）。' }),
  Object.freeze({ id: 'k_highpay', name: '高薪通告', type: 'skill', cost: 2, ssr: false, faction: 'kotone', tag: '专属', desc: '耗 2 金币，下回合开始时获得 5 枚金币。' }),
  Object.freeze({ id: 'k_viralpv', name: '爆红 PV', type: 'skill', cost: 2, ssr: false, faction: 'kotone', tag: '专属', desc: '耗 2 金币，+12 PT；本回合已花过金币则再 +6 PT。' }),
  Object.freeze({ id: 'k_cute_me', name: '世界第一可爱的我', type: 'skill', cost: 3, ssr: true, faction: 'kotone', tag: 'SSR', desc: '耗尽所有金币(≥1)，+4 PT，每耗 1 枚额外 +3 PT。' }),

  // 咲季专属 (9)
  Object.freeze({ id: 's_protein', name: '特制高蛋白糊糊', type: 'prop', cost: 2, ssr: false, faction: 'saki', tag: '专属', desc: '你打出的所有技能卡演出分 +2 PT。' }),
  Object.freeze({ id: 's_startline', name: '首席的起跑线', type: 'prop', cost: 1, ssr: false, faction: 'saki', tag: '专属', desc: '回合结束时，若总分高于对手，+3 PT。' }),
  Object.freeze({ id: 's_training', name: '魔鬼训练计划', type: 'prop', cost: 2, ssr: false, faction: 'saki', tag: '专属', desc: '每回合打出的第 2 张技能卡，额外 +5 PT。' }),
  Object.freeze({ id: 's_sprint', name: '晨间冲刺', type: 'skill', cost: 1, ssr: false, faction: 'saki', tag: '专属', desc: '获得 5 PT。' }),
  Object.freeze({ id: 's_warmup', name: '全力热身', type: 'skill', cost: 1, ssr: false, faction: 'saki', tag: '专属', desc: '获得 6 PT，抽 1 张牌。' }),
  Object.freeze({ id: 's_aura', name: '压倒性气场', type: 'skill', cost: 2, ssr: false, faction: 'saki', tag: '专属', desc: '获得 9 PT。' }),
  Object.freeze({ id: 's_majesty', name: '首席的威严', type: 'skill', cost: 2, ssr: false, faction: 'saki', tag: '专属', desc: '获得 13 PT；若总分领先对手，再 +3 PT。' }),
  Object.freeze({ id: 's_confidence', name: '绝对的自信', type: 'skill', cost: 3, ssr: false, faction: 'saki', tag: '专属', desc: '获得 18 PT。' }),
  Object.freeze({ id: 's_fighting', name: 'Fighting My Way', type: 'skill', cost: 4, ssr: true, faction: 'saki', tag: 'SSR', desc: '+22 PT；墓地每有 1 张技能卡额外 +1 PT(上限+8)。' }),

  // 筱泽广专属 (9)
  Object.freeze({ id: 'h_towel', name: '冰敷毛巾', type: 'prop', cost: 1, ssr: false, faction: 'hiro', tag: '专属', desc: '你受到的疲劳伤害 -2（最低 1 点，仍计入疲劳）。' }),
  Object.freeze({ id: 'h_physics', name: '物理笔记本', type: 'prop', cost: 2, ssr: false, faction: 'hiro', tag: '专属', desc: '每当你受到疲劳时，牌库顶 2 张送入墓地并 +3 PT。' }),
  Object.freeze({ id: 'h_wrist', name: '超重负荷护腕', type: 'prop', cost: 1, ssr: false, faction: 'hiro', tag: '专属', desc: '回合开始受 1 次疲劳并 +2 PT；离场时墓地 3 张洗回牌库。' }),
  Object.freeze({ id: 'h_gasp', name: '气喘吁吁的冲刺', type: 'skill', cost: 1, ssr: false, faction: 'hiro', tag: '专属', desc: '受到 1 次疲劳，抽 2 张牌，然后弃置 1 张手牌。' }),
  Object.freeze({ id: 'h_fall', name: '淋雨的快感', type: 'skill', cost: 1, ssr: false, faction: 'hiro', tag: '专属', desc: '+2 PT；若本回合已受过疲劳，再 +4 PT 且送墓 2 张。' }),
  Object.freeze({ id: 'h_breath', name: '极限呼吸法', type: 'skill', cost: 2, ssr: false, faction: 'hiro', tag: '专属', desc: '本回合疲劳扣分为 0（仍累计次数），+4 PT，抽 1 张牌。' }),
  Object.freeze({ id: 'h_challenge', name: '不合时宜的挑战', type: 'skill', cost: 2, ssr: false, faction: 'hiro', tag: '专属', desc: '受到 1 次疲劳，+10 PT；若总分落后，再 +4 PT。' }),
  Object.freeze({ id: 'h_joy', name: '逆境的愉悦', type: 'skill', cost: 3, ssr: false, faction: 'hiro', tag: '专属', desc: '+6 PT；本局每受 1 次疲劳额外 +2 PT（上限 +14）。' }),
  Object.freeze({ id: 'h_koukei', name: '光景 (Koukei)', type: 'skill', cost: 3, ssr: true, faction: 'hiro', tag: 'SSR', desc: '将衍生卡《未竟的舞步》加入手牌；若其已在墓地，改为回收墓地任意 1 张牌并本回合 -1 费。' }),

  // 中立通用 (11)
  Object.freeze({ id: 'n_uniform', name: '初星训练服', type: 'prop', cost: 1, ssr: false, faction: 'neutral', tag: '中立', desc: '进场 +2 PT；离场进入墓地时，抽 1 张牌。' }),
  Object.freeze({ id: 'n_drink', name: '能量饮料', type: 'prop', cost: 1, ssr: false, faction: 'neutral', tag: '中立', desc: '进场时，本回合回复 1 点行动点，抽 1 张牌。' }),
  Object.freeze({ id: 'n_mic', name: '定制舞台麦', type: 'prop', cost: 2, ssr: false, faction: 'neutral', tag: '中立', desc: '你每回合打出的第 1 张牌，费用 -1。' }),
  Object.freeze({ id: 'n_vocal', name: '基础发声', type: 'skill', cost: 1, ssr: false, faction: 'neutral', tag: '中立', desc: '获得 4 PT。' }),
  Object.freeze({ id: 'n_costume', name: '临时换装', type: 'skill', cost: 1, ssr: false, faction: 'neutral', tag: '中立', desc: '弃置己方 1 个道具（触发离场），抽 2 张牌，+2 PT。' }),
  Object.freeze({ id: 'n_inspire', name: '突发灵感', type: 'skill', cost: 2, ssr: false, faction: 'neutral', tag: '中立', desc: '抽 2 张牌。' }),
  Object.freeze({ id: 'n_encourage', name: '制作人的鼓励', type: 'skill', cost: 2, ssr: false, faction: 'neutral', tag: '中立', desc: '获得 7 PT，回复 1 点行动点。' }),
  Object.freeze({ id: 'n_glitch', name: '突发设备故障', type: 'skill', cost: 2, ssr: false, faction: 'neutral', tag: '中立', desc: '破坏对手 1 个道具，+3 PT。' }),
  Object.freeze({ id: 'n_encore', name: '全力安可', type: 'skill', cost: 3, ssr: false, faction: 'neutral', tag: '中立', desc: '获得 12 PT。' }),
  Object.freeze({ id: 'n_asari', name: '亚砂里老师的教案', type: 'prop', cost: 2, ssr: true, faction: 'neutral', tag: 'SSR', desc: '进场抽 2 张牌；回合开始时抽 1 张并 +2 PT。' }),
  Object.freeze({ id: 'n_ace_plan', name: '制作人的王牌企划', type: 'skill', cost: 2, ssr: true, faction: 'neutral', tag: 'SSR', desc: '从墓地回收 1 张非王牌技能卡入手，+4 PT。' }),
]);

const CARD_MAP = new Map(TCG_CARDS.map((c) => [c.id, c]));
const SSR_POOL = Object.freeze(TCG_CARDS.filter((c) => c.ssr));
const NORMAL_POOL = Object.freeze(TCG_CARDS.filter((c) => !c.ssr));

export function tcgCardById(id) {
  return CARD_MAP.get(String(id || '').trim()) || null;
}

export function tcgCopyLimit(card) {
  return card?.ssr ? TCG_SSR_COPY_LIMIT : TCG_NORMAL_COPY_LIMIT;
}

export function tcgCardsForCommander(commanderId) {
  return TCG_CARDS.filter((c) => c.faction === commanderId || c.faction === 'neutral');
}

export function normalizeTcgState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const collection = {};
  if (src.collection && typeof src.collection === 'object') {
    for (const [id, qty] of Object.entries(src.collection)) {
      const n = Math.max(0, Math.min(999, Math.round(Number(qty) || 0)));
      if (n > 0 && CARD_MAP.has(id)) collection[id] = n;
    }
  }
  const decks = {};
  for (const cid of Object.keys(TCG_COMMANDERS)) {
    const list = Array.isArray(src.decks?.[cid]) ? src.decks[cid] : [];
    const counts = {};
    const clean = [];
    for (const id of list) {
      const card = CARD_MAP.get(id);
      if (!card) continue;
      if (card.faction !== cid && card.faction !== 'neutral') continue;
      const owned = Number(collection[id]) || 0;
      const used = counts[id] || 0;
      if (used >= tcgCopyLimit(card) || used >= owned) continue;
      if (clean.length >= TCG_DECK_SIZE) break;
      counts[id] = used + 1;
      clean.push(id);
    }
    decks[cid] = clean;
  }
  const activeCommander = TCG_COMMANDERS[src.activeCommander] ? src.activeCommander : 'kotone';
  const rawStats = src.stats && typeof src.stats === 'object' ? src.stats : {};
  const wins = Math.max(0, Math.round(Number(rawStats.wins) || 0));
  const losses = Math.max(0, Math.round(Number(rawStats.losses) || 0));
  return {
    collection,
    decks,
    activeCommander,
    packsOpened: Math.max(0, Math.round(Number(src.packsOpened) || 0)),
    stats: { wins, losses, matches: Math.max(wins + losses, Math.round(Number(rawStats.matches) || 0)) },
  };
}

/** 抽一包（10 张，单张 SSR 概率严格为 1%）。 */
export function rollTcgPack(random = Math.random) {
  const cards = [];
  for (let i = 0; i < TCG_PACK_SIZE; i += 1) {
    const isSsr = random() < TCG_SSR_RATE;
    const pool = isSsr ? SSR_POOL : NORMAL_POOL;
    const picked = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
    cards.push(picked);
  }
  return cards;
}

export const TCG_DUEL_REWARDS = Object.freeze({
  minutes: 15,
  winCoins: 80,
  loseCoins: 20,
  winAffection: 2,
  loseAffection: 1,
});

/** 返回当前可用于对战的满编（30 张）主将 ID；优先 activeCommander。 */
export function tcgReadyCommander(tcgState) {
  const tcg = normalizeTcgState(tcgState);
  if ((tcg.decks[tcg.activeCommander] || []).length >= TCG_DECK_SIZE) return tcg.activeCommander;
  for (const cid of Object.keys(TCG_COMMANDERS)) {
    if ((tcg.decks[cid] || []).length >= TCG_DECK_SIZE) return cid;
  }
  return '';
}

export const TCG_GWENT_OPENERS = Object.freeze([
  '「……先别管刚才在聊什么了。来把初星牌吧？」',
  '「这事确实很要紧……不过在此之前，来盘初星牌如何？」',
  '「我知道现在气氛很微妙，但——要不要先打一局初星牌？」',
  '「千言万语不如牌桌见真章。来把初星牌吧？」',
]);

const IDOL_DUEL_PROFILES = Object.freeze({
  fktn: {
    commander: 'kotone',
    nodAction: '眨了眨眼，随即极其熟练地从包里摸出用橡皮筋捆着的牌盒，用力点了点头。',
    nodLine: '「诶！？现在吗！？……唔、好吧！赢了的话等下请我喝饮料哦！」',
    winNotice: '琴音鼓起腮帮把牌收进盒子里，小声嘀咕着下次一定要靠运营翻盘。',
    loseNotice: '琴音得意地晃着卡盒，笑得眼睛眯成了一条缝。',
  },
  hski: {
    commander: 'saki',
    nodAction: '话说到一半突然停住，目光锁定你手里的牌盒，战意瞬间拉满地点了点头。',
    nodLine: '「哦？突然约战吗！不管刚才在说什么，胜负决不能退让！」',
    winNotice: '咲季双臂抱胸点点头：「这一局是你技高一筹，下次我可不会再输！」',
    loseNotice: '咲季露出标志性的自信笑容：「哼哼，首席的实力连牌桌上也是一样！」',
  },
  ttmr: {
    commander: 'saki',
    nodAction: '面无表情地盯了你三秒，叹了口气，却还是默默拉过椅子坐了下来。',
    nodLine: '「……哈？你这人怎么突然掏出牌来。……行吧，别输了又找借口。」',
    winNotice: '手毬别过脸去把牌叠整齐，耳尖微微泛红地嘟囔着“刚才只是手牌卡了”。',
    loseNotice: '手毬轻哼一声，嘴角却藏不住一丝小小的得意。',
  },
  shro: {
    commander: 'hiro',
    nodAction: '微微歪了歪头，安静地沉默了两秒，随后极为认真地点了点头。',
    nodLine: '「……嗯。正好，我也想试试看，现在抽牌会是什么感觉。」',
    winNotice: '广看着空荡荡的牌库轻轻笑了：「输掉的感觉……也很有意思。」',
    loseNotice: '广把最后一张牌轻轻放下，眼中闪着奇异的满足感。',
  },
  hmsz: {
    commander: 'hiro',
    nodAction: '慢悠悠地呼出一口气，连话题都没接，只是微微笑着点了点头。',
    nodLine: '「……呼。话题先放一边吧，既然你把牌盒都掏出来了，那就来一局。」',
    winNotice: '美铃托着下巴笑了笑：「制作人打牌的时候，比平时还要认真呢。」',
    loseNotice: '美铃慢条斯理地收起手牌：「看来今天也是我的步调呢，制作人。」',
  },
  amao: {
    commander: 'saki',
    nodAction: '先是一愣，随即爽朗地笑了一声，干脆利落地颔首应战。',
    nodLine: '「哈哈，说打就打吗？没问题，王子可不会拒绝任何挑战！」',
    winNotice: '麻央潇洒地拍了拍你的肩膀：「漂亮的一局！下次换我来攻擂。」',
    loseNotice: '麻央笑着收起牌桌：「承让了，制作人！刚才那波节奏很精彩哦。」',
  },
  kllj: {
    commander: 'hiro',
    nodAction: '眼睛亮了一下，像接到重要任务一样郑重地点了点头。',
    nodLine: '「初星牌对决吗？我最近刚好研究过卡组，请多指教！」',
    winNotice: '莉莉娅认真地记下刚才的关键回合：「制作人的出牌思路好厉害！」',
    loseNotice: '莉莉娅开心地合起双手：「太好了，特训的成果派上用场了！」',
  },
  kcna: {
    commander: 'kotone',
    nodAction: '虽然完全没跟上话题跳跃，但还是充满干劲地重重点了点头！',
    nodLine: '「哇！突然要打牌了吗！？请务必让我全力以赴！」',
    winNotice: '千奈虽然输了却依旧眼睛闪闪发光：「好厉害！下次请教我怎么组卡吧！」',
    loseNotice: '千奈激动得差点跳起来：「我、我竟然赢过制作人了！」',
  },
  ssmk: {
    commander: 'kotone',
    nodAction: '挑了挑眉，嘴角勾起一抹看穿一切的笑，干脆地点了点头。',
    nodLine: '「诶～这时候突然来一句打牌？行啊，陪你玩一局咯♪」',
    winNotice: '清夏吐了吐舌头：「居然被制作人反杀啦，真有两下子嘛。」',
    loseNotice: '清夏得意地比了个耶：「嘿嘿，看来还是我手气更旺一点哦♪」',
  },
  hrnm: {
    commander: 'hiro',
    nodAction: '先是温柔地笑出声，随后像照顾孩子般无奈又宠溺地点了点头。',
    nodLine: '「呵呵，真是拿制作人没办法呢……好呀，姐姐陪你打一局。」',
    winNotice: '莉波柔和地鼓了鼓掌：「制作人赢了呢，要不要顺便泡杯茶休息一下？」',
    loseNotice: '莉波抿嘴笑着把牌收好：「不小心认真起来了，下次再一起玩吧。」',
  },
  hume: {
    commander: 'saki',
    nodAction: '双眼瞬间放光，二话不说拍着桌子猛点头！',
    nodLine: '「好耶！姐姐教我的卡组终于派上用场了！制作人放马过来吧！」',
    winNotice: '佑芽鼓起干劲握紧拳头：「呜哇好可惜！等我再去抽两包卡来复仇！」',
    loseNotice: '佑芽高举双手欢呼：「赢啦！我要立刻回去告诉姐姐！」',
  },
  jsna: {
    commander: 'saki',
    nodAction: '优雅地停顿了半拍，随即唇角微扬，从容不迫地点了点头。',
    nodLine: '「呵呵，突如其来的“初星牌”邀约吗？一番星随时奉陪。」',
    winNotice: '星南饶有兴致地看着你的卡组：「真是出人意料的构筑，值得记上一笔。」',
    loseNotice: '星南优雅地收拢卡牌：「牌桌如舞台，看来制作人还需再磨炼一番呢。」',
  },
  atbm: {
    commander: 'saki',
    nodAction: '眉头微挑，沉默着审视了你一秒，随即干脆地点了下头。',
    nodLine: '「……莫名其妙的时机。不过既然下战书了，我没理由回避。」',
    winNotice: '燕抱臂颔首：「构筑很扎实。下次我会带着更强的牌组来。」',
    loseNotice: '燕利落地整理好卡盒：「胜负已分。现在可以回到正题了吧？」',
  },
});

export function tcgOpponentProfile(idolId) {
  return IDOL_DUEL_PROFILES[idolId] || {
    commander: 'kotone',
    nodAction: '沉默了半秒，随后极其认真地点了点头，默默坐上了牌桌。',
    nodLine: '「……既然你掏出牌盒了，那就先来一局吧。」',
    winNotice: '对方若有所思地收起了牌盒。',
    loseNotice: '对方心满意足地收起了牌盒。',
  };
}
