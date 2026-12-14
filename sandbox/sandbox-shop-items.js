/**
 * 自由沙盒「星选商城」商品目录、偶像礼物偏好与纯数据规则。
 * 本模块不碰 DOM，供 sandbox-free-core.js、sandbox-phone-shop.js、sandbox-free.js 与测试共用。
 */

export const PHONE_SHOP_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'all', label: '全部' }),
  Object.freeze({ id: 'stamina', label: '体力恢复' }),
  Object.freeze({ id: 'gift', label: '偶像礼物' }),
  Object.freeze({ id: 'manual', label: '训练秘籍' }),
  Object.freeze({ id: 'charm', label: '男士香水' }),
]);

export const GIFT_TIER_META = Object.freeze({
  loved: Object.freeze({ id: 'loved', label: '最爱', badge: '♥ 最爱', baseGain: 10, reaction: '眼睛瞬间亮了起来，欣喜若狂地收下了这份正中红心的礼物！' }),
  liked: Object.freeze({ id: 'liked', label: '喜欢', badge: '☺ 喜欢', baseGain: 6, reaction: '露出了开心的笑容，很喜欢这份贴心的礼物。' }),
  neutral: Object.freeze({ id: 'neutral', label: '普通', badge: '· 普通', baseGain: 3, reaction: '礼貌地道谢收下了礼物。' }),
  disliked: Object.freeze({ id: 'disliked', label: '不太合胃口', badge: '△ 一般', baseGain: 1, reaction: '表情略显微妙，不过还是客气地收下了你的心意。' }),
});

export const DAILY_GIFT_LIMIT_PER_IDOL = 2;

/**
 * 13 位偶像的礼物偏好表（供玩家根据角色性格猜测送礼）。
 * 未列出的礼物默认为 neutral。
 */
export const IDOL_GIFT_PREFERENCES = Object.freeze({
  fktn: Object.freeze({
    loved: ['gift_gold_coupon', 'gift_cute_plush'],
    liked: ['gift_home_apron', 'gift_lip_gloss', 'gift_matcha_sweets'],
    disliked: ['gift_black_coffee'],
  }),
  hski: Object.freeze({
    loved: ['gift_spicy_ramen', 'gift_lip_gloss'],
    liked: ['gift_gold_coupon', 'gift_black_coffee', 'gift_home_apron'],
    disliked: ['gift_herbal_tea'],
  }),
  ttmr: Object.freeze({
    loved: ['gift_matcha_sweets', 'gift_spicy_ramen'],
    liked: ['gift_herbal_tea', 'gift_cute_plush'],
    disliked: ['gift_lip_gloss'],
  }),
  amao: Object.freeze({
    loved: ['gift_cute_plush', 'gift_cosplay_ribbon'],
    liked: ['gift_mystery_novel', 'gift_herbal_tea'],
    disliked: ['gift_spicy_ramen'],
  }),
  kllj: Object.freeze({
    loved: ['gift_cosplay_ribbon', 'gift_cute_plush'],
    liked: ['gift_matcha_sweets', 'gift_home_apron'],
    disliked: ['gift_spicy_ramen'],
  }),
  kcna: Object.freeze({
    loved: ['gift_matcha_sweets', 'gift_cute_plush'],
    liked: ['gift_cosplay_ribbon', 'gift_home_apron', 'gift_herbal_tea'],
    disliked: ['gift_black_coffee'],
  }),
  ssmk: Object.freeze({
    loved: ['gift_lip_gloss', 'gift_cosplay_ribbon'],
    liked: ['gift_gold_coupon', 'gift_cute_plush'],
    disliked: ['gift_mystery_novel'],
  }),
  shro: Object.freeze({
    loved: ['gift_mystery_novel', 'gift_black_coffee'],
    liked: ['gift_herbal_tea', 'gift_matcha_sweets'],
    disliked: ['gift_spicy_ramen'],
  }),
  hrnm: Object.freeze({
    loved: ['gift_home_apron', 'gift_herbal_tea'],
    liked: ['gift_matcha_sweets', 'gift_cute_plush', 'gift_gold_coupon'],
    disliked: ['gift_spicy_ramen'],
  }),
  hume: Object.freeze({
    loved: ['gift_spicy_ramen', 'gift_home_apron'],
    liked: ['gift_cute_plush', 'gift_gold_coupon'],
    disliked: ['gift_black_coffee'],
  }),
  hmsz: Object.freeze({
    loved: ['gift_herbal_tea', 'gift_matcha_sweets'],
    liked: ['gift_cute_plush', 'gift_home_apron'],
    disliked: ['gift_spicy_ramen'],
  }),
  jsna: Object.freeze({
    loved: ['gift_black_coffee', 'gift_lip_gloss'],
    liked: ['gift_mystery_novel', 'gift_matcha_sweets'],
    disliked: ['gift_gold_coupon'],
  }),
  atbm: Object.freeze({
    loved: ['gift_black_coffee', 'gift_mystery_novel'],
    liked: ['gift_spicy_ramen', 'gift_herbal_tea'],
    disliked: ['gift_cute_plush'],
  }),
});

export const PHONE_SHOP_CATALOG = Object.freeze([
  // ---- 体力恢复 ----
  Object.freeze({
    id: 'stamina_drink',
    name: '初星能量饮（便携罐）',
    brand: 'Hatsuboshi Lab',
    category: 'stamina',
    kind: 'stamina',
    hot: true,
    price: 120,
    originalPrice: 150,
    rating: 4.8,
    reviews: 342,
    prime: true,
    delivery: '即时入包',
    badge: '热销 #1',
    icon: 'bolt',
    tone: '#fff4e0',
    accent: '#e67e00',
    effect: Object.freeze({ energy: 30 }),
    effectLabel: '使用后立即恢复 30 点体力',
    desc: '微气泡柑橘口味的校园人气提神饮料，打工排班或连续特训前随时来一罐。',
    specs: ['分类：体力恢复（消耗品）', '效果：体力 +30', '用法：购买后在「我的」背包点击使用'],
  }),
  Object.freeze({
    id: 'stamina_protein',
    name: '特浓蜂蜜运动营养昔',
    brand: 'Campus Fit',
    category: 'stamina',
    kind: 'stamina',
    hot: true,
    price: 220,
    originalPrice: 260,
    rating: 4.7,
    reviews: 198,
    prime: true,
    delivery: '即时入包',
    badge: '打工必备',
    icon: 'bolt',
    tone: '#e8f5e9',
    accent: '#2e7d32',
    effect: Object.freeze({ energy: 60 }),
    effectLabel: '使用后立即恢复 60 点体力',
    desc: '兼顾口感与高密度补给的运动营养饮，半天高强度奔波也能迅速满血。',
    specs: ['分类：体力恢复（消耗品）', '效果：体力 +60', '用法：购买后在「我的」背包点击使用'],
  }),
  Object.freeze({
    id: 'stamina_elixir',
    name: '初星特调元气补剂 EX',
    brand: 'Hatsuboshi Lab',
    category: 'stamina',
    kind: 'stamina',
    hot: false,
    price: 360,
    originalPrice: 450,
    rating: 4.9,
    reviews: 115,
    prime: true,
    delivery: '即时入包',
    badge: '满血救星',
    icon: 'spark',
    tone: '#fff0f3',
    accent: '#d81b60',
    effect: Object.freeze({ energy: 100 }),
    effectLabel: '使用后体力直接回满（+100）',
    desc: '浓缩草本与维生素复合配方，无论累到什么程度都能一口气恢复最佳状态。',
    specs: ['分类：体力恢复（消耗品）', '效果：体力恢复至 100', '用法：购买后在「我的」背包点击使用'],
  }),

  // ---- 偶像礼物（10 种不同风格，供玩家猜喜好） ----
  Object.freeze({
    id: 'gift_gold_coupon',
    name: '商店街特选通用礼券包',
    brand: 'Hatsuboshi Select',
    category: 'gift',
    kind: 'gift',
    hot: true,
    price: 260,
    originalPrice: 300,
    rating: 4.8,
    reviews: 264,
    prime: true,
    delivery: '即时入包',
    badge: '人气实用',
    icon: 'tag',
    tone: '#fff8e1',
    accent: '#d48806',
    effectLabel: '可赠送给在场偶像（命中喜好大幅提升好感）',
    desc: '精装信封里装着商店街与超市通用的折扣礼券。务实、精打细算的女孩大概会眼睛发亮。',
    specs: ['分类：偶像礼物', '线索：实用派、重视性价比与日常生活的人会很开心'],
  }),
  Object.freeze({
    id: 'gift_matcha_sweets',
    name: '京都宇治抹茶和果子礼盒',
    brand: 'Kyoto Miyabi',
    category: 'gift',
    kind: 'gift',
    hot: true,
    price: 280,
    originalPrice: 330,
    rating: 4.9,
    reviews: 189,
    prime: true,
    delivery: '即时入包',
    badge: '高分推荐',
    icon: 'gift',
    tone: '#eef6ec',
    accent: '#388e3c',
    effectLabel: '可赠送给在场偶像（命中喜好大幅提升好感）',
    desc: '微苦回甘的抹茶大福与羊羹组合，甜而不腻，散发着沉静雅致的和风茶香。',
    specs: ['分类：偶像礼物', '线索：喜欢和风甜点、大小姐气质或嘴硬爱吃甜食的人会喜欢'],
  }),
  Object.freeze({
    id: 'gift_spicy_ramen',
    name: '限定激辛红油拉面礼盒',
    brand: 'Flame Kitchen',
    category: 'gift',
    kind: 'gift',
    hot: false,
    price: 220,
    originalPrice: 0,
    rating: 4.6,
    reviews: 147,
    prime: true,
    delivery: '即时入包',
    badge: '元气补给',
    icon: 'gift',
    tone: '#ffebee',
    accent: '#c62828',
    effectLabel: '可赠送给在场偶像（命中喜好大幅提升好感）',
    desc: '名店监修的重口味香辣拉面套装，热辣过瘾、份量十足，但怕辣的人可能会敬而远之。',
    specs: ['分类：偶像礼物', '线索：运动量很大、元气满满或偏爱重口美食的人会非常中意'],
  }),
  Object.freeze({
    id: 'gift_cute_plush',
    name: '蓬松小熊手作毛绒玩偶',
    brand: 'Fluffy Atelier',
    category: 'gift',
    kind: 'gift',
    hot: true,
    price: 300,
    originalPrice: 360,
    rating: 4.9,
    reviews: 312,
    prime: true,
    delivery: '即时入包',
    badge: '治愈系',
    icon: 'heart',
    tone: '#fce4ec',
    accent: '#c2185b',
    effectLabel: '可赠送给在场偶像（命中喜好大幅提升好感）',
    desc: '手感软绵绵的限定小熊玩偶，连平时装酷的人私下里可能也会忍不住偷偷抱在怀里。',
    specs: ['分类：偶像礼物', '线索：喜欢可爱小物、或有着反差萌少女心的人会爱不释手'],
  }),
  Object.freeze({
    id: 'gift_cosplay_ribbon',
    name: '星纹蕾丝手作发带套装',
    brand: 'Starlight Atelier',
    category: 'gift',
    kind: 'gift',
    hot: false,
    price: 320,
    originalPrice: 0,
    rating: 4.8,
    reviews: 96,
    prime: true,
    delivery: '即时入包',
    badge: '精致手作',
    icon: 'spark',
    tone: '#f3e5f5',
    accent: '#7b1fa2',
    effectLabel: '可赠送给在场偶像（命中喜好大幅提升好感）',
    desc: '缀有星形金属扣与双层蕾丝的精致发带，无论是舞台造型还是手作搭配都很出彩。',
    specs: ['分类：偶像礼物', '线索：热衷服装手作、可爱穿搭或爱打扮的人会格外喜欢'],
  }),
  Object.freeze({
    id: 'gift_lip_gloss',
    name: '限定星光果冻唇釉礼盒',
    brand: 'Lumina Beauty',
    category: 'gift',
    kind: 'gift',
    hot: true,
    price: 350,
    originalPrice: 420,
    rating: 4.9,
    reviews: 228,
    prime: true,
    delivery: '即时入包',
    badge: '时尚热款',
    icon: 'spark',
    tone: '#fff0f6',
    accent: '#eb2f96',
    effectLabel: '可赠送给在场偶像（命中喜好大幅提升好感）',
    desc: '流行杂志力推的限定水光色号，上唇自带舞台星光质感，时髦度拉满。',
    specs: ['分类：偶像礼物', '线索：注重妆容时尚、审美前卫或追求耀眼舞台感的人会超喜欢'],
  }),
  Object.freeze({
    id: 'gift_herbal_tea',
    name: '安神洋甘菊花草茶礼罐',
    brand: 'Luna Tea',
    category: 'gift',
    kind: 'gift',
    hot: false,
    price: 290,
    originalPrice: 340,
    rating: 4.8,
    reviews: 134,
    prime: true,
    delivery: '即时入包',
    badge: '悠闲午后',
    icon: 'gift',
    tone: '#e8f4fd',
    accent: '#007185',
    effectLabel: '可赠送给在场偶像（命中喜好大幅提升好感）',
    desc: '混合洋甘菊、薰衣草与蜂蜜干的柔和茶包，泡上一杯就能让人慢下来小憩片刻。',
    specs: ['分类：偶像礼物', '线索：爱睡懒觉、偏爱悠闲节奏或温柔治愈系的人会很享受'],
  }),
  Object.freeze({
    id: 'gift_mystery_novel',
    name: '绝版复古推理与美学画册',
    brand: 'Archiv Press',
    category: 'gift',
    kind: 'gift',
    hot: false,
    price: 340,
    originalPrice: 0,
    rating: 4.7,
    reviews: 73,
    prime: true,
    delivery: '即时入包',
    badge: '小众精选',
    icon: 'book',
    tone: '#ede7f6',
    accent: '#4527a0',
    effectLabel: '可赠送给在场偶像（命中喜好大幅提升好感）',
    desc: '装帧考究的绝版小众读物，收录了奇特的思辨短篇与冷峻的建筑摄影。',
    specs: ['分类：偶像礼物', '线索：思维独特、喜欢深度阅读或气质冷峻克制的人会很欣赏'],
  }),
  Object.freeze({
    id: 'gift_black_coffee',
    name: '深烘单品手冲咖啡豆礼盒',
    brand: 'Noir Roastery',
    category: 'gift',
    kind: 'gift',
    hot: false,
    price: 360,
    originalPrice: 410,
    rating: 4.8,
    reviews: 162,
    prime: true,
    delivery: '即时入包',
    badge: '大人风味',
    icon: 'gift',
    tone: '#efebe9',
    accent: '#4e342e',
    effectLabel: '可赠送给在场偶像（命中喜好大幅提升好感）',
    desc: '香气浓烈、尾韵干净利落的深烘精品豆，适合高度自律、习惯保持清醒头脑的人。',
    specs: ['分类：偶像礼物', '线索：成熟稳重、气场强大或偏爱苦味饮品的人会很满意'],
  }),
  Object.freeze({
    id: 'gift_home_apron',
    name: '亚麻刺绣居家围裙与餐具组',
    brand: 'Warm Home',
    category: 'gift',
    kind: 'gift',
    hot: false,
    price: 310,
    originalPrice: 360,
    rating: 4.9,
    reviews: 158,
    prime: true,
    delivery: '即时入包',
    badge: '暖心居家',
    icon: 'gift',
    tone: '#fff3e0',
    accent: '#ef6c00',
    effectLabel: '可赠送给在场偶像（命中喜好大幅提升好感）',
    desc: '柔和米白色的亚麻围裙配木质汤勺，充满下厨与照顾他人的温柔生活气息。',
    specs: ['分类：偶像礼物', '线索：擅长料理、照顾他人或重视家庭温暖的人会特别高兴'],
  }),

  // ---- 训练秘籍（永久生效，限购 1 本） ----
  Object.freeze({
    id: 'manual_vocal',
    name: '《初星声乐共鸣秘籍》',
    brand: 'Hatsuboshi Academy Press',
    category: 'manual',
    kind: 'manual',
    unique: true,
    hot: true,
    price: 650,
    originalPrice: 800,
    rating: 4.9,
    reviews: 91,
    prime: true,
    delivery: '购买即生效',
    badge: '永久增益',
    icon: 'book',
    tone: '#fce8f0',
    accent: '#c2185b',
    effect: Object.freeze({ statKey: 'Vo', statBonus: 6 }),
    effectLabel: '永久生效：声乐特训 Vo 额外 +6',
    desc: '收录初星学园历届声乐导师的发声与换声区技巧，带担当进行声乐特训时事半功倍。',
    specs: ['分类：训练秘籍（永久道具，限购 1 本）', '效果：声乐特训 Vo 获取 +6', '生效方式：购买后自动永久生效'],
  }),
  Object.freeze({
    id: 'manual_dance',
    name: '《舞台律动与核心控制指南》',
    brand: 'Hatsuboshi Academy Press',
    category: 'manual',
    kind: 'manual',
    unique: true,
    hot: false,
    price: 650,
    originalPrice: 800,
    rating: 4.8,
    reviews: 84,
    prime: true,
    delivery: '购买即生效',
    badge: '永久增益',
    icon: 'book',
    tone: '#e8f4fd',
    accent: '#0277bd',
    effect: Object.freeze({ statKey: 'Da', statBonus: 6 }),
    effectLabel: '永久生效：舞蹈特训 Da 额外 +6',
    desc: '拆解高难度偶像编舞的发力链与节奏控制，大幅提升舞蹈室与体育馆特训效率。',
    specs: ['分类：训练秘籍（永久道具，限购 1 本）', '效果：舞蹈特训 Da 获取 +6', '生效方式：购买后自动永久生效'],
  }),
  Object.freeze({
    id: 'manual_visual',
    name: '《镜头美学与台风表现全书》',
    brand: 'Hatsuboshi Academy Press',
    category: 'manual',
    kind: 'manual',
    unique: true,
    hot: false,
    price: 650,
    originalPrice: 800,
    rating: 4.9,
    reviews: 77,
    prime: true,
    delivery: '购买即生效',
    badge: '永久增益',
    icon: 'book',
    tone: '#fff8e1',
    accent: '#f57f17',
    effect: Object.freeze({ statKey: 'Vi', statBonus: 6 }),
    effectLabel: '永久生效：表现力特训 Vi 额外 +6',
    desc: '详解眼神落点、表情管理与镜头呼吸感，让每次表现力特训都能精准提分。',
    specs: ['分类：训练秘籍（永久道具，限购 1 本）', '效果：表现力特训 Vi 获取 +6', '生效方式：购买后自动永久生效'],
  }),
  Object.freeze({
    id: 'manual_master',
    name: '《制作人综合特训笔记·典藏版》',
    brand: 'Producer Guild',
    category: 'manual',
    kind: 'manual',
    unique: true,
    hot: true,
    price: 1200,
    originalPrice: 1500,
    rating: 5.0,
    reviews: 42,
    prime: true,
    delivery: '购买即生效',
    badge: '典藏秘籍',
    icon: 'book',
    tone: '#ede7f6',
    accent: '#5e35b1',
    effect: Object.freeze({ statKey: 'ALL', statBonus: 4, energyDiscount: 5 }),
    effectLabel: '永久生效：全特训属性额外 +4，特训体力消耗 -5',
    desc: '前辈制作人留下的实战排课心法，可与各科单项秘籍叠加，同时减少带训消耗。',
    specs: ['分类：训练秘籍（永久道具，限购 1 本）', '效果：Vo / Da / Vi 特训均额外 +4，且体力消耗 -5', '可与单项秘籍叠加生效'],
  }),

  // ---- 男士香水（魅力/好感加成消耗品） ----
  Object.freeze({
    id: 'perfume_citrus',
    name: '清爽柑橘男士淡香水（30ml）',
    brand: 'Aether Homme',
    category: 'charm',
    kind: 'charm',
    hot: true,
    price: 320,
    originalPrice: 380,
    rating: 4.8,
    reviews: 176,
    prime: true,
    delivery: '即时入包',
    badge: '好感 +30%',
    icon: 'spark',
    tone: '#e0f7fa',
    accent: '#00838f',
    effect: Object.freeze({ affectionMult: 1.3, giftBonus: 0, durationDays: 1 }),
    effectLabel: '当天生效：所有正向好感获取 +30%（至少 +1）',
    desc: '干净利落的佛手柑与白茶气息，在练习室和约会中都能留下令人安心的好印象。',
    specs: ['分类：男士香水（消耗品）', '效果：当天好感获取 ×1.3（至少额外 +1）', '用法：购买后在「我的」背包点击喷洒'],
  }),
  Object.freeze({
    id: 'perfume_cedar',
    name: '雪松琥珀定制男士香水（50ml）',
    brand: 'Noir Atelier',
    category: 'charm',
    kind: 'charm',
    hot: true,
    price: 580,
    originalPrice: 680,
    rating: 4.9,
    reviews: 109,
    prime: true,
    delivery: '即时入包',
    badge: '好感 +50% · 2天',
    icon: 'spark',
    tone: '#ede7f6',
    accent: '#3949ab',
    effect: Object.freeze({ affectionMult: 1.5, giftBonus: 2, durationDays: 2 }),
    effectLabel: '持续 2 天：好感获取 +50%，送礼额外 +2 好感',
    desc: '沉稳克制的雪松木质调配以微暖琥珀尾韵，举手投足间让偶像更容易对你敞开心扉。',
    specs: ['分类：男士香水（消耗品）', '效果：持续 2 天好感获取 ×1.5，送礼额外 +2', '用法：购买后在「我的」背包点击喷洒'],
  }),
]);

const ITEM_BY_ID = new Map(PHONE_SHOP_CATALOG.map((item) => [item.id, item]));

export function shopItemById(id) {
  return ITEM_BY_ID.get(String(id || '').trim()) || null;
}

export function giftPreferenceTier(idolId, itemId) {
  const pref = IDOL_GIFT_PREFERENCES[String(idolId || '').trim()];
  if (!pref) return 'neutral';
  if (pref.loved?.includes(itemId)) return 'loved';
  if (pref.liked?.includes(itemId)) return 'liked';
  if (pref.disliked?.includes(itemId)) return 'disliked';
  return 'neutral';
}

export function normalizeShopState(raw, currentDay = 1) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const inventory = {};
  if (src.inventory && typeof src.inventory === 'object') {
    for (const [id, qty] of Object.entries(src.inventory)) {
      const n = Math.max(0, Math.min(99, Math.round(Number(qty) || 0)));
      if (n > 0 && ITEM_BY_ID.has(id)) inventory[id] = n;
    }
  }
  const ownedManuals = Array.isArray(src.ownedManuals)
    ? [...new Set(src.ownedManuals.filter((id) => ITEM_BY_ID.get(id)?.kind === 'manual'))]
    : [];

  let perfume = null;
  const rawPerfume = src.activeBuffs?.perfume;
  if (rawPerfume && typeof rawPerfume === 'object' && ITEM_BY_ID.has(rawPerfume.itemId)) {
    const untilDay = Math.max(1, Math.round(Number(rawPerfume.untilDay) || 1));
    if (untilDay >= (Number(currentDay) || 1)) {
      const item = ITEM_BY_ID.get(rawPerfume.itemId);
      perfume = {
        itemId: item.id,
        name: item.name,
        mult: Number(item.effect?.affectionMult) || 1.3,
        giftBonus: Number(item.effect?.giftBonus) || 0,
        untilDay,
      };
    }
  }

  const orders = Array.isArray(src.orders)
    ? src.orders
      .filter((o) => o && typeof o === 'object')
      .map((o) => ({
        id: String(o.id || ''),
        day: Math.max(1, Math.round(Number(o.day) || 1)),
        title: String(o.title || '星选订单').slice(0, 80),
        total: Math.max(0, Math.round(Number(o.total) || 0)),
        status: String(o.status || '已入背包').slice(0, 20),
      }))
      .slice(-30)
    : [];

  const giftToday = {};
  if (src.giftToday && typeof src.giftToday === 'object') {
    for (const [idolId, count] of Object.entries(src.giftToday)) {
      const n = Math.max(0, Math.min(20, Math.round(Number(count) || 0)));
      if (n > 0) giftToday[idolId] = n;
    }
  }

  const giftMemory = {};
  if (src.giftMemory && typeof src.giftMemory === 'object') {
    for (const [idolId, map] of Object.entries(src.giftMemory)) {
      if (!map || typeof map !== 'object') continue;
      const clean = {};
      for (const [itemId, tier] of Object.entries(map)) {
        if (ITEM_BY_ID.has(itemId) && GIFT_TIER_META[tier]) clean[itemId] = tier;
      }
      if (Object.keys(clean).length) giftMemory[idolId] = clean;
    }
  }

  return {
    inventory,
    ownedManuals,
    activeBuffs: { perfume },
    orders,
    giftToday,
    giftMemory,
  };
}

export function activePerfumeBuff(shop, currentDay = 1) {
  const p = shop?.activeBuffs?.perfume;
  if (!p || !p.itemId) return null;
  if (Number(p.untilDay) < (Number(currentDay) || 1)) return null;
  return p;
}

export function trainingBonusFromShop(shop, statKey) {
  const manuals = Array.isArray(shop?.ownedManuals) ? shop.ownedManuals : [];
  let statBonus = 0;
  let energyDiscount = 0;
  for (const id of manuals) {
    const item = ITEM_BY_ID.get(id);
    if (!item || item.kind !== 'manual' || !item.effect) continue;
    if (item.effect.statKey === statKey || item.effect.statKey === 'ALL') {
      statBonus += Number(item.effect.statBonus) || 0;
    }
    energyDiscount += Number(item.effect.energyDiscount) || 0;
  }
  return { statBonus, energyDiscount: Math.min(15, energyDiscount) };
}
