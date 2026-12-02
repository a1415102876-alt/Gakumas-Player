/**
 * 初星商店的数据。商品、价格、偶像的喜好都在这里，可以直接改。
 *
 * 商品分三类：
 * - gift   礼物：买来放进背包，每天可以送担当一样。按她的喜好决定反应和好感。
 * - outfit 服装：买了就一直有，在商店的「衣柜」里换上。costume 是舞台能识别的服装名：
 *          Default 私服、Solo1，或者导出的游戏服装 outfit:<key>（key 见 outfit-catalog.json
 *          或 换装清单.md，琴音一共 46 套，例如 outfit:fktn-cstm-0027）。
 *          outfit: 开头的服装从本机导出目录读取，本机没有那批文件时商店会自动隐藏它们。
 * - goods  小物件：买了就一直有。unlock 写解锁什么（console = 制作人公寓的游戏机）。
 *
 * tags 用来对照偶像的喜好，见 GIFT_PREFERENCES。
 */
import { OUTFIT_GROUPS, OUTFIT_SHOP_ITEMS } from './sandbox-shop-outfits.js?v=20261202-all-outfits-v1';

export { OUTFIT_GROUPS };

export const SHOP_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'gift', label: '礼物', en: 'GIFT', hint: '每天可以送担当一样。她的喜好要送过才知道。' }),
  Object.freeze({ id: 'outfit', label: '服装', en: 'WARDROBE', hint: '买下以后在这里换上，第一次换上固定好感 +10，她会穿着出现在之后的剧情里。' }),
  Object.freeze({ id: 'goods', label: '小物件', en: 'GOODS', hint: '放在制作人公寓里的东西，会解锁新的相处方式。' }),
]);

export const TAG_LABELS = Object.freeze({
  food: '能填饱肚子的东西',
  sweets: '甜食',
  practical: '实用的东西',
  cute: '可爱的小东西',
  music: '和唱歌有关的东西',
  fitness: '运动用品',
  luxury: '贵的奢侈品',
});

export const SHOP_ITEMS = Object.freeze([
  // ---- 礼物 ----
  Object.freeze({ id: 'gift_pudding', category: 'gift', name: '便利店布丁', price: 60, tags: Object.freeze(['sweets']), desc: '便利店冷柜里最常见的那种，三连装。' }),
  Object.freeze({ id: 'gift_croquette', category: 'gift', name: '商店街的可乐饼', price: 80, tags: Object.freeze(['food']), desc: '肉铺现炸的，刚出锅很烫。' }),
  Object.freeze({ id: 'gift_throat', category: 'gift', name: '润喉糖', price: 120, tags: Object.freeze(['practical', 'music']), desc: '练声以后含一颗，喉咙会舒服很多。' }),
  Object.freeze({ id: 'gift_rice', category: 'gift', name: '特价大米 5kg', price: 220, tags: Object.freeze(['food', 'practical']), desc: '超市限时特价，扛回去有点沉。' }),
  Object.freeze({ id: 'gift_hairclip', category: 'gift', name: '星星发夹', price: 260, tags: Object.freeze(['cute']), desc: '杂货店里闪闪发亮的发夹。' }),
  Object.freeze({ id: 'gift_bottle', category: 'gift', name: '保温水壶', price: 300, tags: Object.freeze(['practical', 'fitness']), desc: '练习时能一直装着温水。' }),
  Object.freeze({ id: 'gift_macaron', category: 'gift', name: '高级马卡龙礼盒', price: 600, tags: Object.freeze(['sweets', 'luxury']), desc: '百货店地下的名店，一盒十二个。' }),
  Object.freeze({ id: 'gift_perfume', category: 'gift', name: '名牌香水', price: 900, tags: Object.freeze(['luxury']), desc: '专柜小姐说是今年最受欢迎的香型。' }),

  // ---- 服装（全 14 位偶像自带服装 + Solo1 + 全部导出的游戏服装，见 sandbox-shop-outfits.js） ----
  ...OUTFIT_SHOP_ITEMS,

  // ---- 小物件 ----
  Object.freeze({ id: 'goods_console', category: 'goods', name: '家用游戏机', price: 1200, unlock: 'console', desc: '放在制作人公寓。放学后或傍晚可以邀她来对战一局：压力 -12、好感 +10、Vo/Da/Vi 各 +20。' }),
]);

/**
 * 偶像的喜好。love 非常喜欢 / like 喜欢 / dislike 不喜欢；没写到的标签算普通。
 * note 写给 AI：她为什么喜欢或不喜欢这些。
 */
export const GIFT_PREFERENCES = Object.freeze({
  藤田琴音: Object.freeze({
    love: Object.freeze(['food', 'practical']),
    like: Object.freeze(['sweets', 'cute', 'music']),
    dislike: Object.freeze(['luxury']),
    note: '家里不宽裕，她对能吃、能用、能省钱的东西最没有抵抗力，会想到带回去给弟妹；可爱的东西也喜欢。太贵的东西会让她先心疼钱，甚至想“能不能折现”。',
  }),
});

/** 送礼的好感与减压：按反应分档。同一样东西再送，好感减半。 */
export const GIFT_TRUST = Object.freeze({ love: 5, like: 3, normal: 1, dislike: 0 });
export const GIFT_STRESS = Object.freeze({ love: -6, like: -3, normal: -1, dislike: 0 });

/** 送衣服（首次换上买下的服装）固定增加的好感。 */
export const OUTFIT_TRUST = 10;

/** 每天能送几次礼物。 */
export const GIFTS_PER_DAY = 1;

/** 制作人公寓的游戏机对战。 */
export const CONSOLE_GAME = Object.freeze({
  title: '格斗游戏对战',
  locationId: 'outing_producer_home',
  // 先赢两局获胜；平局重来，最多打这么多回合。
  winsNeeded: 2,
  maxRounds: 5,
  // 结算：所有结果都减压、加好感并提升三项能力。
  stress: -12,
  trust: Object.freeze({ win: 10, lose: 10, draw: 10 }),
  stats: Object.freeze({ Vo: 20, Da: 20, Vi: 20 }),
  moves: Object.freeze([
    Object.freeze({ id: 'attack', label: '进攻', beats: 'throw', hint: '克制投技' }),
    Object.freeze({ id: 'throw', label: '投技', beats: 'guard', hint: '克制防守' }),
    Object.freeze({ id: 'guard', label: '防守', beats: 'attack', hint: '克制进攻' }),
  ]),
  // 偶像的打法：落后时更爱进攻（按偶像写；没写的偶像三种一样多）。
  styles: Object.freeze({
    藤田琴音: Object.freeze({ behind: 'attack', note: '输不起，一落后就疯狂按进攻键；赢了会得意忘形地要求再来。' }),
  }),
});
