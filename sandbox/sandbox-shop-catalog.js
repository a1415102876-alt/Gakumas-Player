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
  秦谷美铃: Object.freeze({
    love: Object.freeze(['sweets', 'practical']),
    like: Object.freeze(['food', 'luxury']),
    dislike: Object.freeze(['fitness']),
    note: '喜欢优雅舒适的午后时光与精致茶点，也偏爱能让日常更舒心、更省力的实用好物或有品位的小礼物；对需要大汗淋漓、勉强自己的运动健身器材兴致缺缺，只会礼貌地笑笑。',
  }),
  花海咲季: Object.freeze({
    love: Object.freeze(['fitness', 'practical']),
    like: Object.freeze(['food', 'luxury']),
    dislike: Object.freeze(['sweets']),
    note: '高度自律的运动系天才，最喜欢能直接提升体能恢复和训练效率的健身护具、实用好物，以及精致有面子的礼物；对高糖甜品会先严肃科普卡路里和血糖管理，虽然嘴硬说不吃但偶尔还是会被诱惑到。',
  }),
  月村手毬: Object.freeze({
    love: Object.freeze(['sweets', 'food']),
    like: Object.freeze(['practical', 'fitness']),
    dislike: Object.freeze(['luxury']),
    note: '嘴上天天喊着要严格控体重、维持冷酷形象，其实对美味食物和甜点毫无抵抗力，收到时会先嘴硬说“会发胖的、真是性格恶劣”，然后偷偷开心吃掉；对过于华丽昂贵的奢侈品反而觉得别扭多疑。',
  }),
  葛城莉莉娅: Object.freeze({
    love: Object.freeze(['sweets', 'practical']),
    like: Object.freeze(['food', 'fitness']),
    dislike: Object.freeze(['luxury']),
    note: '擅长烘焙糕点与料理，喜欢温馨的甜点茶点和能帮上日常练习的小物，收到时会开心得想回赠手作点心；遇到太昂贵的奢侈品反而会十分恐慌地连连推辞“太贵重了我不能收”。',
  }),
  花海佑芽: Object.freeze({
    love: Object.freeze(['food', 'fitness']),
    like: Object.freeze(['sweets', 'practical']),
    dislike: Object.freeze(['luxury']),
    note: '运动量惊人的元气大胃王，看到管饱的美食和体能训练装备会瞬间眼睛发亮、开心得蹦起来；对过于端着架子的昂贵奢侈品则觉得束手束脚，不知道该怎么用。',
  }),
  筱泽广: Object.freeze({
    love: Object.freeze(['practical', 'sweets']),
    like: Object.freeze(['food', 'fitness']),
    dislike: Object.freeze(['luxury']),
    note: '对精致可爱的点心和能帮她撑过日常的实用小物会安静地表示很开心；就连对她而言极难使用的健身器材也会因为“很有挑战性”而产生兴趣；唯独对浮华昂贵的奢侈品兴致缺缺，觉得像过去无聊的履历。',
  }),
  仓本千奈: Object.freeze({
    love: Object.freeze(['sweets', 'luxury']),
    like: Object.freeze(['food', 'practical']),
    dislike: Object.freeze(['fitness']),
    note: '仓本财阀的掌上明珠，偏爱精致甜点与华丽可爱的小礼物，对老师送的平民小吃和实用好物也会满怀惊喜地当宝贝收好；唯独看到跑步或健身器材会立刻委屈大喊“呜幕……又要地狱体能训练了吗！”。',
  }),
  十王星南: Object.freeze({
    love: Object.freeze(['luxury', 'music']),
    like: Object.freeze(['sweets', 'practical', 'cute']),
    dislike: Object.freeze(['food']),
    note: '出身十王家的一等星，欣赏有格调的高级礼品、与音乐和润喉相关的专业小物，对闪闪发亮的星星发夹和精致甜点也会嘴角上扬；唯独收到需要自己处理的大米或油腻小吃会瞬间露出难色——毕竟料理是她舞台外最大的天敌。',
  }),
  紫云清夏: Object.freeze({
    love: Object.freeze(['cute', 'sweets']),
    like: Object.freeze(['luxury', 'practical']),
    dislike: Object.freeze(['fitness']),
    note: '时髦爱美的现充辣妹，对可爱的配饰小物、高颜值甜点和精致好物毫无抵抗力，收到会立刻拍照发初星圈；但看到硬核健身器材会立刻装作嫌累摆手推辞，心里还悄悄在意膝盖旧伤。',
  }),
  有村麻央: Object.freeze({
    love: Object.freeze(['practical', 'fitness']),
    like: Object.freeze(['music', 'food']),
    dislike: Object.freeze(['cute']),
    note: '擅长格斗技与照顾他人的可靠宿舍长，最喜欢能派上用场的实用好物、训练装备以及润喉音乐小物；收到太粉嫩可爱的配饰时会先耳尖发红嘴硬拒绝“我是王子型偶像才不用这个”，尽管心里其实并不真讨厌。',
  }),
  姬崎莉波: Object.freeze({
    love: Object.freeze(['sweets', 'luxury']),
    like: Object.freeze(['practical', 'cute']),
    dislike: Object.freeze(['fitness']),
    note: '喜欢逛咖啡店与收集化妆品的温柔大姐姐，收到精致甜点、高级香氛礼盒或可爱的日常实用小物会露出最治愈的笑容；对硬核运动健身器材则有些无所适从，只会温和地苦笑。',
  }),
  雨夜燕: Object.freeze({
    love: Object.freeze(['practical', 'music']),
    like: Object.freeze(['fitness', 'food']),
    dislike: Object.freeze(['cute']),
    note: '严苛自律的学生会副会长，偏爱实用、有助于发声与训练的专业好物；对过于甜美可爱的星星发夹等小物会立刻板着脸嫌弃“太不合副会长体统”，哪怕私下其实悄悄喜欢精美小挂件。',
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
    秦谷美铃: Object.freeze({ behind: 'guard', note: '慢悠悠观察制作人的习惯、笑着防守反击；赢了会温柔摸头安慰，输了也只是笑吟吟地说“制作人真不客气呢”。' }),
    花海咲季: Object.freeze({ behind: 'attack', note: '胜负欲爆棚，一开局就全力抢攻压制，落后时会立刻认真分析出招并猛烈反扑；赢了会叉腰大笑炫耀，输了绝对要求立刻打回一场。' }),
    月村手毬: Object.freeze({ behind: 'throw', note: '平时装作冷静克制，一旦落后就会瞬间上头、赌气狂按投技想强行翻盘；输了会板着脸嘴硬“手柄有问题”，赢了则偷偷得意。' }),
    葛城莉莉娅: Object.freeze({ behind: 'guard', note: '平时怯生生很温柔，一拿起游戏手柄就瞬间变成隐藏高手，冷静防守反击打出华丽连段；赢了之后又会立刻脸红道歉“对不起前辈我太认真了”。' }),
    花海佑芽: Object.freeze({ behind: 'attack', note: '从头到尾大喊着直球猛攻，就算落后也越打越兴奋、绝不认输；输了会立刻喊“才怪呢！再来一局！”，赢了就开心地和制作人击掌。' }),
    筱泽广: Object.freeze({ behind: 'guard', note: '脑内一秒算出全部胜率却常常因为手速跟不上而失误，反而觉得“事与愿违真有趣”而安静微笑；赢了会平静点头，输了更开心。' }),
    仓本千奈: Object.freeze({ behind: 'attack', note: '一落后就会“哈哇哇～”慌张地连按进攻键，打中一招就开心地大喊“哦吼吼！”，输了会眼泪汪汪向老师撒娇要求再来一局。' }),
    十王星南: Object.freeze({ behind: 'attack', note: '平时在台上无所不能，一拿起游戏手柄就暴露“游戏苦手”本性；落后时会手忙脚乱地连按进攻键，输到眼眶发红还要端着学生会长的架子嘴硬“刚才只是战略性试探！再来一局，前辈不许放水！”。' }),
    紫云清夏: Object.freeze({ behind: 'throw', note: '常逛游戏厅的反应达人，边玩边笑嘻嘻地用心理战调侃Pっち，落后时会出其不意用投技翻盘；赢了会得意地要求请喝奶茶，输了就撒娇赖着再来一局。' }),
    有村麻央: Object.freeze({ behind: 'attack', note: '格斗技特长的正统派强攻打法，落后时依然堂堂正正正面抢攻、绝不耍小聪明；赢了会帅气地伸手拉制作人起身，输了则会认真复盘招式要求再战。' }),
    姬崎莉波: Object.freeze({ behind: 'guard', note: '温柔稳健的防守反击型，一边关切地问制作人手累不累一边精准挡下连招；赢了会笑着摸摸头安慰“下次姐姐让你一局哦”，输了也只是温柔拍手称赞。' }),
    雨夜燕: Object.freeze({ behind: 'throw', note: '胜负欲极强，一落后就眉头紧锁、绝不接受“第二名”，会抓住破绽果断投技反杀；输了会板着脸嘴硬“再来一局，我绝不会连输两次！”，赢了则难掩得意地哼一声。' }),
  }),
});
