/**
 * 初星学园 · 自由沙盒复杂叙事任务与羁绊突破引擎（Phase 2）。
 *
 * 实现 docs/free-sandbox-design.md 第 4 节 & 第 5.2 节：
 * - 两阶段生成架构：Stage A Quest Architect（纯蓝图 JSON + 前端硬质量闸门）→ Stage B Scene Director（继承 OUTING_GUIDE 演成 3D Beat）；
 * - 5 大任务拓扑原型（object_trail / two_sides / multi_day_prep / domino_chain / storylet_window）；
 * - 5 种跨系统触发原语（arrive / sns_read / item_deliver / talk_to / wait_until），自动联动 L2 位置覆写层；
 * - 羁绊剧情邀约（type: 'bond'）：羁绊到了下一话的门槛（sandbox-free-bond.js），她约制作人去那一话的地点；
 *   到了以后观看整段羁绊剧情，看完才升级（20 -> 40 -> 60 -> 80 -> 100）。
 */
import { freeBondStatus, markFreeBondSeenEntry } from './sandbox-free-bond.js?v=20261210-free-bond-v1';
import { OUTING_GUIDE, OUTING_MECHANISMS } from './sandbox-outing.js?v=20261125-calendar-v1';
import { SANDBOX_LOCATIONS, getSandboxLocation } from './sandbox-world.js?v=20261125-scenes-v2';
import { beatStageHint, suggestedActionPrompt } from '../beat-chat.js?v=20261208-no-timeout-v1';
import {
  APARTMENT_LOCATION_ID,
  applyAffectionChange,
  applyBondChange,
  canonicalFreeIdolId,
  canonicalFreeLocationId,
  clampMinutes,
  enableCohabitation,
  formatFreeClock,
  idolInfoById,
  parseClockText,
  recruitAsProduced,
  resolveLocationIntent,
} from './sandbox-free-core.js?v=20261209-free-saves-v1';

export const SCOUT_PROFILES = Object.freeze({
  fktn: {
    locationId: 'home_classroom',
    title: '担当劝诱 · 藤田琴音',
    surfaceGoal: '向藤田琴音发出正式担当邀约',
    hiddenTruth: '琴音嘴上说自己普通、还要忙着打工补贴家用，内心却极度渴望有人真心看见她作为偶像的可爱与潜力',
    obstacle: '她一边半开玩笑推辞“我这种人真的行吗”，一边偷偷观察制作人是不是认真选了她',
    choices: [
      '直视她的眼睛，具体说出她刚才最闪耀的可爱之处',
      '承诺帮她规划能兼顾收入与成长的偶像路线，不用再靠廉价打工消耗自己',
      '笑着递上企划书：“我就是看中了你，绝不会撤回劝诱”',
    ],
  },
  hski: {
    locationId: 'school_ground',
    title: '担当劝诱 · 花海咲季',
    surfaceGoal: '在运动场向花海咲季提出担当邀约',
    hiddenTruth: '咲季表面自信满满、挑剔制作人眼光，心底却已隐约察觉自己早熟后的成长停滞与被妹妹追上的焦虑',
    obstacle: '咲季要求制作人先证明自己不是半吊子，否则绝不把自己的偶像生涯交出去',
    choices: [
      '点破她现在训练效率高却缺乏新突破口，提出针对性成长方案',
      '迎着她的胜负欲正面回应：“想一直稳坐第一，你需要一个敢给你上强度的制作人”',
      '认真赞赏她的自律，并请她看一份专门为她写的阶段评估',
    ],
  },
  ttmr: {
    locationId: 'vocal_room',
    title: '担当劝诱 · 月村手毬',
    surfaceGoal: '向月村手毬提出担当邀约',
    hiddenTruth: '手毬虽然嘴硬孤僻、浑身带刺，内心却极其渴望一个能接住她坏脾气、陪她把歌唱到最后的搭档',
    obstacle: '手毬冷淡回绝“别来烦我”，防备心很重，怕再次经历团队裂痕与失望',
    choices: [
      '不被她的刺吓退，直接评价她歌声里藏不住的认真与不甘',
      '坦白说自己不怕麻烦，只关心怎么把她的体力和唱功推上舞台',
      '递上一瓶温水，平静地约她先试着合作一次排练再做决定',
    ],
  },
  jsna: {
    locationId: 'student_council',
    title: '担当劝诱 · 十王星南',
    surfaceGoal: '登门劝诱学园顶点「一等星」十王星南',
    hiddenTruth: '星南以“毕业后要转做制作人”为由优雅推辞，内心却仍藏着想再相信一次「偶像·十王星南」的微光',
    obstacle: '星南从容回绝并反问你对「顶级偶像」的理解，带着高位者的矜持与试探考察你的器量',
    choices: [
      '反驳她的退让：“顶级偶像存在于每个人心中，应该由你亲手去实现”',
      '提出一年试用合约的赌约，请她亲自检验你的制作方案',
      '坦言想帮她突破 H.I.F 夺冠后的零成长瓶颈，再冲一次更高的顶点',
    ],
  },
  atbm: {
    locationId: 'student_council',
    title: '担当劝诱 · 雨夜燕',
    surfaceGoal: '向「学园 No.2」雨夜燕发起担当劝诱',
    hiddenTruth: '雨夜燕嘴上拒绝一切制作人邀约，实则对「超越星南」有着近乎偏执的野心与骄傲',
    obstacle: '她一口回绝你的邀约，冷眼审视你是否只是跟风凑热闹的外行',
    choices: [
      '直戳痛处：“你嘴上说要超越星南，其实只是安于当第二名吧？”',
      '摊开针对星南弱点的对策笔记，邀她一起打一场真正赢下来的仗',
      '坦然接受她的戒备：“半吊子方案你随时可以掀桌，先给我一次证明的机会”',
    ],
  },
  hmsz: {
    locationId: 'inner_garden',
    title: '担当劝诱 · 秦谷美铃',
    surfaceGoal: '在中庭向秦谷美铃发出担当邀约',
    hiddenTruth: '美铃总是慢悠悠地犯困打太极，实则藏着温和而笃定的野心，只在愿意理解她步调的人面前敞开',
    obstacle: '美铃微笑着说“我这样怕麻烦的人大概不适合哦”，轻轻把话题绕开',
    choices: [
      '不催促她加快节奏，顺着她的步调聊起她歌声里令人安心的魔力',
      '坦诚告诉她：我想陪你用你自己的节奏，一步步走到最高处',
      '笑着说连午休和休息时间都会帮她排进日程里，先从今天一起喝杯茶开始',
    ],
  },
  shro: {
    locationId: 'idol_corridor',
    title: '担当劝诱 · 筱泽广',
    surfaceGoal: '向筱泽广提出担当邀约',
    hiddenTruth: '广正因为觉得自己体力最差、最不适合当偶像，才对这项“绝对做不到的挑战”充满纯粹的向往',
    obstacle: '她平静地提醒你“选我会非常辛苦，因为我什么都做不到”，确认你是不是一时兴起',
    choices: [
      '认真回应：“正因为现在做不到，一起把不可能变成可能才最有趣”',
      '提出从零开始、完全量身定制的低负荷阶梯训练计划',
      '微笑着向她伸手：“我想亲眼见证你一点点跨越极限的样子”',
    ],
  },
  kllj: {
    locationId: 'idol_corridor',
    title: '担当劝诱 · 葛城莉莉娅',
    surfaceGoal: '向葛城莉莉娅发出担当邀约',
    hiddenTruth: '零基础的莉莉娅既憧憬舞台又害怕拖累别人，非常需要一个愿意从第一步陪她建立自信的人',
    obstacle: '她连连摆手说自己毫无经验、连基本功都没练好，不敢轻易答应',
    choices: [
      '肯定她眼里对舞台毫不掩饰的憧憬，告诉她零基础正是最大的可塑性',
      '约定先从最基础的发声和笑容开始，每天一起记录一点点进步',
      '温柔鼓励她：“不需要现在就完美，我想陪你把此刻的努力唱给重要的人听”',
    ],
  },
  kcna: {
    locationId: 'school_entrance_hall',
    title: '担当劝诱 · 仓本千奈',
    surfaceGoal: '向仓本千奈确认本人意愿并发起担当邀约',
    hiddenTruth: '千奈不想只是“被爷爷安排给制作人照顾”，她真心渴望靠自己的双脚选择并成为出色的偶像',
    obstacle: '她礼貌又忐忑，分不清你是受家世所托还是真心看中了她本人',
    choices: [
      '明确告诉她：无关仓本家的委托，我是被你自己的冲劲和真诚打动的',
      '把选择权郑重交回她手里：“不是别人安排的，你愿意亲自选我当制作人吗？”',
      '笑着约她一起从零基础特训开始，用真实的舞台成果证明自己',
    ],
  },
  ssmk: {
    locationId: 'dance_room',
    title: '担当劝诱 · 紫云清夏',
    surfaceGoal: '向紫云清夏发出担当邀约',
    hiddenTruth: '清夏表面爱玩怕累、总在逃避认真训练，心底却背负着过去芭蕾的遗憾与对莉莉娅的约定',
    obstacle: '她嘻嘻哈哈地打趣“选我可是会亏本的哦，我很懒的”，试图用玩笑糊弄过去',
    choices: [
      '顺着她的玩笑接梗，同时点出她刚才不经意露出的漂亮舞步底子',
      '认真表示不逼她一夜改变，但想陪她重新找回站在聚光灯下的心动',
      '提议先从一次轻松愉快的合作企划试水，让她自己决定要不要认真一次',
    ],
  },
  amao: {
    locationId: 'dance_room',
    title: '担当劝诱 · 有村麻央',
    surfaceGoal: '向有村麻央发出担当邀约',
    hiddenTruth: '麻央执着于成为帅气的「王子殿下」，却也在“帅气”与“被大家觉得可爱”之间悄悄纠结',
    obstacle: '她以学姐的从容姿态婉拒，认为自己已经习惯独自把控训练方向',
    choices: [
      '郑重表达对她“王子殿下”舞台理想的尊重，承诺帮她把帅气打磨到极致',
      '指出她帅气与温柔并存的反差魅力，提出能放大她全部优点的舞台构想',
      '以平等搭档的姿态发出邀请，请她把背后交给你来分担',
    ],
  },
  hrnm: {
    locationId: 'school_tearoom',
    title: '担当劝诱 · 姬崎莉波',
    surfaceGoal: '向姬崎莉波发出担当邀约',
    hiddenTruth: '经历过组合解散的莉波一直努力扮演“温柔大姐姐”，却隐约害怕再次在舞台上停滞不前',
    obstacle: '她温柔笑着把话题引向照顾你，反而回避谈论自己作为偶像的野心',
    choices: [
      '温柔打断她的照顾：“今天不是来让你操心的，我想听听莉波自己想站上怎样的舞台”',
      '肯定她无需硬演人设、自然流露的包容感本身就是最耀眼的偶像魅力',
      '诚恳邀请她重新出发，一起把她真正想唱的歌送到观众面前',
    ],
  },
  hume: {
    locationId: 'school_ground',
    title: '担当劝诱 · 花海佑芽',
    surfaceGoal: '向花海佑芽发出担当邀约',
    hiddenTruth: '佑芽浑身是干劲与惊人潜力，但在姐姐咲季的光环下，真正站上起跑线时仍藏着一丝紧张与迷茫',
    obstacle: '她既兴奋又紧张地确认：“制作人真的觉得我也能追上姐姐吗？”',
    choices: [
      '用力点头肯定她的爆发力与感染力，告诉她你看见了属于佑芽自己的光芒',
      '笑着定下约定：不把她当成谁的影子，而是把她培养成独一无二的顶级偶像',
      '递上训练计划表，约她从今天起一起站上真正的起跑线',
    ],
  },
});

export const QUEST_ARCHETYPES = Object.freeze([
  { id: 'object_trail', label: '物品线索链', desc: '异常物品/遗失物 → 跨系统调查拼出真相 → 交付并揭晓反差' },
  { id: 'two_sides', label: '双人错位调解', desc: '听 A 一面之词 → 另一地点听 B 真实想法 → 制作人决定调解方式' },
  { id: 'multi_day_prep', label: '跨日秘密企划', desc: '接受秘密协助 → 跨小时/跨天准备线索或道具 → 迎来小型高潮' },
  { id: 'domino_chain', label: '连锁滚雪球', desc: '帮 A 做小事 → 引出 B 的阻碍或 C 的条件 → 串联多位偶像' },
  { id: 'storylet_window', label: '时窗偶遇', desc: '特定时间窗或天气触发的校园秘闻/秘密加练' },
]);

const ARCHETYPE_IDS = new Set(QUEST_ARCHETYPES.map((a) => a.id));
const TRIGGER_TYPES = new Set(['arrive', 'sns_read', 'item_deliver', 'talk_to', 'wait_until']);


// ---------- 每日 5 个动态支线池（不再自动塞入固定内置支线） ----------

export const BUILTIN_FREE_QUESTS = Object.freeze([]);
export const DAILY_SIDE_QUEST_TARGET = 5;

export function isSideQuest(quest) {
  return Boolean(quest) && !['bond', 'scout', 'cohabit'].includes(quest.type);
}

export function countOpenSideQuests(state) {
  return (state?.quests || []).filter((q) => isSideQuest(q) && (q.status === 'active' || q.status === 'hidden')).length;
}

/** 离线 / AI 不足时的多样化备用支线模板库（覆盖全校 13 人与多地点，绝不与已有任务重名） */
const FALLBACK_DAILY_TEMPLATES = Object.freeze([
  {
    slug: 'rooftop_lyric',
    title: '被风吹散的歌词草稿',
    archetype: 'object_trail',
    mechanisms: ['多层反差', '铺垫回扣'],
    surfaceGoal: '帮月村手毬找回吹出天台的练习歌词',
    hiddenTruth: '草稿背面写满了她不好意思让人看到的自我鼓励小字',
    keyActors: ['ttmr', 'fktn'],
    locationA: 'idol_rooftop',
    locationB: 'inner_garden',
    snsAuthor: '匿名（似乎很急）',
    snsText: '刚在天台练声时一阵风把我的本子吹下去了……好像飘进中庭那边的树丛了，如果有人捡到千万别翻背面！',
    step1: '去中庭树丛旁寻找被风吹落的歌词草稿',
    step2: '把歌词草稿带回天台交给月村手毬',
    choices: ['假装没看到背面，认真夸她的旋律想法', '笑着递给她，顺便问一句“这句自我鼓励很酷”'],
    stat: 'Vo',
  },
  {
    slug: 'cafeteria_pudding',
    title: '食堂限量布丁的秘密委托',
    archetype: 'two_sides',
    mechanisms: ['生活式展示', '性格碰撞'],
    surfaceGoal: '帮仓本千奈和筱泽广打听食堂午后限量甜点',
    hiddenTruth: '千奈其实是想买给最近体能课很累的广当惊喜，广却以为千奈自己馋了',
    keyActors: ['kcna', 'shro'],
    locationA: 'school_cafeteria',
    locationB: 'school_library',
    snsAuthor: '仓本千奈',
    snsText: '听说今天食堂午后有限量焦糖布丁！好想带一份去图书馆给重要的人惊喜，不知道现在还有没有呀～',
    step1: '前往食堂找仓本千奈确认限量布丁的线索',
    step2: '一起把甜点送到图书馆交给筱泽广',
    choices: ['顺势帮千奈圆场，把这份心意自然递给广', '提议三个人在图书馆外长椅一起分享'],
    stat: 'Vi',
  },
  {
    slug: 'council_budget',
    title: '学生会的神秘演出企划',
    archetype: 'two_sides',
    mechanisms: ['性格碰撞', '认知错位'],
    surfaceGoal: '协助十王星南与雨夜燕敲定校内小型演出的舞台方案',
    hiddenTruth: '两人表面意见针锋相对，其实都在暗中为对方留出最出彩的 solo 位',
    keyActors: ['jsna', 'atbm'],
    locationA: 'student_council',
    locationB: 'hall_exterior',
    snsAuthor: '学生会公告栏',
    snsText: '下周校内迷你公演的舞台灯光方案征集意见中，欢迎制作人科同学来学生会室聊聊想法。',
    step1: '去学生会室听听十王星南与雨夜燕的分歧',
    step2: '前往大堂外实地勘察场地并拍板方案',
    choices: ['点破两人都替对方留了位置，合二为一', '以制作人视角给出折中的双人同台灯光方案'],
    stat: 'Da',
  },
  {
    slug: 'tearoom_matcha',
    title: '茶室里的午后失眠处方',
    archetype: 'storylet_window',
    mechanisms: ['生活式展示', '关系留白'],
    surfaceGoal: '陪姬崎莉波和秦谷美铃在茶室试泡新到的花茶',
    hiddenTruth: '莉波担心美铃最近总在奇怪的地方打盹，想借品茶悄悄关心她的作息',
    keyActors: ['hrnm', 'hmsz'],
    locationA: 'school_tearoom',
    locationB: 'dorm_terrace',
    snsAuthor: '姬崎莉波',
    snsText: '今天收到了一批很香的洋甘菊红茶，下午在茶室泡好了，有空的话欢迎制作人和大家一起来歇歇脚哦。',
    step1: '前往茶室和姬崎莉波、秦谷美铃一起品茶聊天',
    step2: '傍晚顺路送美铃回宿舍门口并聊两句日常',
    choices: ['配合莉波温柔地关心美铃的睡眠习惯', '和美铃约定明天一起准时去训练室'],
    stat: 'Vi',
  },
  {
    slug: 'ground_sprint',
    title: '运动场的姐妹体能挑战',
    archetype: 'domino_chain',
    mechanisms: ['性格碰撞', '多层反差'],
    surfaceGoal: '在西侧运动场围观花海咲季与花海佑芽的计时挑战',
    hiddenTruth: '佑芽偷偷加练是为了追上姐姐的配速，咲季则暗中调整了秒表帮她建立信心',
    keyActors: ['hski', 'hume'],
    locationA: 'school_ground',
    locationB: 'dance_room',
    snsAuthor: '花海佑芽',
    snsText: '今天一定要在西侧运动场的折返跑赢过姐姐！制作人要是有空的话快来看我刷新纪录吧！',
    step1: '去西侧运动场当花海姐妹体能挑战的裁判',
    step2: '挑战结束后去舞蹈练习室一起做拉伸复盘',
    choices: ['认真报出真实成绩并夸奖佑芽的进步速度', '提议下次由制作人亲自设计双人接力训练'],
    stat: 'Da',
  },
  {
    slug: 'shopping_accessory',
    title: '商店街的舞台饰品寻宝',
    archetype: 'object_trail',
    mechanisms: ['多层反差', '生活式展示'],
    surfaceGoal: '陪葛城莉莉娅和紫云清夏在商店街挑选演出用小饰品',
    hiddenTruth: '莉莉娅其实想挑一对同款发饰，却不好意思直接说出来',
    keyActors: ['kllj', 'ssmk'],
    locationA: 'outing_shopping_street',
    locationB: 'outing_cafe',
    snsAuthor: '紫云清夏',
    snsText: '和莉莉娅来商店街淘舞台小饰品啦～不过她纠结了半天都不肯说最喜欢哪一对，求助制作人眼光！',
    step1: '前往拱廊商店街帮莉莉娅和清夏挑饰品',
    step2: '挑完后去附近的咖啡馆休息并聊聊下次舞台',
    choices: ['直接推荐一对呼应两人发色的同款发饰', '让她们互相帮对方挑选最衬气质的款式'],
    stat: 'Vi',
  },
  {
    slug: 'vocal_prince',
    title: '声乐室的帅气低音特训',
    archetype: 'domino_chain',
    mechanisms: ['多层反差', '认知错位'],
    surfaceGoal: '帮有村麻央在声乐练习室打磨新歌的帅气低音段落',
    hiddenTruth: '麻央心里其实也藏着对可爱风装扮的小憧憬，只是不好意思在学妹面前显露',
    keyActors: ['amao', 'fktn'],
    locationA: 'vocal_room',
    locationB: 'school_store',
    snsAuthor: '有村麻央',
    snsText: '下午会在声乐练习室尝试一段偏帅气风格的低音唱腔，如果制作人有空希望能来给点客观建议。',
    step1: '前往声乐练习室听有村麻央试唱并给出反馈',
    step2: '练习结束后顺路去小卖部买润喉饮料聊聊心声',
    choices: ['既肯定她的王子气场，也夸她偶尔流露的可爱一面', '从制作人角度帮她调整副歌的气息衔接'],
    stat: 'Vo',
  },
  {
    slug: 'library_mystery',
    title: '图书馆角落的夹页便签',
    archetype: 'object_trail',
    mechanisms: ['关系留白', '铺垫回扣'],
    surfaceGoal: '在图书馆和筱泽广一起破解旧乐谱里夹着的神秘便签',
    hiddenTruth: '那是几年前毕业生留下的舞台感想，意外戳中了广对“困难的事”的执着',
    keyActors: ['shro', 'jsna'],
    locationA: 'school_library',
    locationB: 'courtyard',
    snsAuthor: '筱泽广',
    snsText: '在图书馆最上层借到一本很旧的乐理书，里面夹着一张字迹褪色的便签……有点在意，待会儿还在这里。',
    step1: '去图书馆找筱泽广一起辨认旧乐谱里的便签',
    step2: '去庭院透透气并聊聊这张便签带来的灵感',
    choices: ['和她一起把便签里的句子改编成即兴练习题', '认真听她讲为什么偏偏喜欢挑战困难的舞台'],
    stat: 'Vo',
  },
]);

function buildQuestFromFallback(tpl, { index, day, visibility }) {
  const id = `daily_${day}_${tpl.slug}_${index}`;
  const isSns = visibility === 'sns';
  const leadId = tpl.keyActors[0];
  const secondId = tpl.keyActors[1] || leadId;
  const steps = isSns
    ? [
        {
          id: 's1',
          summary: `在初星圈看到了线索：去「${getSandboxLocation(tpl.locationA)?.label || tpl.locationA}」找${idolInfoById(leadId)?.name || ''}了解情况`,
          trigger: { type: 'arrive', locationId: tpl.locationA, fromMinutes: 6 * 60, untilMinutes: 23 * 60 + 45 },
          obstacle: '线索只是寥寥几句，需要当面聊才能知道真正的心意',
          snsPost: {
            id: `post_${id}`,
            author: tpl.snsAuthor,
            text: tpl.snsText,
          },
          l2Schedule: {
            idolId: leadId,
            locationId: tpl.locationA,
            fromMinutes: 6 * 60,
            untilMinutes: 23 * 60 + 45,
            activity: `在等制作人（${tpl.title}）`,
          },
        },
        {
          id: 's2',
          summary: tpl.step2,
          trigger: { type: 'arrive', locationId: tpl.locationB, fromMinutes: 6 * 60, untilMinutes: 23 * 60 + 45 },
          obstacle: tpl.hiddenTruth,
          l2Schedule: {
            idolId: secondId,
            locationId: tpl.locationB,
            fromMinutes: 6 * 60,
            untilMinutes: 23 * 60 + 45,
            activity: `等待推进「${tpl.title}」`,
          },
          choicePivot: tpl.choices,
        },
      ]
    : [
        {
          id: 's1',
          summary: tpl.step1,
          trigger: { type: 'arrive', locationId: tpl.locationA, fromMinutes: 6 * 60, untilMinutes: 23 * 60 + 45 },
          obstacle: '刚巧撞见了现场的小插曲',
          l2Schedule: {
            idolId: leadId,
            locationId: tpl.locationA,
            fromMinutes: 6 * 60,
            untilMinutes: 23 * 60 + 45,
            activity: `在等制作人（${tpl.title}）`,
          },
        },
        {
          id: 's2',
          summary: tpl.step2,
          trigger: { type: 'arrive', locationId: tpl.locationB, fromMinutes: 6 * 60, untilMinutes: 23 * 60 + 45 },
          obstacle: tpl.hiddenTruth,
          l2Schedule: {
            idolId: secondId,
            locationId: tpl.locationB,
            fromMinutes: 6 * 60,
            untilMinutes: 23 * 60 + 45,
            activity: `等待推进「${tpl.title}」`,
          },
          choicePivot: tpl.choices,
        },
      ];

  return {
    id,
    type: 'side',
    visibility,
    status: isSns ? 'active' : 'hidden',
    archetype: tpl.archetype,
    mechanisms: tpl.mechanisms,
    title: tpl.title,
    surfaceGoal: tpl.surfaceGoal,
    hiddenTruth: tpl.hiddenTruth,
    keyActors: [...tpl.keyActors],
    keyItems: [],
    unlockCondition: isSns ? null : { locationId: tpl.locationA },
    steps,
    rewards: {
      bond: { [leadId]: 8, ...(secondId !== leadId ? { [secondId]: 5 } : {}) },
      memoryHooks: [{ idolId: leadId, text: `和制作人一起完成了「${tpl.title}」` }],
      gameplay: { stat: tpl.stat || 'Vo', amount: 12, note: `完成了校园支线「${tpl.title}」（全担当 ${tpl.stat || 'Vo'} +12）` },
    },
  };
}

// ---------- 质量闸门校验（Stage A Quest Architect） ----------

export function validateQuestBlueprint(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['蓝图不是合法 JSON 对象'], quest: null };

  const title = String(raw.title || '').trim().slice(0, 24);
  if (!title) errors.push('缺少 title');

  const archetype = ARCHETYPE_IDS.has(raw.archetype) ? raw.archetype : '';
  if (!archetype) errors.push('archetype 必须是五大原型之一');

  const surfaceGoal = String(raw.surfaceGoal || raw.surface_goal || '').trim().slice(0, 100);
  const hiddenTruth = String(raw.hiddenTruth || raw.hidden_truth || '').trim().slice(0, 140);
  if (!surfaceGoal) errors.push('缺少 surfaceGoal');
  if (!hiddenTruth || hiddenTruth === surfaceGoal) errors.push('必须包含与表面目标不同的 hiddenTruth（隐藏反差/真相）');

  const mechanisms = (Array.isArray(raw.mechanisms) ? raw.mechanisms : [])
    .map((m) => String(m || '').trim())
    .filter((m) => OUTING_MECHANISMS.includes(m));
  if (!mechanisms.length) errors.push('mechanisms 至少选 1 个 OUTING_MECHANISMS');

  const keyActors = [...new Set((Array.isArray(raw.keyActors || raw.key_actors) ? (raw.keyActors || raw.key_actors) : [])
    .map((a) => canonicalFreeIdolId(a))
    .filter(Boolean))];
  if (!keyActors.length) errors.push('keyActors 至少包含 1 位有效偶像');

  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  if (rawSteps.length < 2) errors.push('复杂任务必须至少包含 2 个步骤（拒绝单步线性跑腿）');

  const locations = new Set();
  let hasChoicePivot = false;
  let hasObstacle = false;
  let usesExternalTrigger = false;

  const steps = rawSteps.slice(0, 4).map((step, idx) => {
    const tRaw = step?.trigger || {};
    const tType = TRIGGER_TYPES.has(tRaw.type) ? tRaw.type : 'arrive';
    if (tType !== 'arrive') usesExternalTrigger = true;
    const locId = canonicalFreeLocationId(tRaw.locationId || tRaw.location || '');
    if (locId) locations.add(locId);
    const fromM = parseClockText(tRaw.fromMinutes ?? tRaw.from) ?? 8 * 60;
    const untilM = parseClockText(tRaw.untilMinutes ?? tRaw.until) ?? 22 * 60;
    const obstacle = String(step?.obstacle || '').trim().slice(0, 120);
    if (obstacle) hasObstacle = true;
    const choicePivot = (Array.isArray(step?.choicePivot || step?.choice_pivot) ? (step.choicePivot || step.choice_pivot) : [])
      .map((c) => String(c || '').trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 3);
    if (choicePivot.length >= 2) hasChoicePivot = true;

    let l2Schedule = null;
    if (step?.l2Schedule || step?.l2_schedule) {
      const s = step.l2Schedule || step.l2_schedule;
      const sid = canonicalFreeIdolId(s.idolId || s.idol);
      const sloc = canonicalFreeLocationId(s.locationId || s.location);
      if (sid && sloc) {
        l2Schedule = {
          idolId: sid,
          locationId: sloc,
          fromMinutes: parseClockText(s.fromMinutes ?? s.from) ?? fromM,
          untilMinutes: parseClockText(s.untilMinutes ?? s.until) ?? untilM,
          activity: String(s.activity || '等待制作人到来').slice(0, 80),
        };
      }
    }

    return {
      id: String(step?.id || `s${idx + 1}`),
      summary: String(step?.summary || '').trim().slice(0, 120),
      trigger: {
        type: tType,
        ...(locId ? { locationId: locId } : {}),
        ...(tRaw.postId ? { postId: String(tRaw.postId) } : {}),
        ...(tRaw.itemId ? { itemId: String(tRaw.itemId) } : {}),
        ...(tRaw.idolId || tRaw.idol ? { idolId: canonicalFreeIdolId(tRaw.idolId || tRaw.idol) } : {}),
        fromMinutes: fromM,
        untilMinutes: untilM > fromM ? untilM : clampMinutes(fromM + 120),
      },
      obstacle,
      ...(step?.snsPost ? { snsPost: step.snsPost } : {}),
      ...(step?.grantItem ? { grantItem: step.grantItem } : {}),
      ...(l2Schedule ? { l2Schedule } : {}),
      ...(choicePivot.length ? { choicePivot } : {}),
    };
  });

  if (steps.some((s) => !s.summary)) errors.push('每个步骤都必须有 summary');
  if (!hasObstacle) errors.push('至少一个步骤必须有明确的 obstacle（阻碍）');
  if (!hasChoicePivot) errors.push('至少一个步骤必须有包含 ≥2 个选项的 choicePivot（抉择支点）');
  if (locations.size < 2 && !usesExternalTrigger) {
    errors.push('任务必须跨至少 2 个地点或联动至少 1 种外围原语（初星圈/道具/对话/跨时窗）');
  }

  if (errors.length) return { ok: false, errors, quest: null };

  const bondRaw = raw.rewards?.bond && typeof raw.rewards.bond === 'object' ? raw.rewards.bond : {};
  const bond = {};
  for (const [k, v] of Object.entries(bondRaw)) {
    const id = canonicalFreeIdolId(k);
    if (id && Number.isFinite(Number(v)) && Number(v) !== 0) bond[id] = Math.round(Number(v));
  }
  const gpStat = ['Vo', 'Da', 'Vi'].includes(raw.rewards?.gameplay?.stat) ? raw.rewards.gameplay.stat : 'Vi';
  const gpAmount = Math.max(5, Math.min(25, Math.round(Number(raw.rewards?.gameplay?.amount) || 12)));

  return {
    ok: true,
    errors: [],
    quest: {
      id: String(raw.id || `quest_${Date.now().toString(36)}`),
      type: raw.type === 'bond' ? 'bond' : (raw.type === 'issue' ? 'issue' : 'story'),
      archetype,
      mechanisms,
      title,
      surfaceGoal,
      hiddenTruth,
      keyActors,
      keyItems: Array.isArray(raw.keyItems) ? raw.keyItems : [],
      status: 'active',
      currentStepIndex: 0,
      steps,
      rewards: {
        bond: Object.keys(bond).length ? bond : { [keyActors[0]]: 8 },
        memoryHooks: Array.isArray(raw.rewards?.memoryHooks) ? raw.rewards.memoryHooks : [{ idolId: keyActors[0], text: `一起经历了「${title}」` }],
        gameplay: {
          stat: gpStat,
          amount: gpAmount,
          note: String(raw.rewards?.gameplay?.note || `积累了舞台经验（全担当 ${gpStat} +${gpAmount}）`),
        },
      },
    },
  };
}

// ---------- 任务状态机：激活、触发检测、推进与结算 ----------

function inferStepActors(quest, step) {
  if (step?.l2Schedule?.idolId) return [canonicalFreeIdolId(step.l2Schedule.idolId)].filter(Boolean);
  if (step?.trigger?.idolId) return [canonicalFreeIdolId(step.trigger.idolId)].filter(Boolean);
  const text = `${step?.summary || ''} ${step?.obstacle || ''}`;
  const matched = [];
  for (const id of quest?.keyActors || []) {
    const info = idolInfoById(id);
    if (!info) continue;
    if (text.includes(info.name) || text.includes(info.short)) matched.push(id);
  }
  if (matched.length) return [...new Set(matched)];
  const fallback = canonicalFreeIdolId(quest?.keyActors?.[0]);
  return fallback ? [fallback] : [];
}

function syncQuestL2Schedule(state, quest, { forceRelocate = false } = {}) {
  if (!quest || quest.status !== 'active') return state;
  const step = quest.steps?.[quest.currentStepIndex];
  if (!step) return state;

  const sch = step.l2Schedule;
  const trig = step.trigger || {};
  let locationId = canonicalFreeLocationId(sch?.locationId || (trig.type !== 'sns_read' ? trig.locationId : ''));
  if (!locationId && trig.type !== 'sns_read') {
    const inferred = resolveLocationIntent(`${step.summary || ''} ${quest.surfaceGoal || ''}`);
    if (inferred.kind === 'exact') locationId = inferred.locationId;
  }
  if (!locationId) return state;

  const actors = inferStepActors(quest, step);
  if (!actors.length) return state;

  const fromMinutes = Number.isFinite(sch?.fromMinutes)
    ? sch.fromMinutes
    : (Number.isFinite(trig.fromMinutes) ? trig.fromMinutes : 6 * 60);
  const untilMinutes = Number.isFinite(sch?.untilMinutes)
    ? sch.untilMinutes
    : (Number.isFinite(trig.untilMinutes) ? trig.untilMinutes : 23 * 60 + 45);
  const activity = sch?.activity || `在等制作人（${quest.title}）`;

  const prefix = `q-l2-${quest.id}-${step.id}`;
  const existing = (state.worldOverrides?.schedules || []).filter((s) => s.id !== prefix && !String(s.id || '').startsWith(`${prefix}-`));
  const nextStays = { ...(state.worldOverrides?.stays || {}) };
  for (const idolId of actors) {
    if (forceRelocate) delete nextStays[idolId];
    existing.push({
      id: actors.length === 1 ? prefix : `${prefix}-${idolId}`,
      idolId,
      locationId,
      activity,
      fromMinutes: forceRelocate ? 6 * 60 : fromMinutes,
      untilMinutes: forceRelocate ? 23 * 60 + 45 : untilMinutes,
      source: 'quest',
    });
  }
  return {
    ...state,
    worldOverrides: {
      ...(state.worldOverrides || { stays: {} }),
      stays: nextStays,
      schedules: existing.slice(-32),
    },
  };
}

/** Force-relocate a single quest's key actor(s) to its target location (unblocks stuck quests). */
export function relocateQuestActors(state, questId) {
  const quest = (state?.quests || []).find((q) => q.id === questId && q.status === 'active');
  if (!quest) return { ok: false, state, quest: null };
  return { ok: true, state: syncQuestL2Schedule(state, quest, { forceRelocate: true }), quest };
}

/** Abandon an active quest and clean up its L2 schedules. */
export function abandonQuest(state, questId) {
  const target = (state?.quests || []).find((q) => q.id === questId);
  if (!target) return { ok: false, state };
  const nextQuests = (state.quests || []).filter((q) => q.id !== questId);
  const nextSchedules = (state.worldOverrides?.schedules || []).filter((s) => !String(s.id || '').startsWith(`q-l2-${questId}-`));
  return {
    ok: true,
    state: {
      ...state,
      quests: nextQuests,
      worldOverrides: {
        ...(state.worldOverrides || { stays: {} }),
        schedules: nextSchedules,
      },
    },
  };
}

/** Re-sync L2 schedules for ALL active quests (e.g. on boot or right after sleepToNextDay). */
export function syncAllActiveQuestSchedules(state) {
  let next = state;
  for (const q of state?.quests || []) {
    if (q.status === 'active') next = syncQuestL2Schedule(next, q);
  }
  return next;
}

function grantStepItem(state, item) {
  if (!item?.id || !item?.name) return state;
  const list = Array.isArray(state.keyItems) ? state.keyItems : [];
  if (list.some((x) => x.id === item.id)) return state;
  return { ...state, keyItems: [...list, { id: item.id, name: item.name }] };
}

export function activateQuest(state, questInput) {
  const existing = (state.quests || []).find((q) => q.id === questInput.id);
  if (existing) return state;
  const quest = {
    ...JSON.parse(JSON.stringify(questInput)),
    status: 'active',
    currentStepIndex: 0,
    startedDay: state.day || 1,
  };
  let next = { ...state, quests: [...(state.quests || []), quest] };
  const firstStep = quest.steps?.[0];
  if (firstStep?.grantItem) next = grantStepItem(next, firstStep.grantItem);
  next = syncQuestL2Schedule(next, quest);
  return next;
}

/** Auto-discover hidden daily side quests when arriving at their unlock location. */
export function discoverQuestsAtLocation(state, locationId = state.currentLocationId) {
  const loc = canonicalFreeLocationId(locationId);
  let next = state;
  const newlyUnlocked = [];
  const nextQuests = [...(next.quests || [])];
  let changed = false;

  for (let i = 0; i < nextQuests.length; i += 1) {
    const q = nextQuests[i];
    if (q.status !== 'hidden') continue;
    const unlockLoc = canonicalFreeLocationId(q.unlockCondition?.locationId || q.steps?.[0]?.trigger?.locationId);
    if (!unlockLoc || unlockLoc !== loc) continue;
    const activated = { ...q, status: 'active', discoveredDay: next.day || 1 };
    nextQuests[i] = activated;
    newlyUnlocked.push(activated);
    changed = true;
  }

  if (changed) {
    next = { ...next, quests: nextQuests };
    for (const q of newlyUnlocked) {
      const firstStep = q.steps?.[0];
      if (firstStep?.grantItem) next = grantStepItem(next, firstStep.grantItem);
      next = syncQuestL2Schedule(next, q);
    }
  }
  return { state: next, newlyUnlocked };
}

/**
 * Replenish open side quests (active + hidden) up to `target` (default 5).
 * Unfinished quests are NEVER removed; completed ones leave open slots that get topped up next day.
 * Splits new quests between `sns` (clue posted on 初星圈) and `hidden` (discovered by visiting location).
 */
export function replenishDailySideQuests(state, { aiQuests = [], target = DAILY_SIDE_QUEST_TARGET } = {}) {
  const openSide = (state.quests || []).filter((q) => isSideQuest(q) && (q.status === 'active' || q.status === 'hidden'));
  const missing = Math.max(0, target - openSide.length);
  if (missing === 0) return { state, added: [], snsAdded: 0, hiddenAdded: 0 };

  const existingTitles = new Set((state.quests || []).map((q) => String(q.title || '').trim()));
  const existingSns = openSide.filter((q) => q.visibility === 'sns' || q.steps?.[0]?.snsPost).length;
  const targetSns = Math.ceil(target / 2); // 3 SNS-clue + 2 hidden out of 5
  let needSns = Math.max(0, targetSns - existingSns);

  let next = state;
  const added = [];
  let snsAdded = 0;
  let hiddenAdded = 0;
  const day = state.day || 1;

  const pushQuest = (rawQuest, preferredVis) => {
    if (added.length >= missing) return;
    const title = String(rawQuest?.title || '').trim();
    if (!title || existingTitles.has(title)) return;
    existingTitles.add(title);

    const hasSns = Boolean(rawQuest.steps?.[0]?.snsPost);
    const vis = preferredVis || (needSns > 0 || hasSns ? 'sns' : 'hidden');
    const isSns = vis === 'sns';
    if (isSns) { needSns = Math.max(0, needSns - 1); snsAdded += 1; }
    else hiddenAdded += 1;

    const firstLoc = canonicalFreeLocationId(rawQuest.unlockCondition?.locationId || rawQuest.steps?.[0]?.trigger?.locationId || 'inner_garden') || 'inner_garden';
    const leadId = rawQuest.keyActors?.[0] || 'fktn';
    const leadName = idolInfoById(leadId)?.name || '匿名同学';
    const steps = JSON.parse(JSON.stringify(rawQuest.steps || []));
    if (isSns && steps[0] && !steps[0].snsPost) {
      steps[0].snsPost = {
        id: `post_${rawQuest.id || `daily_${day}_${added.length}`}`,
        author: leadName,
        text: `${rawQuest.surfaceGoal || rawQuest.title}……有空的话能来「${getSandboxLocation(firstLoc)?.label || '校内'}」帮帮我吗？`,
      };
    }

    const finalQuest = {
      ...JSON.parse(JSON.stringify(rawQuest)),
      id: rawQuest.id || `daily_${day}_${added.length}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'side',
      visibility: vis,
      status: isSns ? 'active' : 'hidden',
      currentStepIndex: 0,
      startedDay: day,
      unlockCondition: isSns ? null : { locationId: firstLoc },
      steps,
    };

    next = { ...next, quests: [...(next.quests || []), finalQuest] };
    if (isSns) {
      if (finalQuest.steps?.[0]?.grantItem) next = grantStepItem(next, finalQuest.steps[0].grantItem);
      next = syncQuestL2Schedule(next, finalQuest);
    }
    added.push(finalQuest);
  };

  // 1. Consume valid AI-generated quests first
  for (const q of Array.isArray(aiQuests) ? aiQuests : []) {
    if (added.length >= missing) break;
    pushQuest(q, q.visibility === 'sns' || q.visibility === 'hidden' ? q.visibility : null);
  }

  // 2. Fill any remaining slots up to 5 with varied procedural campus templates
  const totalTpls = FALLBACK_DAILY_TEMPLATES.length;
  for (let offset = 0; offset < totalTpls && added.length < missing; offset += 1) {
    const tpl = FALLBACK_DAILY_TEMPLATES[(day * 3 + offset) % totalTpls];
    if (existingTitles.has(tpl.title)) continue;
    const vis = needSns > 0 ? 'sns' : 'hidden';
    const built = buildQuestFromFallback(tpl, { index: added.length + 1, day, visibility: vis });
    pushQuest(built, vis);
  }

  return { state: next, added, snsAdded, hiddenAdded };
}

/** Build a 1-shot AI prompt to generate `count` daily side quests (split between SNS-clue & hidden). */
export function buildDailyQuestBatchPrompt(state, count = DAILY_SIDE_QUEST_TARGET) {
  const existingTitles = (state?.quests || []).map((q) => q.title).filter(Boolean).slice(-12);
  const snsCount = Math.ceil(count / 2);
  const hiddenCount = Math.max(0, count - snsCount);
  return [
    `你是「初星学园 · 自由沙盒」的每日任务架构师。请一次性构思 ${count} 个彼此不同、充满校园生活感与人物反差的支线任务，输出为纯 JSON 数组（不要 Markdown 围栏，不要解释文字）。`,
    `其中 ${snsCount} 个设为 "visibility": "sns"（在 steps[0] 附带一条自然的初星圈帖子 snsPost: { "id": "...", "author": "...", "text": "..." } 作为线索），另外 ${hiddenCount} 个设为 "visibility": "hidden"（玩家走到 steps[0].trigger.locationId 时惊喜触发的隐藏支线，不要写 snsPost）。`,
    existingTitles.length ? `严禁重复以下已有任务标题：${existingTitles.join('、')}。` : '',
    '铁律：steps[i].summary 必须用自然中文写给玩家看，绝对不要出现 talk_to / arrive / item_deliver / 原语 / locationId 等程序术语！',
    '每个任务必须包含 2 个步骤，且每个步骤的 trigger.locationId 必须从以下真实地点中选取：home_classroom, idol_classroom, school_cafeteria, school_library, idol_rooftop, dance_room, vocal_room, visual_room, student_council, school_tearoom, inner_garden, courtyard, school_ground, dorm_terrace, outing_shopping_street, outing_cafe。',
    `每项 JSON 结构：{ "title": "8字以内", "visibility": "sns|hidden", "archetype": "object_trail|two_sides|multi_day_prep|domino_chain|storylet_window", "mechanisms": ["多层反差"], "surfaceGoal": "表面目标", "hiddenTruth": "与表面不同的反差真相", "keyActors": ["花海咲季","月村手毬"], "steps": [ { "id": "s1", "summary": "自然中文指引", "trigger": { "type": "arrive", "locationId": "school_library", "from": "08:00", "until": "21:00" }, "obstacle": "小阻碍", "snsPost": { "id": "p1", "author": "角色名或匿名", "text": "初星圈动态正文" } }, { "id": "s2", "summary": "自然中文指引", "trigger": { "type": "arrive", "locationId": "inner_garden", "from": "08:00", "until": "21:00" }, "obstacle": "反转", "choicePivot": ["选项A","选项B"] } ], "rewards": { "bond": { "花海咲季": 8 }, "gameplay": { "stat": "Vo", "amount": 12, "note": "一句话收获" } } }`,
  ].filter(Boolean).join('\n');
}

export function parseDailyQuestBatch(rawText) {
  const cleaned = String(rawText || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  try {
    const arr = JSON.parse(cleaned.slice(start, end + 1));
    if (!Array.isArray(arr)) return [];
    const valid = [];
    for (const item of arr) {
      const checked = validateQuestBlueprint(item);
      if (checked.ok && checked.quest) {
        valid.push({
          ...checked.quest,
          visibility: item.visibility === 'hidden' ? 'hidden' : 'sns',
        });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

/** Collect all visible SNS posts attached to active quest steps. */
export function questSnsPosts(state) {
  const posts = [];
  for (const q of state.quests || []) {
    if (q.status !== 'active') continue;
    const step = q.steps?.[q.currentStepIndex];
    if (step?.snsPost) {
      posts.push({
        questId: q.id,
        questTitle: q.title,
        stepId: step.id,
        ...step.snsPost,
      });
    }
  }
  return posts;
}

/** Check which active quests have a step ready to trigger at the current location/time. */
export function readyQuestStepsHere(state, { presentIdolIds = [] } = {}) {
  const loc = canonicalFreeLocationId(state.currentLocationId);
  const now = clampMinutes(state.clockMinutes);
  const itemIds = new Set((state.keyItems || []).map((i) => i.id));
  const presentSet = new Set(presentIdolIds);
  const ready = [];

  for (const q of state.quests || []) {
    if (q.status !== 'active') continue;
    const step = q.steps?.[q.currentStepIndex];
    if (!step?.trigger) continue;
    const t = step.trigger;
    const inWindow = (t.fromMinutes == null || now >= t.fromMinutes) && (t.untilMinutes == null || now <= t.untilMinutes);
    let matchedCurrent = false;
    if (inWindow) {
      if (t.type === 'arrive' && t.locationId === loc) {
        ready.push({ quest: q, step, earlyResolve: false, targetStepIndex: q.currentStepIndex });
        matchedCurrent = true;
      } else if (t.type === 'item_deliver' && t.locationId === loc && (!t.itemId || itemIds.has(t.itemId))) {
        ready.push({ quest: q, step, earlyResolve: false, targetStepIndex: q.currentStepIndex });
        matchedCurrent = true;
      } else if (t.type === 'talk_to' && (!t.locationId || t.locationId === loc) && (!t.idolId || presentSet.has(t.idolId))) {
        ready.push({ quest: q, step, earlyResolve: false, targetStepIndex: q.currentStepIndex });
        matchedCurrent = true;
      } else if (t.type === 'wait_until' && (!t.locationId || t.locationId === loc)) {
        ready.push({ quest: q, step, earlyResolve: false, targetStepIndex: q.currentStepIndex });
        matchedCurrent = true;
      }
    }
    if (matchedCurrent) continue;

    // Early-resolution shortcut: if the player already holds the required item and meets the
    // target actor directly here (even outside the planned location/time window or before
    // intermediate clue steps), allow delivering/resolving immediately.
    for (let j = q.currentStepIndex; j < (q.steps?.length || 0); j += 1) {
      const future = q.steps[j];
      const ft = future?.trigger;
      if (!ft) continue;
      if (ft.type === 'item_deliver' && ft.itemId && itemIds.has(ft.itemId)) {
        const targetActor = canonicalFreeIdolId(ft.idolId || future.l2Schedule?.idolId || q.keyActors?.[0]);
        if (targetActor && presentSet.has(targetActor)) {
          ready.push({ quest: q, step: future, earlyResolve: true, targetStepIndex: j });
          break;
        }
      }
    }
  }
  return ready;
}

/** Advance a quest step (or jump-complete up to `targetStepIndex`); when the final step completes, distribute dual rewards & unlock bond cap if type === 'bond'. */
export function completeQuestStep(state, questId, { chosenOption = '', targetStepIndex = null, bondMemory = '' } = {}) {
  const idx = (state.quests || []).findIndex((q) => q.id === questId && q.status === 'active');
  if (idx < 0) return { state, completed: false, quest: null };

  const quest = state.quests[idx];
  const resolvedStepIdx = Number.isInteger(targetStepIndex) && targetStepIndex >= quest.currentStepIndex && targetStepIndex < quest.steps.length
    ? targetStepIndex
    : quest.currentStepIndex;
  let next = state;

  // Consume delivered key items and remove L2 schedules for all steps up through resolvedStepIdx
  const consumedItemIds = new Set();
  const clearedPrefixes = [];
  for (let i = quest.currentStepIndex; i <= resolvedStepIdx; i += 1) {
    const s = quest.steps[i];
    if (!s) continue;
    if (s.trigger?.type === 'item_deliver' && s.trigger.itemId) consumedItemIds.add(s.trigger.itemId);
    clearedPrefixes.push(`q-l2-${quest.id}-${s.id}`);
  }
  if (consumedItemIds.size) {
    next = {
      ...next,
      keyItems: (next.keyItems || []).filter((i) => !consumedItemIds.has(i.id)),
    };
  }
  next = {
    ...next,
    worldOverrides: {
      ...(next.worldOverrides || { stays: {} }),
      schedules: (next.worldOverrides?.schedules || []).filter((s) => !clearedPrefixes.some((p) => s.id === p || String(s.id || '').startsWith(`${p}-`))),
    },
  };

  const nextStepIdx = resolvedStepIdx + 1;
  const finished = nextStepIdx >= quest.steps.length;
  const updatedQuest = {
    ...quest,
    currentStepIndex: finished ? quest.steps.length : nextStepIdx,
    status: finished ? 'completed' : 'active',
    ...(chosenOption ? { lastChoice: chosenOption } : {}),
  };

  const nextQuests = [...next.quests];
  nextQuests[idx] = updatedQuest;
  next = { ...next, quests: nextQuests };

  if (!finished) {
    const upcoming = updatedQuest.steps[nextStepIdx];
    if (upcoming?.grantItem) next = grantStepItem(next, upcoming.grantItem);
    next = syncQuestL2Schedule(next, updatedQuest);
    return { state: next, completed: false, quest: updatedQuest };
  }

  // If this is a scouting quest (`type === 'scout'`), formally sign the idol as a produced idol!
  if (updatedQuest.type === 'scout' && updatedQuest.scoutTargetId) {
    next = recruitAsProduced(next, updatedQuest.scoutTargetId);
  }

  // Final completion: dual rewards (emotional + gameplay)
  const rewards = updatedQuest.rewards || {};
  if (rewards.bond && typeof rewards.bond === 'object') {
    for (const [id, delta] of Object.entries(rewards.bond)) {
      const num = Number(delta);
      next = applyAffectionChange(next, id, num);
      next = applyBondChange(next, id, num, { bypassCap: updatedQuest.type === 'bond' });
    }
  }

  // If this is a cohabitation prep quest (`type === 'cohabit'`), unlock cohabitation!
  if (updatedQuest.type === 'cohabit' && updatedQuest.cohabitTargetId) {
    next = enableCohabitation(next, updatedQuest.cohabitTargetId);
  }

  // A bond invitation ends with its episode watched (sandbox-free-bond.js): the cap moves to the next episode.
  if (updatedQuest.type === 'bond' && updatedQuest.bondTargetId) {
    const id = updatedQuest.bondTargetId;
    const entry = next.roster?.[id];
    const rank = entry && freeBondStatus(entry).rank;
    if (rank && (!updatedQuest.bondRankId || rank.id === updatedQuest.bondRankId)) {
      next = {
        ...next,
        roster: { ...next.roster, [id]: markFreeBondSeenEntry(entry, rank, { day: next.day, memory: bondMemory }) },
      };
    }
  }

  // Memory hooks
  if (Array.isArray(rewards.memoryHooks)) {
    const nextRoster = { ...next.roster };
    for (const hook of rewards.memoryHooks) {
      const id = canonicalFreeIdolId(hook?.idolId || hook?.idol);
      const txt = String(hook?.text || '').trim().slice(0, 60);
      if (!id || !txt || !nextRoster[id]) continue;
      const cur = nextRoster[id].memoryHooks || [];
      if (!cur.includes(txt)) {
        nextRoster[id] = { ...nextRoster[id], memoryHooks: [...cur, txt].slice(-12) };
      }
    }
    next = { ...next, roster: nextRoster };
  }

  // Gameplay reward: boost produced idols' stats (feeds First Live threshold!)
  if (rewards.gameplay?.stat && Number(rewards.gameplay?.amount) > 0) {
    const statKey = rewards.gameplay.stat;
    const amt = Math.round(Number(rewards.gameplay.amount));
    const nextRoster = { ...next.roster };
    for (const [id, entry] of Object.entries(nextRoster)) {
      if (!entry.isProduced) continue;
      nextRoster[id] = {
        ...entry,
        stats: { ...entry.stats, [statKey]: (Number(entry.stats?.[statKey]) || 0) + amt },
      };
    }
    next = { ...next, roster: nextRoster };
  }

  return { state: next, completed: true, quest: updatedQuest };
}

/** Resolve an active quest early by ID or title match (e.g. when player hands over a quest item in free chat). */
export function resolveQuestEarly(state, questRef, { chosenOption = '提前当面解决' } = {}) {
  const key = String(questRef || '').trim();
  if (!key) return { state, completed: false, quest: null };
  // Bond episodes are watched on their own (sandbox-free-bond.js), never resolved from chat.
  const target = (state.quests || []).find((q) => (
    q.status === 'active'
    && q.type !== 'bond'
    && (q.id === key || q.title === key || q.title.includes(key) || key.includes(q.title))
  ));
  if (!target || !target.steps?.length) return { state, completed: false, quest: null };
  return completeQuestStep(state, target.id, {
    chosenOption,
    targetStepIndex: target.steps.length - 1,
  });
}

/**
 * Keep one bond invitation (`type: 'bond'`) per produced idol whose next bond
 * episode is ready (sandbox-free-bond.js: bond reached the episode's threshold
 * and its condition is met). She invites the producer to that episode's place;
 * watching the episode there completes it. Invitations for idols who are no
 * longer produced, for episodes already watched, and old cap-based ones
 * (`bond_<id>_cap_<n>`) are dropped.
 */
export function ensureBondBreakthroughQuests(state) {
  let next = state;
  const stale = new Set();
  for (const q of next.quests || []) {
    if (q.type !== 'bond' || q.status !== 'active') continue;
    const target = next.roster?.[q.bondTargetId || q.keyActors?.[0]];
    const status = target?.isProduced ? freeBondStatus(target) : null;
    if (!status?.ready || q.bondRankId !== status.rank.id) stale.add(q.id);
  }
  if (stale.size > 0) {
    next = {
      ...next,
      quests: (next.quests || []).filter((q) => !stale.has(q.id)),
      worldOverrides: {
        ...(next.worldOverrides || { stays: {}, schedules: [] }),
        schedules: (next.worldOverrides?.schedules || []).filter(
          (s) => ![...stale].some((id) => String(s.id || '').startsWith(`q-l2-${id}-`)),
        ),
      },
    };
  }

  const created = [];
  for (const entry of Object.values(next.roster || {})) {
    if (!entry.isProduced) continue;
    const status = freeBondStatus(entry);
    if (!status.ready) continue;
    const rank = status.rank;
    const questId = `bond_${entry.idolId}_rank_${rank.id}`;
    if ((next.quests || []).some((q) => q.id === questId)) continue;
    const locId = canonicalFreeLocationId(rank.locationId) || 'outing_cafe';
    const placeLabel = getSandboxLocation(locId)?.label || '咖啡馆';
    const title = `羁绊剧情 · ${rank.title}`;
    const bondQuest = {
      id: questId,
      type: 'bond',
      bondTargetId: entry.idolId,
      bondRankId: rank.id,
      bondRelationTag: rank.stage,
      archetype: 'storylet_window',
      mechanisms: ['多层反差', '关系留白'],
      title,
      surfaceGoal: `赴${entry.name}的邀约，去${placeLabel}见面`,
      hiddenTruth: rank.seed,
      keyActors: [entry.idolId],
      keyItems: [],
      steps: [
        {
          id: 'b1',
          summary: `${entry.name}约你在「${placeLabel}」见面（羁绊剧情第 ${rank.id} 话《${rank.title}》）`,
          trigger: { type: 'arrive', locationId: locId, fromMinutes: 8 * 60, untilMinutes: 22 * 60 },
          obstacle: '',
          l2Schedule: {
            idolId: entry.idolId,
            locationId: locId,
            fromMinutes: 8 * 60,
            untilMinutes: 22 * 60,
            activity: `在${placeLabel}等你赴约`,
          },
          choicePivot: ['观看羁绊剧情'],
        },
      ],
      rewards: {
        bond: { [entry.idolId]: 3 },
      },
    };
    next = activateQuest(next, bondQuest);
    created.push(bondQuest);
  }
  return { state: next, created };
}

/**
 * Start a character-specific Scouting Quest (`type: 'scout'`) instead of an
 * instant 1-click recruitment, matching hatsu-produce-local's scouting flow.
 */
export function startScoutQuest(state, idolId) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!id || !entry || entry.isProduced) return { ok: false, reason: 'already_produced', state, quest: null };
  const questId = `scout_${id}`;
  const existing = (state.quests || []).find((q) => q.id === questId);
  if (existing) return { ok: true, alreadyActive: true, state, quest: existing };

  const profile = SCOUT_PROFILES[id] || {
    locationId: state.currentLocationId,
    title: `担当劝诱 · ${entry.name}`,
    surfaceGoal: `向${entry.name}发出正式担当邀约`,
    hiddenTruth: `${entry.name}正在观察制作人是否真正理解她的梦想与特质`,
    obstacle: '需要制作人用真诚且切中要害的话语打动她',
    choices: ['诚恳说出欣赏她的地方并发出担当邀约', '提出为她量身定制的成长方向'],
  };
  const locId = canonicalFreeLocationId(state.currentLocationId) || canonicalFreeLocationId(profile.locationId) || 'home_classroom';
  const placeLabel = getSandboxLocation(locId)?.label || '学园';

  const scoutQuest = {
    id: questId,
    type: 'scout',
    scoutTargetId: id,
    archetype: 'two_sides',
    mechanisms: ['多层反差', '性格碰撞'],
    title: profile.title,
    surfaceGoal: profile.surfaceGoal,
    hiddenTruth: profile.hiddenTruth,
    keyActors: [id],
    keyItems: [],
    steps: [
      {
        id: 'sc1',
        summary: `在「${placeLabel}」与${entry.name}面对面交谈，正式劝诱她成为你的担当`,
        trigger: { type: 'talk_to', locationId: locId, idolId: id, fromMinutes: 6 * 60, untilMinutes: 23 * 60 + 45 },
        obstacle: profile.obstacle,
        l2Schedule: {
          idolId: id,
          locationId: locId,
          fromMinutes: 6 * 60,
          untilMinutes: 23 * 60 + 45,
          activity: '等待制作人的正式劝诱',
        },
        choicePivot: profile.choices,
      },
    ],
    rewards: {
      bond: { [id]: 8 },
      memoryHooks: [{ idolId: id, text: `在${placeLabel}接受了制作人的正式担当劝诱` }],
      gameplay: { stat: 'Vo', amount: 10, note: `${entry.name}正式成为你的担当偶像！` },
    },
  };
  const next = activateQuest(state, scoutQuest);
  return { ok: true, alreadyActive: false, state: next, quest: scoutQuest };
}

/**
 * Start a 2-step Cohabitation Prep Quest (`type: 'cohabit'`):
 *  Step 1: Buy daily essentials together at outing_shopping_street
 *  Step 2: Settle into producer apartment & agree on keeping it secret at school
 */
export function startCohabitationQuest(state, idolId) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!id || !entry || !entry.isLover || entry.cohabiting) {
    return { ok: false, reason: 'not_eligible', state, quest: null };
  }
  const questId = `cohabit_${id}`;
  const existing = (state.quests || []).find((q) => q.id === questId);
  if (existing) return { ok: true, alreadyActive: true, state, quest: existing };

  const quest = {
    id: questId,
    type: 'cohabit',
    cohabitTargetId: id,
    archetype: 'multi_day_prep',
    mechanisms: ['生活式展示', '关系留白', '铺垫回扣'],
    title: `同居筹备 · 与${entry.short}的新生活`,
    surfaceGoal: `和${entry.name}一起添置生活用品并整理制作人公寓`,
    hiddenTruth: `${entry.name}嘴上在认真挑杯子和毛巾，心里其实既害羞又满怀期待地幻想着每天早上一起醒来的画面`,
    keyActors: [id],
    keyItems: [],
    steps: [
      {
        id: 'ch1',
        summary: `前往「商店街」和${entry.name}一起挑选成对的日用品（漱口杯、拖鞋、抱枕）`,
        trigger: { type: 'arrive', locationId: 'outing_shopping_street', fromMinutes: 8 * 60, untilMinutes: 21 * 60 },
        obstacle: '挑选情侣款日用品时既怕遇到学园熟人又忍不住想挑最相配的一对',
        l2Schedule: {
          idolId: id,
          locationId: 'outing_shopping_street',
          fromMinutes: 8 * 60,
          untilMinutes: 21 * 60,
          activity: '在商店街兴致勃勃地挑选同居日用品',
        },
        grantItem: { id: `item_cohabit_kit_${id}`, name: `与${entry.short}的成对日用品` },
        choicePivot: [
          '挑一对低调又可爱的同款马克杯',
          '笑着问她“卧室的窗帘要不要换成你喜欢的颜色？”',
        ],
      },
      {
        id: 'ch2',
        summary: `带着日用品回到「制作人的家」，正式布置房间并约定校园保密规则`,
        trigger: { type: 'item_deliver', locationId: APARTMENT_LOCATION_ID, itemId: `item_cohabit_kit_${id}`, fromMinutes: 8 * 60, untilMinutes: 23 * 60 + 45 },
        obstacle: '把行李摆进房间那一刻，两人才真正意识到“从今晚开始就住在一起了”',
        l2Schedule: {
          idolId: id,
          locationId: APARTMENT_LOCATION_ID,
          fromMinutes: 8 * 60,
          untilMinutes: 23 * 60 + 45,
          activity: '在制作人公寓里整理刚买回来的日用品',
        },
        choicePivot: [
          '把备用钥匙放进她手心：“以后这里就是我们的家了”',
          '认真约好在学园里保密，但回家后可以完全放松做自己',
        ],
      },
    ],
    rewards: {
      bond: { [id]: 10 },
      memoryHooks: [{ idolId: id, text: '一起去商店街添置日用品并正式搬进了制作人公寓' }],
      gameplay: { stat: 'Vi', amount: 10, note: `已解锁与${entry.name}同居：每晚默认一起回公寓，早晨共同醒来！` },
    },
  };
  const next = activateQuest(state, quest);
  return { ok: true, alreadyActive: false, state: next, quest };
}

export function buildConfessionScenePrompt({ entry, outcome, background, placeLabel, clockText }) {
  const accepted = outcome === 'accepted';
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `【自由沙盒 · 告白演出】时间：${clockText}｜地点：${placeLabel}｜background 固定为 ${background}`,
    `出场人物：${entry.name}、制作人（独处）。当前好感：${entry.affection}。`,
    accepted
      ? `制作人向${entry.name}真挚表白，她心动已久，在害羞与惊喜中正式答应成为恋人！请在关键心动一句使用 camera-motion="push_in_slow" 缓推镜头。`
      : `制作人向${entry.name}表白，但目前感情火候还差一点点；请按${entry.name}的一设性格温柔/慌张地暂缓答复，表达“很开心但还想再多相处一下”，不要冷漠伤害制作人。`,
    OUTING_GUIDE,
    beatStageHint(),
    `【强格式约束】严禁输出小说段落！必须全部由 4 到 6 个 <beat ...>...</beat> 组成，speaker 写「${entry.name}」或「producer」，每个偶像 Beat 含 <display lang="zh">与<tts lang="ja">。`,
    `格式样例：<beat speaker="${entry.name}" cue="talk" face="shy" look="camera" position="center" background="${background}" shot="close" camera-motion="push_in_slow"><display lang="zh">……制作人，这句话我其实也等了好久。</display><tts lang="ja">……プロデューサー、その言葉、ずっと待っていたんです。</tts></beat>`,
    suggestedActionPrompt(),
  ].join('\n');
}

// ---------- Stage A & Stage B Prompts ----------

export function buildQuestArchitectPrompt(state) {
  const metNames = Object.values(state.roster || {}).filter((r) => r.met).map((r) => r.name);
  const castHint = metNames.length ? metNames.join('、') : '藤田琴音、花海咲季、月村手毬、葛城莉莉娅、紫云清夏、十王星南';
  const locList = SANDBOX_LOCATIONS.slice(0, 22).map((l) => `${l.id}(${l.label})`).join('、');
  return [
    '【初星自由沙盒 · Stage A 任务蓝图架构师】',
    '请设计 1 条精彩的跨地点/跨系统多阶段校园支线任务，只输出一个合法 JSON 对象，不要写对话台词和解释。',
    `优先围绕这些偶像设计：${castHint}。`,
    `可用地点 ID：${locList}。`,
    '硬性质量闸门（缺一不可）：',
    `1. archetype 必须是：${QUEST_ARCHETYPES.map((a) => a.id).join(' / ')} 之一；`,
    `2. mechanisms 从 [${OUTING_MECHANISMS.join('、')}] 中选 1~2 个；`,
    '3. surfaceGoal（表面小事）与 hiddenTruth（角色隐藏反差/秘密）必须明显不同，且换个人就不成立；',
    '4. steps 必须 2~3 步，至少跨 2 个地点或使用 sns_read / item_deliver / talk_to 原语；',
    '5. 至少 1 步有明确 obstacle（具体阻碍），且至少 1 步有 2~3 个无绝对对错的 choicePivot（制作人风格抉择）；',
    '6. rewards 同时包含 bond（好感）与 gameplay（{"stat":"Vo|Da|Vi","amount":12,"note":"..."} 反哺初 Live 数值）。',
    '输出 JSON 模板：{"title":"...","archetype":"object_trail","mechanisms":["多层反差"],"surfaceGoal":"...","hiddenTruth":"...","keyActors":["kllj"],"steps":[{"id":"s1","summary":"...","trigger":{"type":"arrive","locationId":"inner_garden","from":"08:00","until":"18:00"},"obstacle":"..."},{"id":"s2","summary":"...","trigger":{"type":"arrive","locationId":"dorm_terrace","from":"17:00","until":"20:00"},"obstacle":"...","l2Schedule":{"idol":"kllj","location":"dorm_terrace","from":"17:00","until":"20:00","activity":"..."},"choicePivot":["选项A","选项B"]}],"rewards":{"bond":{"kllj":10},"gameplay":{"stat":"Vi","amount":15,"note":"..."}}}',
  ].join('\n');
}

export function buildQuestScenePrompt({ quest, step, background, placeLabel, clockText, chosenOption = '' }) {
  const actorNames = (quest.keyActors || []).map((id) => idolInfoById(id)?.name || id);
  const leadName = actorNames[0] || '藤田琴音';
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `【自由沙盒任务演出 · ${quest.title}】`,
    `时间：${clockText}｜地点：${placeLabel}｜background 固定为 ${background}`,
    `出场关键人物：${actorNames.join('、')}、制作人。`,
    `表面目标：${quest.surfaceGoal}`,
    `隐藏真相/反差（不要直白喊出来，用细节和对话体现）：${quest.hiddenTruth}`,
    `本步骤目标：${step.summary}`,
    step.obstacle ? `本步骤阻碍：${step.obstacle}` : '',
    chosenOption ? `制作人刚刚做出的选择：「${chosenOption}」。请紧扣这个选择演出角色的真实反应与落点。` : '',
    `叙事机制：${(quest.mechanisms || []).join('、')}`,
    OUTING_GUIDE,
    beatStageHint(),
    '【强格式约束】严禁输出普通小说段落！必须全部由 4 到 6 个 <beat ...>...</beat> 标签组成。偶像说话时 speaker 必须写偶像全名，且同时写 <display lang="zh">中文台词</display><tts lang="ja">日语台词</tts>；制作人说话用 speaker="producer" 且不写 tts。',
    `格式样例：<beat speaker="${leadName}" cue="talk" face="neutral" look="camera" position="center" background="${background}" shot="medium"><display lang="zh">……原来制作人是这样想的啊。</display><tts lang="ja">……なるほど、プロデューサーはそう考えていたんですね。</tts></beat>`,
    suggestedActionPrompt(),
  ].filter(Boolean).join('\n');
}
