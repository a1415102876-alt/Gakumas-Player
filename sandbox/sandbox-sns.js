/**
 * 初星圈（SNS）动态：担当的夜间自由活动动态、委托后的路人/粉丝评价、点赞与次日上下文回流。
 *
 * - 低羁绊（Lv.1~2）：担当发带「报喜不报忧滤镜」的初星圈动态，把隐藏课题的破绽藏在时间与细节里。
 * - 高羁绊（Lv.3+）：担当开始把日常和真心话抢先通过 LINE 发给制作人，或在解开心结后发元气成长动态。
 * - 委托收尾：把 <sns_buzz> 观众短评放进初星圈，让商演有第三方正向反馈。
 * - 玩家看过或点赞的动态会通过 snsPromptLine 注入次日对话和早安问候。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
import { bondLevel } from './sandbox-bond.js?v=20261129-bond-v2';
import { calendarPromptLine, milestoneOnDay, normalizeCalendar } from './sandbox-calendar.js?v=20261202-calendar-time-v1';
import { issuePackFor } from './sandbox-idol-issues.js?v=20261128-issues-v1';
import { issueStage, normalizeIssues } from './sandbox-issues.js?v=20261202-calendar-time-v1';
import { stableHash } from './sandbox-incidents.js?v=20261202-calendar-time-v1';
import { normalizeGrowth } from './sandbox-growth.js?v=20261202-invite-buff-v1';

const POST_LIMIT = 30;
const NIGHT_LOG_LIMIT = 20;
const BUZZ_RE = /<sns_buzz>([\s\S]*?)<\/sns_buzz>/gi;
const NIGHT_TAG_RE = /<night_activity>([\s\S]*?)<\/night_activity>/gi;
const NIGHT_VISIBILITIES = new Set(['sns', 'line', 'secret', 'quiet']);
const STAT_EFFECT_KEYS = Object.freeze(['stamina', 'stress', 'Vo', 'Da', 'Vi']);
const EFFECT_LABELS = Object.freeze({ stamina: '体力', stress: '压力', Vo: 'Vo', Da: 'Da', Vi: 'Vi' });

function text(value, max = 200) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function int(value, fallback = 0) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

function shortName(idolId) {
  const name = text(idolId, 20);
  if (name === '藤田琴音') return '琴音';
  if (name === '秦谷美铃') return '美铃';
  if (name === '花海咲季') return '咲季';
  if (name === '月村手毬') return '手毬';
  if (name === '葛城莉莉娅') return '莉莉娅';
  if (name === '花海佑芽') return '佑芽';
  if (name === '筱泽广') return '广';
  if (name === '仓本千奈') return '千奈';
  if (name === '十王星南') return '星南';
  if (name === '紫云清夏') return '清夏';
  if (name === '有村麻央') return '麻央';
  if (name === '姬崎莉波') return '莉波';
  if (name === '雨夜燕') return '燕';
  return name || '担当';
}

function fill(template, { idol = '', full = '' } = {}) {
  return String(template || '').replaceAll('{idol}', idol).replaceAll('{full}', full || idol);
}

// ---------- 存档形状 ----------

function normalizeReply(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const author = text(raw.author, 24);
  const body = text(raw.text, 100);
  return author && body ? { author, text: body } : null;
}

function normalizePost(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = text(raw.id, 60);
  const body = text(raw.text, 220);
  if (!id || !body) return null;
  return {
    id,
    day: Math.max(1, int(raw.day, 1)),
    time: text(raw.time, 24) || '今晚',
    author: text(raw.author, 24) || '初星圈用户',
    kind: raw.kind === 'commission_buzz' ? 'commission_buzz' : 'idol_night',
    channel: raw.channel === 'line' ? 'line' : 'sns',
    text: body,
    replies: Array.isArray(raw.replies) ? raw.replies.map(normalizeReply).filter(Boolean).slice(0, 3) : [],
    clueNote: text(raw.clueNote, 120),
    issueId: text(raw.issueId, 32),
    note: text(raw.note, 32),
    liked: Boolean(raw.liked),
    seen: Boolean(raw.seen),
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, int(value, 0)));
}

function normalizeNightEffect(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  let Vo = clamp(source.Vo, 0, 8);
  let Da = clamp(source.Da, 0, 8);
  let Vi = clamp(source.Vi, 0, 8);
  const attrSum = Vo + Da + Vi;
  if (attrSum > 10) {
    const scale = 10 / attrSum;
    Vo = Math.floor(Vo * scale);
    Da = Math.floor(Da * scale);
    Vi = Math.floor(Vi * scale);
  }
  return {
    stamina: clamp(source.stamina, -12, 12),
    stress: clamp(source.stress, -8, 8),
    Vo,
    Da,
    Vi,
  };
}

function normalizeNightEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const activity = text(raw.activity, 180);
  if (!activity) return null;
  return {
    day: Math.max(1, int(raw.day, 1)),
    activity,
    visibility: NIGHT_VISIBILITIES.has(raw.visibility) ? raw.visibility : 'quiet',
    source: raw.source === 'fallback' ? 'fallback' : 'ai',
    nextDayHint: text(raw.nextDayHint, 80),
    nextDayEffect: normalizeNightEffect(raw.nextDayEffect),
    effectApplied: Boolean(raw.effectApplied),
    postId: text(raw.postId, 60),
  };
}

export function normalizeSns(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const posts = (Array.isArray(source.posts) ? source.posts : [])
    .map(normalizePost)
    .filter(Boolean)
    .slice(-POST_LIMIT);
  const likedDays = {};
  if (source.likedDays && typeof source.likedDays === 'object') {
    for (const [day, flag] of Object.entries(source.likedDays)) {
      if (flag) likedDays[String(Math.max(1, int(day, 1)))] = true;
    }
  }
  const nightLog = (Array.isArray(source.nightLog) ? source.nightLog : [])
    .map(normalizeNightEntry)
    .filter(Boolean)
    .slice(-NIGHT_LOG_LIMIT);
  return { posts, likedDays, nightLog };
}

export function hasNightActivityForDay(state, day = state?.day) {
  const targetDay = Math.max(1, int(day, 1));
  const sns = normalizeSns(state?.sns);
  return sns.nightLog.some((entry) => entry.day === targetDay)
    || sns.posts.some((post) => post.day === targetDay && post.kind === 'idol_night');
}

export function formatNightEffect(effect) {
  const norm = normalizeNightEffect(effect);
  const parts = [];
  for (const key of STAT_EFFECT_KEYS) {
    if (norm[key]) parts.push(`${EFFECT_LABELS[key]} ${norm[key] > 0 ? '+' : ''}${norm[key]}`);
  }
  return parts.join(' · ');
}

// ---------- 担当夜间动态库 ----------

const KOTONE_DAY1_POST = Object.freeze({
  id: 'kotone_day1_bento',
  time: '深夜 01:15',
  channel: 'sns',
  issueId: 'overwork',
  text: '今天的晚饭是超市临期半价便当！超划算的大胜利✨ 明天也要元气满满地加油哦～',
  replies: Object.freeze([
    Object.freeze({ author: '花海咲季', text: '……现在都凌晨一点多了才吃晚饭？你傍晚不是说要早点睡吗。' }),
  ]),
  clueNote: '制作人备忘：傍晚道别时她明明说要早点回宿舍睡觉，为什么凌晨一点多才刚吃晚饭？',
});

const KOTONE_ISSUE_POSTS = Object.freeze([
  {
    id: 'kotone_overwork_shift',
    issueId: 'overwork',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '深夜 00:40',
    channel: 'sns',
    text: '夜风好凉快呀～回家路上买了一罐提神饮料，明天训练也绝对没问题！',
    replies: [{ author: '紫云清夏', text: '琴音酱又刚下夜班吗？注意别把身体累垮啦💦' }],
    clueNote: '制作人备忘：她发动态的时间已经过了午夜，而且还特意买了提神饮料。',
  },
  {
    id: 'kotone_money_calc',
    issueId: 'money',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '23:20',
    channel: 'sns',
    text: '记账本写得满满当当！商店街特价豆芽 29 日元，本月预算大胜利！可爱偶像也要精打细算♪',
    replies: [{ author: '月村手毬', text: '……你光吃豆芽真的有力气练舞吗。' }],
    clueNote: '制作人备忘：她对生活费的精打细算已经到了有点勉强的程度。',
  },
  {
    id: 'kotone_confidence_mirror',
    issueId: 'confidence',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '22:50',
    channel: 'sns',
    text: '今天也在练习室看到了好多闪闪发光的同学！世界第一可爱的我明天也要更努力才行呢✨',
    replies: [{ author: '葛城莉莉娅', text: '琴音酱刚才一个人留到很晚呢，辛苦啦！' }],
    clueNote: '制作人备忘：文字很元气，但字里行间像是在拼命给自己打气。',
  },
  {
    id: 'kotone_meaning_tired',
    issueId: 'meaning',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:30',
    channel: 'sns',
    text: '今天胳膊好酸～路过商场大屏看到前辈的广告，果然好耀眼啊。我也总有一天能站在那里吧！',
    replies: [{ author: '仓本千奈', text: '琴音同学一定可以的！我们一起加油！' }],
    clueNote: '制作人备忘：她羡慕大屏上的前辈，似乎有点怀疑眼前的琐事离舞台太远。',
  },
  {
    id: 'kotone_singing_river',
    issueId: 'singing',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:45',
    channel: 'sns',
    text: '晚风吹着好舒服～在河边散步顺便润了润嗓子，夜里没人听真安静呢。',
    replies: [{ author: '筱泽广', text: '刚才好像听见河边有歌声，是你吗。' }],
    clueNote: '制作人备忘：她挑了夜里没人的时候偷偷去河边练唱。',
  },
  {
    id: 'kotone_stage_shoes',
    issueId: 'stage',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '23:55',
    channel: 'sns',
    text: '把明天要穿的鞋又擦了一遍！流程也背得滚瓜烂熟啦～绝对没问题！……大概！',
    replies: [{ author: '花海佑芽', text: '琴音学姐加油！明天我会在台下大声应援的！' }],
    clueNote: '制作人备忘：快到午夜还没睡，她嘴上说着没问题，其实紧张得不行。',
  },
  {
    id: 'kotone_resolved_sunny',
    issueId: 'overwork',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:30',
    channel: 'sns',
    text: '今天早早洗完澡啦！好好吃饭好好睡觉也是顶级偶像的修行，明天状态绝对满分♪',
    replies: [{ author: '姬崎莉波', text: '气色看起来好多了呢，早点休息哦。' }],
    clueNote: '',
  },
  {
    id: 'kotone_resolved_singing',
    issueId: 'singing',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:50',
    channel: 'sns',
    text: '回宿舍的路上忍不住哼了一路歌♪ 以前总觉得不好意思，现在只觉得唱歌好开心！',
    replies: [{ author: '紫云清夏', text: '哦哦！下次一起去卡拉OK唱个痛快呀！' }],
    clueNote: '',
  },
]);

const MISUZU_DAY1_POST = Object.freeze({
  id: 'misuzu_day1_tearoom',
  time: '21:20',
  channel: 'sns',
  issueId: 'slacking',
  text: '今天的午后阳光太适合小睡一会儿了☕ 虽然新来的制作人看起来比想象中还要认真呢……明天也要适可而止地加油吧。',
  replies: Object.freeze([
    Object.freeze({ author: '月村手毬', text: '……你第一天就想着偷懒吗。' }),
    Object.freeze({ author: '仓本千奈', text: '茶室的红茶真的很好喝呢！下次也请带我一起！' }),
  ]),
  clueNote: '制作人备忘：她嘴上说着“适可而止”，但似乎一直在暗中观察我的步调。',
});

const MISUZU_ISSUE_POSTS = Object.freeze([
  {
    id: 'misuzu_slacking_nap',
    issueId: 'slacking',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '21:45',
    channel: 'sns',
    text: '天晴的日子最适合在暖洋洋的地方打个盹。努力这种事，留给下雨天再说也不迟吧？',
    replies: [{ author: '花海咲季', text: '这算什么歪理啊！给我好好去训练！' }],
    clueNote: '制作人备忘：她把“天晴就不想动、下雨才乖乖待在室内”当成了理所当然的哲学。',
  },
  {
    id: 'misuzu_syngup_tea',
    issueId: 'syngup_ghost',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:15',
    channel: 'sns',
    text: '路过旧练习室时听见里面还有人在练唱，声音倒是和以前一样让人放心不下呢。',
    replies: [{ author: '十王星南', text: '过去的影子看太久，可是会错过自己眼前的舞台的。' }],
    clueNote: '制作人备忘：她虽然已经单飞，注意力却依然停留在旧队友和过去组合的阴影里。',
  },
  {
    id: 'misuzu_solo_shell',
    issueId: 'solo_shell',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:30',
    channel: 'sns',
    text: '一个人站在那么大的空舞台上，偶尔也会觉得……如果不用照顾谁的节奏，其实也挺自在的。',
    replies: [{ author: '有村麻央', text: '哦？看来秦谷同学终于准备认真亮出獠牙了。' }],
    clueNote: '制作人备忘：她开始不再满足于退在配角位置，隐约露出了属于单人偶像的野心。',
  },
  {
    id: 'misuzu_overcare_dinner',
    issueId: 'overcare_distance',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:50',
    channel: 'sns',
    text: '刚才顺手多炖了一锅汤。有些人一忙起来就忘了按时吃饭，真让人想把钥匙讨过来每天看着呢。',
    replies: [{ author: '姬崎莉波', text: '美铃酱照顾起人来真是无微不至呢……不过别把对方惯坏了哦？' }],
    clueNote: '制作人备忘：她那种无微不至的温柔里，似乎带着一点不肯放手的占有欲。',
  },
  {
    id: 'misuzu_resolved_effort',
    issueId: 'slacking',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:40',
    channel: 'sns',
    text: '今天难得没偷懒，把整套排练都走完了。……虽然累了点，但被人夸“很努力”的感觉，意外地不坏呢。',
    replies: [{ author: '月村手毬', text: '……哼，你本来就有这个本事。' }],
    clueNote: '',
  },
  {
    id: 'misuzu_resolved_solo',
    issueId: 'solo_shell',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '22:05',
    channel: 'sns',
    text: '下次演出，我可不打算再客气了。台下的各位，请做好只看着我一个人的准备哦♪',
    replies: [{ author: '十王星南', text: '很棒的宣言。我很期待你的 First Live。' }],
    clueNote: '',
  },
]);

const MISUZU_HIGH_BOND_LINES = Object.freeze([
  '制作人，刚泡好一壶洋甘菊茶。今天没发初星圈，只想先问问你……回到家了吗？有没有好好吃晚饭？',
  '其实今天练习的时候，我偷偷多留了十分钟哦。这件事不要告诉别人，只算给制作人的特别奖励。晚安。',
  '窗外风很舒服呢。要是制作人明天也忙得顾不上休息，我可真的要去敲你公寓的门了哦？呵呵，晚安。',
  '刚洗完澡，正想着今天的排练。以前觉得一个人努力很麻烦，但如果是为了让你看着我……好像也没那么讨厌了。',
]);

const SAKI_DAY1_POST = Object.freeze({
  id: 'saki_day1_plan',
  time: '21:15',
  channel: 'sns',
  issueId: 'precocious_wall',
  text: '哼哼哼，不愧是入学考试第一的我！第一阶段的训练表、饮食管理、恢复周期全部排好了💪 顶级偶像的宝座，我花海咲季收下了！',
  replies: Object.freeze([
    Object.freeze({ author: '花海佑芽', text: '姐姐好帅！！佑芽也会立刻追上去的！！' }),
    Object.freeze({ author: '月村手毬', text: '……你那张训练表的睡眠时间写到几点，别又把别人卷进去。' }),
  ]),
  clueNote: '制作人备忘：她把训练表排得滴水不漏，但字里行间透着一股“绝不能被任何人追上”的紧绷感。',
});

const SAKI_ISSUE_POSTS = Object.freeze([
  {
    id: 'saki_wall_notes',
    issueId: 'precocious_wall',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '22:10',
    channel: 'sns',
    text: '今天的体能指标全部达标。……不过光靠这种程度的进步还远远不够，明天把心肺和声乐强度再提一档！',
    replies: [{ author: '紫云清夏', text: '咲季酱也太拼了吧！别忘了下午要好好休息呀～' }],
    clueNote: '制作人备忘：明明指标全达标了，她却在担心进步不够快，似乎已经在隐约害怕撞上瓶颈。',
  },
  {
    id: 'saki_sister_bento',
    issueId: 'sister_lie',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '21:50',
    channel: 'sns',
    text: '给佑芽做了高蛋白恢复便当，顺便帮她按了小腿。哼，作为最强妹妹的对手，我当然要让她以最佳状态来挑战姐姐！',
    replies: [{ author: '藤田琴音', text: '咲季酱超疼妹妹的呀！不过那个绿色饮料……佑芽真的喝得下去吗💦' }],
    clueNote: '制作人备忘：她对佑芽照顾得无微不至，却又把妹妹视作绝不能输的最大宿敌。',
  },
  {
    id: 'saki_stage_video',
    issueId: 'stage_edge',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:35',
    channel: 'sns',
    text: '复盘了三遍今天的练习录像。节拍零失误、动作角度也全对……可为什么看起来还不够让人移不开眼？',
    replies: [{ author: '有村麻央', text: '花海，舞台可不是体操评分赛哦。偶尔把你那股想赢的狠劲直接甩出来试试？' }],
    clueNote: '制作人备忘：她开始意识到单靠零失误的教科书式完美，还不足以统治舞台。',
  },
  {
    id: 'saki_command_night',
    issueId: 'command_plea',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '23:05',
    channel: 'sns',
    text: '哼！明天不管安排什么地狱特训我都奉陪！某些人既然接了我的担当，就给我拿出能赢过全世界的方案来！',
    replies: [{ author: '姬崎莉波', text: '呵呵，咲季酱其实非常信赖制作人呢。早点睡哦。' }],
    clueNote: '制作人备忘：嘴上像在下达命令，其实是因为临近大战心里发紧，迫切需要确认我站在她这边。',
  },
  {
    id: 'saki_resolved_wall',
    issueId: 'precocious_wall',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:40',
    channel: 'sns',
    text: '撞上高墙又怎样？这一次我才不会换赛道逃跑！虚假的天才把梦想变成现实的样子，全都给我看好了✨',
    replies: [{ author: '花海佑芽', text: '姐姐最棒了！佑芽在舞台上等你！' }],
    clueNote: '',
  },
  {
    id: 'saki_resolved_edge',
    issueId: 'stage_edge',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '22:00',
    channel: 'sns',
    text: '今天的排练终于抓到感觉了！不靠客气也不靠标准答案，直接用气势把整座会场拿下！这就是花海咲季的舞台！',
    replies: [{ author: '十王星南', text: '眼神确实变了。我很期待你在 First Live 上的表现。' }],
    clueNote: '',
  },
]);

const SAKI_HIGH_BOND_LINES = Object.freeze([
  '制作人！刚才复盘完今天的训练，突然发现你的安排还真有两下子……哼，只准在心里偷笑，明天继续！晚安！',
  '喂，制作人，睡了吗？其实明天稍微有点紧张……不准安慰我说输了也没关系！只要回答我“一定会赢”就行了！',
  '刚给佑芽按完摩准备睡觉了。今天没发初星圈，先跟你说一声——明天早上我做了特制营养饮，不准逃跑哦！',
  '制作人，谢谢你今天没有退让。……什么啊，偶尔夸你一句很奇怪吗！快点睡吧，明天还要继续冲！',
]);

const TEMARI_DAY1_POST = Object.freeze({
  id: 'temari_day1_cool',
  time: '22:05',
  channel: 'sns',
  issueId: 'cool_shell',
  text: '新的阶段开始了。多余的废话不需要，用结果说话就行。',
  replies: Object.freeze([
    Object.freeze({ author: '秦谷美铃', text: '小毬今晚有好好吃晚饭吗？别又只喝水硬撑哦。' }),
    Object.freeze({ author: '花海咲季', text: '口气倒是不小嘛！明天的声乐课可别输给我！' }),
  ]),
  clueNote: '制作人备忘：发帖语气极力维持冷酷孤高的人设，但美铃的回复似乎暗示她饮食作息并不规律。',
});

const TEMARI_ISSUE_POSTS = Object.freeze([
  {
    id: 'temari_cool_ramen',
    issueId: 'cool_shell',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '23:10',
    channel: 'sns',
    text: '今晚严格控制了碳水。作为偶像，保持自律是理所当然的。……绝对没有路过商店街拉面店停下脚步。',
    replies: [{ author: '藤田琴音', text: '咦，手毬酱刚才不是在拉面店门口站了五分钟吗……啊对不起什么都没看见！' }],
    clueNote: '制作人备忘：越强调自律，越像是正在拼命忍耐、生怕被发现破绽。',
  },
  {
    id: 'temari_burnout_room',
    issueId: 'burnout_drive',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '23:45',
    channel: 'sns',
    text: '回宿舍前又去空教室练了一小时。这点疲惫算不了什么，停下来就等于退步。',
    replies: [{ author: '秦谷美铃', text: '小毬，太晚了。再这样消耗下去，明天嗓子会受不了的。' }],
    clueNote: '制作人备忘：快午夜了还在自己偷偷加练，她把休息当成了退化。',
  },
  {
    id: 'temari_syngup_night',
    issueId: 'syngup_guilt',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:40',
    channel: 'sns',
    text: '一个人练歌其实挺安静的。不用迁就谁，也不会再给谁添麻烦。',
    replies: [{ author: '十王星南', text: '歌声很锐利。不过一直背着过去的石头唱歌，可是会飞不高的。' }],
    clueNote: '制作人备忘：她嘴上说一个人挺好，字里行间却仍困在 SyngUp! 解散的愧疚里。',
  },
  {
    id: 'temari_tsundere_phone',
    issueId: 'tsundere_wall',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:25',
    channel: 'sns',
    text: '有些人真是性格恶劣，动不动就管东管西。……不过今天的训练计划，勉强算及格吧。',
    replies: [{ author: '紫云清夏', text: '哇哦，手毬酱竟然夸制作人了！截图保存！' }],
    clueNote: '制作人备忘：嘴上嫌弃我管太宽，其实已经开始认真在意我的安排了。',
  },
  {
    id: 'temari_resolved_pace',
    issueId: 'burnout_drive',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:35',
    channel: 'sns',
    text: '今晚按要求早点休息了。不是偷懒，是为了明天把状态拉到最高上限。晚安。',
    replies: [{ author: '秦谷美铃', text: '真乖呢，小毬。晚安哦。' }],
    clueNote: '',
  },
  {
    id: 'temari_resolved_wings',
    issueId: 'syngup_guilt',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '22:00',
    channel: 'sns',
    text: '哪怕这双翅膀是自己一点点做出来的，我也一定会飞到最高处。看着吧。',
    replies: [{ author: '花海咲季', text: '哼，那就别在半路掉队了！' }],
    clueNote: '',
  },
]);

const TEMARI_HIGH_BOND_LINES = Object.freeze([
  '喂，制作人。……没什么事，就是确认一下你睡了没有。明天的训练表我看了，勉强算合理。晚安。',
  '今天的事……算了，没发初星圈，只告诉你一声：刚才练完感觉状态还不错。不准得意忘形！',
  '制作人，你今天没生气吧？……我才不是担心你，只是搭档状态不好会影响明天的排练而已！快睡吧。',
  '哼，今天被你管着早睡了，明天要是状态没变好我可不会饶了你。……谢谢。晚安。',
]);

const LILJA_DAY1_POST = Object.freeze({
  id: 'lilja_day1_notebook',
  time: '21:30',
  channel: 'sns',
  issueId: 'foreign_doubt',
  text: '今天正式和前辈开始了第一阶段练习！虽然还有很多听不懂的地方，紧张得十分恐慌……但我会把每个要点都认真记在笔记本里，明天继续努力的！✨',
  replies: Object.freeze([
    Object.freeze({ author: '紫云清夏', text: '莉莉娅超认真的！回宿舍别忘了先休息一下，我帮你泡热可可哦♪' }),
    Object.freeze({ author: '仓本千奈', text: '葛城同学一起加油呀！' }),
  ]),
  clueNote: '制作人备忘：她把今天说过的所有要点都工整抄在了本子上，既认真又透着浓浓的紧张感。',
});

const LILJA_ISSUE_POSTS = Object.freeze([
  {
    id: 'lilja_doubt_jp',
    issueId: 'foreign_doubt',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '22:05',
    channel: 'sns',
    text: '在宿舍查了一晚上日语敬语的用法……今天叫“前辈”的时候没有失礼吧？我既不灵巧也没什么经验，只能比大家多花几倍时间练习了。',
    replies: [{ author: '姬崎莉波', text: '莉莉娅酱的日语非常温柔可爱哦，不用那么紧张的。' }],
    clueNote: '制作人备忘：她对自己零基础和日语表达都非常不自信，总担心给别人添麻烦。',
  },
  {
    id: 'lilja_fright_mirror',
    issueId: 'stage_fright',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:20',
    channel: 'sns',
    text: '对着宿舍的镜子练习抬头微笑十秒钟……一想到以后要在大家面前站上舞台，心跳还是快得不行💦 十分恐慌……',
    replies: [{ author: '紫云清夏', text: '没事的莉莉娅！需要观众的话我随时坐在床边给你应援！' }],
    clueNote: '制作人备忘：她怯场非常严重，连想象观众视线都会紧张到心跳加速。',
  },
  {
    id: 'lilja_overtrain_late',
    issueId: 'overtrain_prove',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '23:30',
    channel: 'sns',
    text: '大家都睡着以后又悄悄在走廊练了一会儿步点。前辈那么相信我，我绝对不能让任何人说前辈的眼光错了……！',
    replies: [{ author: '花海咲季', text: '喂！都十一点半了还在加练，扭伤脚怎么办？立刻回去睡觉！' }],
    clueNote: '制作人备忘：深夜还在偷偷加练，她为了证明我的选择没错正在过度消耗自己。',
  },
  {
    id: 'lilja_sumika_star',
    issueId: 'sumika_promise',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:15',
    channel: 'sns',
    text: '和清夏酱聊起了在瑞典许下的约定。虽然现在还是很害怕上台，但我真的很想让清夏酱看到展翅高飞的自己。',
    replies: [{ author: '紫云清夏', text: '我一直都在看着哦，莉莉娅！一定会去最前排看你的！' }],
    clueNote: '制作人备忘：与清夏的约定是她迈向 First Live 最重要的动力来源。',
  },
  {
    id: 'lilja_resolved_smile',
    issueId: 'stage_fright',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:45',
    channel: 'sns',
    text: '今天练习时鼓起勇气一直看着前面唱完了整首歌！虽然还是有点脸红，但好像真的把心情传出去了呢✨',
    replies: [{ author: '紫云清夏', text: '太棒了！！刚才的莉莉娅超级耀眼哦！' }],
    clueNote: '',
  },
  {
    id: 'lilja_resolved_fika',
    issueId: 'overtrain_prove',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:50',
    channel: 'sns',
    text: '听前辈的话早早结束了练习，烤了一盘瑞典肉桂卷和清夏酱一起做 Fika 茶歇☕ 好好休息也是为了明天跳得更好呢！',
    replies: [{ author: '藤田琴音', text: '哇啊肉桂卷听起来超好吃的！！下次也请分我一个～' }],
    clueNote: '',
  },
]);

const LILJA_HIGH_BOND_LINES = Object.freeze([
  '前辈，今天非常感谢您的指导！回宿舍看了练习录像，发现自己真的比昨天好了一点点……还没发初星圈，想先告诉前辈！晚安！',
  '那个……前辈，今天烤了瑞典风味的小饼干，明天带去教室给您尝尝可以吗？如果不会打扰的话……晚安！',
  '前辈，其实刚才还有一点紧张，但一想到您说过相信我，心里就暖洋洋的。明天也请多多关照，前辈！晚安✨',
  '前辈，我今天有乖乖按时休息，没有偷偷加练哦！……嘿嘿，明天也要一步一步向前迈进，晚安！',
]);

const UME_DAY1_POST = Object.freeze({
  id: 'ume_day1_start',
  time: '21:10',
  channel: 'sns',
  issueId: 'loser_habit',
  text: '呜呀～！虽然入学典礼迟到了，但成功找到了超厉害的制作人先生！！嘿嘿，我的直觉超准的！从最后一名一口气冲上去，姐姐你等着瞧吧🔥',
  replies: Object.freeze([
    Object.freeze({ author: '花海咲季', text: '哼，口气倒是不小嘛。先别在明天早训迟到再说吧，佑芽！' }),
    Object.freeze({ author: '筱泽广', text: '佑芽，加油……明天补习班见。' }),
  ]),
  clueNote: '制作人备忘：她干劲十足地向姐姐宣战，但提到失误时习惯用笑声带过，似乎很习惯当“败北的一方”。',
});

const UME_ISSUE_POSTS = Object.freeze([
  {
    id: 'ume_loser_oops',
    issueId: 'loser_habit',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '21:40',
    channel: 'sns',
    text: '今天练习又被姐姐甩开啦～呜呀，果然是姐姐呢！……不对不对，制作人说了不准说“我输了”！才怪呢，明天我一定能追上！',
    replies: [{ author: '仓本千奈', text: '佑芽同学每次都元气满满的呢！我们补习组一起加油！' }],
    clueNote: '制作人备忘：她正在努力改掉顺口认输的习惯，不过一提到姐姐还是会下意识觉得自己赢不了。',
  },
  {
    id: 'ume_bloomer_run',
    issueId: 'late_bloomer',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:15',
    channel: 'sns',
    text: '晚饭吃了两大碗又去夜跑了五公里，体力完全没消耗完！可为什么唱歌和记舞步还是慢半拍呀……脑子也要像肌肉一样练起来才行！',
    replies: [{ author: '花海咲季', text: '夜跑完记得做拉伸！我帮你把明天的恢复菜单放在桌上了。' }],
    clueNote: '制作人备忘：她拥有怪物级的体能，却对开窍慢、基础粗糙隐隐有些着急。',
  },
  {
    id: 'ume_motive_sky',
    issueId: 'sister_motive',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:25',
    channel: 'sns',
    text: '今天站在台上的时候听见大家喊我的名字了！以前只想着追上姐姐……原来被这么多人应援，是这么让人心跳加速的事呀✨',
    replies: [{ author: '筱泽广', text: '刚才的佑芽，很耀眼。漫画明天带给你。' }],
    clueNote: '制作人备忘：她开始不再只是追逐姐姐的背影，而是慢慢体会到了作为偶像站在舞台上的快乐。',
  },
  {
    id: 'ume_rival_heartbeat',
    issueId: 'equal_rival_fear',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:45',
    channel: 'sns',
    text: '刚才和姐姐擦肩而过的时候，突然觉得自己真的快追上去了……明明应该超开心的，为什么手心有点发凉呢？',
    replies: [{ author: '花海咲季', text: '别发呆了！快点追上来，姐姐就在舞台上等你！' }],
    clueNote: '制作人备忘：真正站到和姐姐平等的起跑线上后，她第一次感到了害怕。',
  },
  {
    id: 'ume_resolved_vow',
    issueId: 'loser_habit',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:30',
    channel: 'sns',
    text: '我再也不当什么“败北专家”啦！不管是唱歌、跳舞还是舞台，花海佑芽全部都要赢下来！放马过来吧，姐姐！！🔥',
    replies: [{ author: '花海咲季', text: '哼哼，这才像我的妹妹嘛！' }],
    clueNote: '',
  },
  {
    id: 'ume_resolved_bloom',
    issueId: 'equal_rival_fear',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:55',
    channel: 'sns',
    text: '深呼吸五秒，呼——哈——！迷茫全部吹飞啦！明天就让大家看看常胜不败的花海佑芽✨',
    replies: [{ author: '十王星南', text: '很好的气势。期待你在舞台上的爆发。' }],
    clueNote: '',
  },
]);

const UME_HIGH_BOND_LINES = Object.freeze([
  '制作人先生！今天谢谢你陪我练了那么多！刚吃饱饭正准备拉伸，还没发初星圈先告诉你——明天我一定比今天更强！晚安！',
  '嘿嘿，制作人，今天没有说一次“我输了”哦！是不是该夸夸我呀？明天也一起冲向顶点吧！晚安～',
  '制作人先生！刚和小广聊完新出的那本健全恋爱漫画……咳咳，总之今晚早点睡，明天早上我们一起晨跑吧！晚安！',
  '制作人！其实一想到你一直在背后帮我制定计划、和我一样不服输，我就觉得自己什么都能做到！晚安✨',
]);

const HIRO_DAY1_POST = Object.freeze({
  id: 'hiro_day1_hp1',
  time: '21:25',
  channel: 'sns',
  issueId: 'hp1_trial',
  text: '今天和制作人开始了试用合同的第一天。通学已经用掉了全部体力，现在大概只剩 HP1 点。……明天也努力活到放学后吧。',
  replies: Object.freeze([
    Object.freeze({ author: '花海佑芽', text: '小广不要轻易倒在路上呀！！明天早上我来帮你背书包！' }),
    Object.freeze({ author: '仓本千奈', text: '筱泽同学辛苦了！补习组明天也要一起加油！' }),
  ]),
  clueNote: '制作人备忘：她平静地汇报自己只剩 HP1，字里行间却仍挂念着“试用合同”。',
});

const HIRO_ISSUE_POSTS = Object.freeze([
  {
    id: 'hiro_hp1_ssd',
    issueId: 'hp1_trial',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '21:50',
    channel: 'sns',
    text: '本周的课题是，变得比上周更健康。刚才喝完了咲季同学给的 SSD 营养餐……味道非常令人难以置信，所以我很满意。',
    replies: [{ author: '花海咲季', text: '能全部喝完很不错嘛！明天再给你带升级版！' }],
    clueNote: '制作人备忘：她对难以下咽的高营养餐毫无怨言，把普通人理所当然的事当成郑重课题。',
  },
  {
    id: 'hiro_interest_sigh',
    issueId: 'interest_void',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:10',
    channel: 'sns',
    text: '今天单脚站立成功撑了十秒。……虽然应该高兴，但有一瞬间觉得“太顺利了”。好在下一个动作依然完全做不到，稍微安心了。',
    replies: [{ author: '秦谷美铃', text: '呵呵，小广的想法总是这么独特呢。别累坏了自己哦。' }],
    clueNote: '制作人备忘：进步太顺反而让她感到不安，她似乎把“困难与事与愿违”当成确认自己活着的证据。',
  },
  {
    id: 'hiro_frustration_ache',
    issueId: 'first_frustration',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:30',
    channel: 'sns',
    text: '看佑芽和千奈练习时，觉得她们闪闪发光很好看。然后胸口有点发痛。……原来在喜欢的事情上落后，会这么不甘心。',
    replies: [{ author: '花海佑芽', text: '小广！我们一起冲上去吧！！' }],
    clueNote: '制作人备忘：她第一次体会到了“不甘心”，这说明她已经发自内心地喜欢上偶像了。',
  },
  {
    id: 'hiro_cute_mirror',
    issueId: 'cute_from_zero',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:40',
    channel: 'sns',
    text: '对着镜子练习微笑的时候，突然觉得“想变得可爱”这件事，比写论文难多了。……所以很有价值。',
    replies: [{ author: '姬崎莉波', text: '广酱认真的样子本身就非常可爱哦。' }],
    clueNote: '制作人备忘：她不想靠过去的履历，只想白手起家作为普通女孩子被看见“可爱”。',
  },
  {
    id: 'hiro_resolved_health',
    issueId: 'hp1_trial',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:35',
    channel: 'sns',
    text: '今天走了很长一段路也没有倒下。HP 大概涨到 2 点了。制作人也没有解除合同……很开心。',
    replies: [{ author: '仓本千奈', text: '太好了筱泽同学！下次我们一起去游乐园散步吧！' }],
    clueNote: '',
  },
  {
    id: 'hiro_resolved_stage',
    issueId: 'first_frustration',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '22:00',
    channel: 'sns',
    text: '越是困境中，越能展现超越实力的表现。……First Live，我会和好伙伴一起好好享受的。',
    replies: [{ author: '花海佑芽', text: '小广超帅的！我会去台下为你欢呼的！' }],
    clueNote: '',
  },
]);

const HIRO_HIGH_BOND_LINES = Object.freeze([
  '制作人，我今天平安活着回到宿舍了。还没发初星圈，先向你汇报一下。明天也一起面对麻烦事吧。晚安。',
  '刚做完想象训练。……制作人，今天被你夸可爱的时候，我其实开心了很久。晚安。',
  '刚才喝完 SSD 准备睡觉了。今天也没有被抛弃，很安心。明天如果我倒下了，也拜托制作人回收我。晚安。',
  '制作人，今天也辛苦了。虽然身体依然很痛，但和制作人在一起的日子，真的很有趣。晚安。',
]);

const CHINA_DAY1_POST = Object.freeze({
  id: 'china_day1_ojou',
  time: '21:15',
  channel: 'sns',
  issueId: 'last_place_shame',
  text: '贵安各位！哈哇哇哇～今天和专属的老师正式开始偶像修行啦✨ 虽然入学考是倒数第一名，但人家一定会像漫画主角一样努力坚持到底的！',
  replies: Object.freeze([
    Object.freeze({ author: '花海佑芽', text: '千奈酱一起加油！！我们补习组明天也要全力冲刺！' }),
    Object.freeze({ author: '筱泽广', text: '千奈很认真……我也不能输给地心引力了。' }),
  ]),
  clueNote: '制作人备忘：她毫无架子地公开承认自己是倒数第一，字里行间满是对“老师”的热情憧憬。',
});

const CHINA_ISSUE_POSTS = Object.freeze([
  {
    id: 'china_run_ache',
    issueId: 'last_place_shame',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '21:55',
    channel: 'sns',
    text: '呜幕……今天的体能课全都是跑步，回宿舍腿酸得连楼梯都快爬不动了💦 不过老师一直陪在我旁边，就算一边哭明天也要继续加油！',
    replies: [{ author: '花海咲季', text: '运动后记得泡热水澡拉伸！明天腿就不会那么痛了。' }],
    clueNote: '制作人备忘：从小娇生惯养的她被跑步折腾得够呛，却依然咬着牙没有逃跑。',
  },
  {
    id: 'china_cover_defend',
    issueId: 'cover_backlash',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:20',
    channel: 'sns',
    text: '杂志封面收到了好多评论……有人说我实力不够什么的没关系，但请不要说老师坏话呀！我一定会用进步让大家刮目相看的！',
    replies: [{ author: '十王星南', text: '很有志气。把这份不甘化作台上的实力吧，千奈。' }],
    clueNote: '制作人备忘：面对非议，她最在意的是别人攻击我这个制作人。',
  },
  {
    id: 'china_grandpa_tea',
    issueId: 'grandpa_deadline',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:30',
    channel: 'sns',
    text: '刚和爷爷通完电话，心跳还是好快……绝对不想和老师分别！明天开始要更加拼命练习，拿出让爷爷都大吃一惊的成果！',
    replies: [{ author: '姬崎莉波', text: '千奈酱别太紧张哦，一步一步稳稳来就好。' }],
    clueNote: '制作人备忘：爷爷的解雇期限让她焦虑不已，生怕失去我这个老师。',
  },
  {
    id: 'china_stage_tummy',
    issueId: 'stomachache_stage',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:45',
    channel: 'sns',
    text: '一想到很快就要站上大舞台，肚子就紧张得咕噜咕噜响……但是为了向爷爷炫耀老师的培育成果，本小姐绝对不会退缩的！',
    replies: [{ author: '花海佑芽', text: '千奈酱深呼吸！我和小广都会在台下大声为你应援的！' }],
    clueNote: '制作人备忘：她紧张到生理性肚子疼，却为了替我争光硬撑起十足的气势。',
  },
  {
    id: 'china_resolved_lv1',
    issueId: 'last_place_shame',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:40',
    channel: 'sns',
    text: '今天一口气跑完了全程还没有哭鼻子哦！哦吼吼～等级 1 的优秀新手偶像仓本千奈，今天也大进步啦✨',
    replies: [{ author: '月村手毬', text: '……哼，比刚入学那会儿像样多了。继续保持。' }],
    clueNote: '',
  },
  {
    id: 'china_resolved_teacher',
    issueId: 'grandpa_deadline',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '22:00',
    channel: 'sns',
    text: '有最喜欢的老师在身边，再辛苦的练习也会变成超开心的回忆呢♪ 今后也要让全世界看到我们的成长！',
    replies: [{ author: '藤田琴音', text: '千奈酱整个人都在发光呀！一起加油！' }],
    clueNote: '',
  },
]);

const CHINA_HIGH_BOND_LINES = Object.freeze([
  '老师♪ 今天非常辛苦啦！一想到明天又能见到老师的脸，腿上的酸痛就瞬间飞走啦～还没发初星圈，先向老师道晚安哦！',
  '哈哇哇……老师，今天被您夸奖之后，我回宿舍到现在脸还红红的呢♡ 明天也请多多鞭策我吧！晚安，老师！',
  '老师睡了吗？我今天有乖乖泡澡拉伸，没有偷懒哦！明天带管家刚送来的好茶给老师尝尝吧，晚安♪',
  '老师～无论接下来安排多辛苦的计划，只要是和最喜欢的老师一起，我都一定会满心欢喜地完成的！晚安！',
]);

const SENA_DAY1_POST = Object.freeze({
  id: 'sena_day1_restart',
  time: '21:45',
  channel: 'sns',
  issueId: 'stagnant_star',
  text: '今天起正式开启为期一年的新合作。既然决定再相信一次“偶像·十王星南”，就请大家拭目以待吧。以一等星为目标的后辈们，也别掉队了哦✨',
  replies: Object.freeze([
    Object.freeze({ author: '雨夜燕', text: '哼，口气还是那么大。别在半路露出难看的样子，我随时准备超越你。' }),
    Object.freeze({ author: '藤田琴音', text: '会、会长大人居然真的签约了？！那个，我也会加油的！！' }),
  ]),
  clueNote: '制作人备忘：她发出的宣言依旧是完美的学园顶点口吻，但私下她最在意的还是自己停滞不前的能力值。',
});

const SENA_ISSUE_POSTS = Object.freeze([
  {
    id: 'sena_stagnant_notes',
    issueId: 'stagnant_star',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '22:15',
    channel: 'sns',
    text: '整理完学生会文件后又看了一遍自己的各项数据。数值依然纹丝不动呢……不过今天听到了一个很有意思的观点，姑且再验证几天吧。',
    replies: [{ author: '姬崎莉波', text: '星南会长也别太晚睡哦，明天还有学生会早会呢。' }],
    clueNote: '制作人备忘：她嘴上说得轻描淡写，深夜却还在反复盯着停滞的能力值记录。',
  },
  {
    id: 'sena_shell_fluster',
    issueId: 'perfect_shell',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:25',
    channel: 'sns',
    text: '今天的即兴企划稍微有点小插曲……请大家忘掉刚才那段走音和卡壳！一等星也是会有战略性失误的！',
    replies: [{ author: '雨夜燕', text: '战略性失误？录像我都保存好了，明天拿黑咖啡跟你换封口费。' }],
    clueNote: '制作人备忘：离开排练剧本就会手忙脚乱，她正为“完美形象”出现裂痕而羞耻嘴硬。',
  },
  {
    id: 'sena_scout_escape',
    issueId: 'clumsy_scout',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:05',
    channel: 'sns',
    text: '明明诚恳地夸奖了后辈无与伦比的偶像才能，也开出了很有诚意的条件，为什么刚说完她就一溜烟跑了呢……现在的招揽礼仪真是深奥。',
    replies: [{ author: '藤田琴音', text: '会长大人！！开口就是“成为我的人吧”还掏零花钱，换谁都会吓跑的啦！！' }],
    clueNote: '制作人备忘：她到现在还没完全意识到自己“成为我的人吧”有多吓人。',
  },
  {
    id: 'sena_outside_night',
    issueId: 'outside_fear',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:50',
    channel: 'sns',
    text: '在宿舍窗口看了很久学园外的夜空。初星之外，还有更多耀眼的星星……可即便如此，我也想证明自己配得上一等星之名。',
    replies: [{ author: '雨夜燕', text: '别想太多，先赢下眼前的舞台再说。你的背影可不许晃。' }],
    clueNote: '制作人备忘：她正在直面“学园外还有更强对手”的隐秘恐惧，需要稳稳接住她的觉悟。',
  },
  {
    id: 'sena_resolved_crack',
    issueId: 'perfect_shell',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:50',
    channel: 'sns',
    text: '哪怕打破过去那个“完美无缺的十王星南”也没有关系。会紧张、会不甘、会拼命向前奔跑的，同样是货真价实的我✨',
    replies: [{ author: '藤田琴音', text: '这样的会长大人，反而让人更想追上去赢一次呢！' }],
    clueNote: '',
  },
  {
    id: 'sena_resolved_beacon',
    issueId: 'outside_fear',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '22:10',
    channel: 'sns',
    text: '以我——以一等星为目标吧！我会站在最高最亮的地方，迎战全世界与我最棒的后辈们！',
    replies: [{ author: '雨夜燕', text: '说好了，毕业前我一定会超越你，星南。' }],
    clueNote: '',
  },
]);

const SENA_HIGH_BOND_LINES = Object.freeze([
  '前辈，今天辛苦了。关于刚才你用的制作手法，我回宿舍后认真复盘了一遍——还没发初星圈，先向我的制作人前辈汇报一声。晚安♪',
  '前辈，睡了吗？……今天被你一下猜中心思，我其实还有点不甘心哦。不过，谢谢你一直站在我这边。晚安。',
  '刚才燕又笑话我白天的即兴反应了……真是的，明明都是前辈故意安排的！不许再调侃我可爱了哦，明天见，晚安。',
  '前辈，今天感觉离全新的“一等星”又近了一步。零和一之间的差距是巨大的——明天也请继续指导我吧，晚安✨',
]);

const SUMIKA_DAY1_POST = Object.freeze({
  id: 'sumika_day1_gal',
  time: '21:20',
  channel: 'sns',
  issueId: 'lazy_armor',
  text: '耶呼——！今天起有了专属的 Pっち 啦♪ 虽然我这种没干劲的人估计很快就会被放弃吧～总之先拍张美美的自拍纪念一下✨',
  replies: Object.freeze([
    Object.freeze({ author: '葛城莉莉娅', text: '清夏酱明明很开心的样子！明天我们一起加油吧✨' }),
    Object.freeze({ author: '花海咲季', text: '既然进了初星就别偷懒，好好拿出实力来！' }),
  ]),
  clueNote: '制作人备忘：她发着元气自拍、嘴上却说“估计很快会被放弃”，明显是在提前给自己留退路。',
});

const SUMIKA_ISSUE_POSTS = Object.freeze([
  {
    id: 'sumika_lazy_cafe',
    issueId: 'lazy_armor',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '21:55',
    channel: 'sns',
    text: '放学后路过游戏厅又想拉 Pっち 翘训啦～结果居然一眼看穿我每天都在做基础拉伸，这人是不是有点太敏锐了呀💦',
    replies: [{ author: '葛城莉莉娅', text: '清夏酱每天晚上在宿舍都很认真拉伸呢，被发现啦♪' }],
    clueNote: '制作人备忘：她嘴上装懒，背地里其实一直在悄悄保持基础训练。',
  },
  {
    id: 'sumika_knee_stretch',
    issueId: 'ballet_knee',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:20',
    channel: 'sns',
    text: '回宿舍泡完澡仔细按摩了膝盖。虽然早就没事了，但今天练习起跳那一秒还是有点发怵……好在 Pっち 立刻叫停让我歇了一会儿。',
    replies: [{ author: '葛城莉莉娅', text: '慢慢来就好哦清夏酱，我帮你泡了热牛奶，早点睡吧！' }],
    clueNote: '制作人备忘：膝盖旧伤的心理阴影仍在，必须继续坚持渐进式训练与安全停止线。',
  },
  {
    id: 'sumika_not_effort',
    issueId: 'not_effort_type',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:10',
    channel: 'sns',
    text: '今天推掉了大家的卡拉OK邀约留下来练舞啦！……喂，评论区不准说我是努力家哦！我只是答应了要和制作人一起变强而已！',
    replies: [{ author: '藤田琴音', text: '哇啊清夏酱最近真的超级拼的，整个人都在发光呀！' }],
    clueNote: '制作人备忘：她已经彻底找回认真的节奏，但一上头容易练太狠，得帮她控制强度。',
  },
  {
    id: 'sumika_ballet_bye',
    issueId: 'goodbye_ballet',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:35',
    channel: 'sns',
    text: '翻出了以前在瑞典穿过的芭蕾舞鞋。芭蕾真的很棒，但我现在最想站在聚光灯下当能给大家带去元气的偶像！',
    replies: [{ author: '葛城莉莉娅', text: '无论什么时候，我都会在最近的地方为清夏酱加油的！' }],
    clueNote: '制作人备忘：她正在温柔告别被过去伤痛定义的自己，准备全心起飞。',
  },
  {
    id: 'sumika_resolved_jump',
    issueId: 'ballet_knee',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:40',
    channel: 'sns',
    text: '今天练习时感觉自己能毫无顾虑地尽情起舞了！轻飘飘的像长了翅膀一样✨ 谢谢 Pっち 和一直支持我的大家！',
    replies: [{ author: '葛城莉莉娅', text: '太好了清夏酱！！今天的舞步真的像在飞一样耀眼！' }],
    clueNote: '',
  },
  {
    id: 'sumika_resolved_dream',
    issueId: 'goodbye_ballet',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '22:00',
    channel: 'sns',
    text: '偶像是能给所有人带去梦想和元气的存在♪ 接下来的大舞台，就看紫云清夏把全场变成最棒的派对吧🔥',
    replies: [{ author: '花海佑芽', text: '清夏酱超帅超闪耀的！我也会去应援的！' }],
    clueNote: '',
  },
]);

const SUMIKA_HIGH_BOND_LINES = Object.freeze([
  'Pっち！今天谢谢你一直盯着我的状态啦♪ 刚洗完澡敷完面膜，还没发初星圈先告诉你——明天也一起变强哦！晚安✨',
  '呐，P酱，睡了吗？今天能毫无顾虑地跳完整段舞，真的超开心……果然还是待在 P酱 身边最安心呢。晚安♪',
  '哼哼，你煽动我认真起来的责任，可要一辈子负责到底哦 Pっち！明天的练习我绝对不会迟到的，晚安～',
  '刚和莉莉娅聊完今天的练习，她说我最近笑得比以前真多了♪ 都是 Pっち 的功劳啦，明天见，晚安！',
]);

const MAO_DAY1_POST = Object.freeze({
  id: 'mao_day1_prince',
  time: '21:30',
  channel: 'sns',
  issueId: 'prince_curse',
  text: '今天和新的制作人正式开始合作了。对方不仅看过我过去的剧团演出，还理解我想成为王子型偶像的志向——绝不会辜负这份信赖的。',
  replies: Object.freeze([
    Object.freeze({ author: '姬崎莉波', text: '太好了呢麻央，感觉是很可靠的制作人哦♪' }),
    Object.freeze({ author: '仓本千奈', text: '麻央学姐超级帅气的！永远支持小王子学姐！' }),
  ]),
  clueNote: '制作人备忘：她对“王子型偶像”怀有极深执念，连后辈喊她“小王子”都会悄悄在意。',
});

const MAO_ISSUE_POSTS = Object.freeze([
  {
    id: 'mao_prince_mirror',
    issueId: 'prince_curse',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '22:05',
    channel: 'sns',
    text: '睡前又翻看了童年歌剧团的舞台录像。现在的我个子和以前一样娇小，外表却变了许多……但我绝不会放弃成为帅气的王子。',
    replies: [{ author: '姬崎莉波', text: '麻央不管什么时候都很帅气可靠哦，别太勉强自己呀。' }],
    clueNote: '制作人备忘：童年舞台的辉煌既是她的憧憬，也在暗中束缚着现在的她。',
  },
  {
    id: 'mao_taboo_umbrella',
    issueId: 'little_prince_taboo',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:15',
    channel: 'sns',
    text: '今天帮宿舍的一年级后辈修了门锁又把扭伤脚的同学送去了医务室。……只是宿舍长的分内之事，大家就别再叫我“小王子”啦💦',
    replies: [{ author: '藤田琴音', text: '可是麻央学姐公主抱后辈的样子真的帅爆了嘛！！' }],
    clueNote: '制作人备忘：她把保护他人练成了本能，嘴上却对“小王子”三个字别扭得很。',
  },
  {
    id: 'mao_cute_conflict',
    issueId: 'cute_denial',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:25',
    channel: 'sns',
    text: '制作人说强行扮演理想中的王子反而让魅力传不出去……承认自己“可爱”，真的不是对帅气的背叛吗？今晚要好好想一想。',
    replies: [{ author: '姬崎莉波', text: '可爱又帅气的麻央，我觉得才是最无敌的哦♪' }],
    clueNote: '制作人备忘：她正站在放下偏见、接纳“可爱也是自己一部分”的转折点上。',
  },
  {
    id: 'mao_self_love',
    issueId: 'true_self_love',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:45',
    channel: 'sns',
    text: '临近大舞台有点睡不着。以前总觉得不能成为童年王子就毫无价值，但现在……好像终于可以试着喜欢上此刻的自己了。',
    replies: [{ author: '十王星南', text: '很好的变化。期待在舞台上看到真正的你，麻央。' }],
    clueNote: '制作人备忘：她不再否定自己的变化，开始学会爱上既可爱又帅气的当下自我。',
  },
  {
    id: 'mao_resolved_gap',
    issueId: 'cute_denial',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:50',
    channel: 'sns',
    text: '看了今天的练习回放，不得不承认——既可爱又帅气的王子型偶像，确实是我独一无二的武器呢✨',
    replies: [{ author: '姬崎莉波', text: '麻央现在在台上闪闪发光的样子，真的迷人极了♪' }],
    clueNote: '',
  },
  {
    id: 'mao_resolved_little',
    issueId: 'little_prince_taboo',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '22:00',
    channel: 'sns',
    text: '“The Little Prince / 小王子”——既然这是后辈和粉丝仰慕我的名字，那我就骄傲地接下这枚勋章吧！',
    replies: [{ author: '仓本千奈', text: '哦吼吼！最喜欢帅气又可爱的麻央学姐啦！' }],
    clueNote: '',
  },
]);

const MAO_HIGH_BOND_LINES = Object.freeze([
  '制作人，今天辛苦了。刚巡完宿舍确认后辈们都睡了，还没发初星圈先向你道声晚安。明天也请多指教，Producer。',
  '那个……制作人，今天被你夸“原本的样子就很帅气”的时候，我其实心跳快了很久。……不许笑，晚安！',
  '制作人，睡了吗？如果明天排练完有空，要不要一起去看场电影？……要是恐怖片的话，稍微牵一下手也可以哦。晚安。',
  '约好了哦，制作人——要让我更加、更加喜欢现在的自己。只要和你一起，无论多高的舞台我都能到达！晚安✨',
]);

const RINAMI_DAY1_POST = Object.freeze({
  id: 'rinami_day1_sister',
  time: '21:25',
  channel: 'sns',
  issueId: 'sister_stiff',
  text: '大家晚上好♪ 今天遇到了对我来说非常重要的制作人，决定重新鼓起勇气走上偶像之路。作为“大家的大姐姐”，我会努力加油的，请多多支持哦♪',
  replies: Object.freeze([
    Object.freeze({ author: '有村麻央', text: '莉波重新振作起来真是太好了！如果那个制作人敢欺负你，我可饶不了他。' }),
    Object.freeze({ author: '十王星南', text: '欢迎回来，莉波。期待你找回真正的光芒。' }),
  ]),
  clueNote: '制作人备忘：她很想当好“大家的大姐姐”，但字里行间仍带着一点用力过猛的小心翼翼。',
});

const RINAMI_ISSUE_POSTS = Object.freeze([
  {
    id: 'rinami_stiff_smile',
    issueId: 'sister_stiff',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '21:55',
    channel: 'sns',
    text: '回宿舍对着镜子练了好久“大姐姐的笑容”，结果连自己都觉得有点僵硬呢💦 果然没办法一下子就演出来呀……明天再请教制作人吧。',
    replies: [{ author: '有村麻央', text: '别对着镜子硬挤啦，莉波平时泡茶微笑的时候明明最治愈了。' }],
    clueNote: '制作人备忘：越刻意表演大姐姐越僵硬，得帮她找回忘掉表演时的自然温柔。',
  },
  {
    id: 'rinami_cafe_memory',
    issueId: 'childhood_reunion',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:15',
    channel: 'sns',
    text: '今天在咖啡店聊起了好多小时候的事。从前那个孤单的小弟弟，现在已经长成这么可靠的大人了呢……心里暖暖的，又有点害羞。',
    replies: [{ author: '有村麻央', text: '哦？听起来你和制作人关系进展很快嘛，莉波？' }],
    clueNote: '制作人备忘：她正在从“童年照顾弟弟的姐姐”慢慢转向对可靠制作人的心动。',
  },
  {
    id: 'rinami_council_busy',
    issueId: 'secretary_overwork',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '23:10',
    channel: 'sns',
    text: '把学生会明天的会议资料全都整理好了！星南和燕最近都很辛苦，能替她们分担一点我就很开心了♪ ……啊，稍微有点困了呢。',
    replies: [{ author: '雨夜燕', text: '喂，莉波！不是叫你别一个人全扛下来吗？明天早上的咖啡我请，快去睡！' }],
    clueNote: '制作人备忘：十一点多还在替学生会加班，她总是先照顾别人而忘了让自己休息。',
  },
  {
    id: 'rinami_dawn_resolve',
    issueId: 'morning_star_vow',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:30',
    channel: 'sns',
    text: '今天开启了“姐姐力强化”练习！以前总害怕竞争，但为了支持我的粉丝和制作人——大家的大姐姐，可不能在这里退缩呢。',
    replies: [{ author: '有村麻央', text: '这才是我的挚友！一起在舞台上闪耀吧，莉波！' }],
    clueNote: '制作人备忘：她已经把温柔化作了守护大家的战意，正认真向着启明星迈步。',
  },
  {
    id: 'rinami_resolved_smile',
    issueId: 'sister_stiff',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:45',
    channel: 'sns',
    text: '今天练习时完全忘了“要演好大姐姐”，只想着让每一位观众都开心——结果大家说今天的笑容最治愈了呢♪',
    replies: [{ author: '葛城莉莉娅', text: '莉波前辈的笑容超级温暖，看了就充满元气呢！' }],
    clueNote: '',
  },
  {
    id: 'rinami_resolved_moon',
    issueId: 'morning_star_vow',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '22:05',
    channel: 'sns',
    text: '今晚的月色真美呢✨ 带着跟大家许下的约定，一步一步走向属于我们的启明星吧♪',
    replies: [{ author: '有村麻央', text: '加油，莉波！我也会在最高处等你的。' }],
    clueNote: '',
  },
]);

const RINAMI_HIGH_BOND_LINES = Object.freeze([
  '制作人，今天辛苦了哦♪ 回到公寓有没有好好吃晚饭呀？明天早上要是需要，姐姐帮你带手作三明治吧。晚安♪',
  '那个……制作人，今天被你坚定地照顾着，我其实心跳得好快呢。已经没办法只把你当弟弟看待了……晚安哦。',
  '刚才把学生会的收尾工作交给明天啦，有乖乖听制作人的话早点休息哦♪ 明天见，晚安。',
  '今晚的月色好漂亮呢……等我成为启明星的那一天，一定要把真正的心意亲口传达给你。晚安，制作人✨',
]);

const TSUBAME_DAY1_POST = Object.freeze({
  id: 'tsubame_day1_rival',
  time: '21:50',
  channel: 'sns',
  issueId: 'second_place_scar',
  text: '勉强答应了和制作人科的家伙合作。我的目标从始至终只有一个——在毕业前亲手超越十王星南。第二名这种位置，我一刻也不想多待。',
  replies: Object.freeze([
    Object.freeze({ author: '十王星南', text: '呵呵，随时欢迎挑战哦，燕。可别在半路被我甩开太远了♪' }),
    Object.freeze({ author: '姬崎莉波', text: '燕酱加油哦，但晚上也别加练到太晚啦。' }),
  ]),
  clueNote: '制作人备忘：她把“超越星南”挂在嘴边，字里行间透着对“学园第二”的强烈刺痛感。',
});

const TSUBAME_ISSUE_POSTS = Object.freeze([
  {
    id: 'tsubame_second_rank',
    issueId: 'second_place_scar',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 2,
    time: '22:15',
    channel: 'sns',
    text: '整理完今天的训练记录，距离顶点还是差了一步。……不过既然那家伙说我够得着，明天早上六点继续 One Two 练下去。',
    replies: [{ author: '十王星南', text: '别又一个人硬撑到忘记吃早饭哦？明天给你带黑咖啡。' }],
    clueNote: '制作人备忘：她从不松懈，但心底仍被“无论怎么追都排第二”的阴影压着。',
  },
  {
    id: 'tsubame_not_partner',
    issueId: 'not_partner_rival',
    stages: ['hidden', 'unlocked', 'revealed', 'improving'],
    maxLevel: 3,
    time: '22:25',
    channel: 'sns',
    text: '再重申一遍：我在学生会替星南收尾只是副会长的职责，才不是什么搭档，是竞争对手！……顺便，今天路过周边店只是顺手调研市场，仅此而已！',
    replies: [{ author: '十王星南', text: '嗯嗯，顺手把我的限定徽章全套都调研回家了呢，谢谢副会长♪' }],
    clueNote: '制作人备忘：嘴上死不承认是头号粉丝，其实比谁都了解并珍视星南。',
  },
  {
    id: 'tsubame_anime_slip',
    issueId: 'secret_otaku',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 4,
    time: '22:40',
    channel: 'sns',
    text: '今晚练习了半小时书法静心。……至于某部最新话又发刀子的热血作品，我完全不知道，也没有看得眼眶发酸！',
    replies: [{ author: '葛城莉莉娅', text: '雨夜学姐！那一幕真的太震撼了，明天剧场版的票我订好了哦✨' }],
    clueNote: '制作人备忘：严厉副会长藏不住《隐匿之血》动画迷的身份了。',
  },
  {
    id: 'tsubame_oath_deck',
    issueId: 'surpass_vow',
    stages: ['unlocked', 'revealed', 'improving'],
    maxLevel: 5,
    time: '22:55',
    channel: 'sns',
    text: '傍晚去展望台吹了会儿风。太习惯抬头看那家伙的背影，差点忘了我自己也站得足够高。这一次，绝不再自我设限。',
    replies: [{ author: '十王星南', text: '这才像我认识的雨夜燕。我在最高处等你。' }],
    clueNote: '制作人备忘：她正在打破“万年第二”的心魔，准备向一等星发起真正的冲锋。',
  },
  {
    id: 'tsubame_resolved_rival',
    issueId: 'not_partner_rival',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '21:55',
    channel: 'sns',
    text: '竞争与信赖从来不冲突——正因为了解台下真实的你，我才更要在台上堂堂正正赢你一次，星南！',
    replies: [{ author: '十王星南', text: '求之不得♪ 放马过来吧，我最强的竞争对手！' }],
    clueNote: '',
  },
  {
    id: 'tsubame_resolved_top',
    issueId: 'surpass_vow',
    stages: ['resolved', 'settled'],
    maxLevel: 6,
    time: '22:10',
    channel: 'sns',
    text: 'One, Two！今天的发挥毫无破绽。学园第二的时代到此为止，接下来请见证雨夜燕登顶的瞬间！',
    replies: [{ author: '花海咲季', text: '哼，三年级的前辈气势很足嘛！我也不会输的！' }],
    clueNote: '',
  },
]);

const TSUBAME_HIGH_BOND_LINES = Object.freeze([
  '喂，制作人。……今天的训练安排勉强算够格，我回宿舍又加练了两组收尾动作。没发初星圈，先通知你一声。晚安。',
  '制作人，明天早上我顺路买两杯黑咖啡，记得准时到教室。……别误会，我只是不想搭档状态掉链子！晚安。',
  '那个……《隐匿之血》最新一卷我看完了，你要是好奇的话明天借你翻翻也行。绝不许告诉学生会其他人！晚安。',
  '哼，多亏了你这家伙，我最近确实离顶点更近了一步。毕业前超越星南那一刻，你可给我瞪大眼睛看好了！晚安。',
]);

const HIGH_BOND_LINES = Object.freeze([
  '制作人！刚才回宿舍路上拍到了超漂亮的晚霞，还没发初星圈呢，先给你看✨ 今天也辛苦啦！',
  '其实今天练习的时候有点紧张，但回头看到你在旁边就安心下来了……这件事我可没发初星圈哦！晚安～',
  '刚洗完澡准备早点睡！以前总觉得只能靠自己硬撑，现在有制作人在，明天也能好好加油啦♪',
  '偷偷跟制作人说，今天路过商店街看到一家超可爱的可丽饼店……等忙完这阵子，要不要一起去呀？',
]);

const GENERIC_POSTS = Object.freeze([
  {
    id: 'generic_day1',
    time: '22:10',
    text: '新的阶段开始了。今天记下不少要点，明天继续往前走。',
    replies: [{ author: '花海咲季', text: '别掉队了哦。' }],
  },
  {
    id: 'generic_practice',
    time: '22:25',
    text: '回宿舍后又把今天的动作在脑子里过了一遍，好像比白天顺了一点。',
    replies: [{ author: '紫云清夏', text: '好认真！早点休息别熬夜啦～' }],
  },
  {
    id: 'generic_night_air',
    time: '21:55',
    text: '宿舍露台上的风很舒服。离正式舞台又近了一天，得把状态调整到最好。',
    replies: [{ author: '姬崎莉波', text: '晚上凉，别吹太久风哦。' }],
  },
  {
    id: 'generic_snack',
    time: '22:05',
    text: '练完之后喝了热牛奶，整个人松下来了。明天也继续加油。',
    replies: [{ author: '仓本千奈', text: '热牛奶最棒了！晚安！' }],
  },
]);

/**
 * 每天进入夜晚时，为担当生成一条夜间动态（初星圈或高羁绊私信）。
 * 同一天只生成一次；按存档种子和状态决定，读档可复现。
 * 返回 { state, post, channel }。
 */
export function planNightlyIdolPost(state, { seed = '' } = {}) {
  const day = Math.max(1, int(state?.day, 1));
  const idolId = text(state?.idolId, 20) || '藤田琴音';
  const idol = shortName(idolId);
  const sns = normalizeSns(state?.sns);
  if (sns.posts.some((post) => post.day === day && post.kind === 'idol_night')) {
    return { state, post: null, channel: '' };
  }
  const key = `${seed || state?.incidents?.seed || idolId}|sns|${day}`;
  const level = bondLevel(state);
  const usedIds = new Set(sns.posts.map((post) => post.id.replace(/-\d+$/, '')));
  let chosen = null;

  // 黄金第一天：保底发一条有辨识度的初星圈动态
  if (day === 1) {
    if (idolId === '藤田琴音') {
      chosen = { ...KOTONE_DAY1_POST, replies: KOTONE_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '秦谷美铃') {
      chosen = { ...MISUZU_DAY1_POST, replies: MISUZU_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '花海咲季') {
      chosen = { ...SAKI_DAY1_POST, replies: SAKI_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '月村手毬') {
      chosen = { ...TEMARI_DAY1_POST, replies: TEMARI_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '葛城莉莉娅') {
      chosen = { ...LILJA_DAY1_POST, replies: LILJA_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '花海佑芽') {
      chosen = { ...UME_DAY1_POST, replies: UME_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '筱泽广') {
      chosen = { ...HIRO_DAY1_POST, replies: HIRO_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '仓本千奈') {
      chosen = { ...CHINA_DAY1_POST, replies: CHINA_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '十王星南') {
      chosen = { ...SENA_DAY1_POST, replies: SENA_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '紫云清夏') {
      chosen = { ...SUMIKA_DAY1_POST, replies: SUMIKA_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '有村麻央') {
      chosen = { ...MAO_DAY1_POST, replies: MAO_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '姬崎莉波') {
      chosen = { ...RINAMI_DAY1_POST, replies: RINAMI_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else if (idolId === '雨夜燕') {
      chosen = { ...TSUBAME_DAY1_POST, replies: TSUBAME_DAY1_POST.replies.map((r) => ({ ...r })) };
    } else {
      chosen = {
        ...GENERIC_POSTS[0],
        text: `和制作人正式开始第一阶段育成了。今天记下不少要点，明天继续往前走。`,
        replies: GENERIC_POSTS[0].replies.filter((r) => r.author !== idolId),
      };
    }
  }

  // 高羁绊（Lv.3+）：优先触发“抢先发给制作人的私信分享”
  if (!chosen && level >= 3 && (day % 2 === 1 || level >= 4)) {
    const bondPool = idolId === '秦谷美铃'
      ? MISUZU_HIGH_BOND_LINES
      : idolId === '花海咲季'
        ? SAKI_HIGH_BOND_LINES
        : idolId === '月村手毬'
          ? TEMARI_HIGH_BOND_LINES
          : idolId === '葛城莉莉娅'
            ? LILJA_HIGH_BOND_LINES
            : idolId === '花海佑芽'
              ? UME_HIGH_BOND_LINES
              : idolId === '筱泽广'
                ? HIRO_HIGH_BOND_LINES
                : idolId === '仓本千奈'
                  ? CHINA_HIGH_BOND_LINES
                  : idolId === '十王星南'
                    ? SENA_HIGH_BOND_LINES
                    : idolId === '紫云清夏'
                      ? SUMIKA_HIGH_BOND_LINES
                      : idolId === '有村麻央'
                        ? MAO_HIGH_BOND_LINES
                        : idolId === '姬崎莉波'
                          ? RINAMI_HIGH_BOND_LINES
                          : idolId === '雨夜燕'
                            ? TSUBAME_HIGH_BOND_LINES
                            : HIGH_BOND_LINES;
    const lineIndex = stableHash(`${key}|bond-line`) % bondPool.length;
    const growth = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day).at(-1);
    const body = growth && day % 3 === 0
      ? (idolId === '秦谷美铃'
        ? `制作人，今天练的「${growth.title}」，回宿舍泡茶时又悄悄顺了一遍。没发初星圈，先告诉你一声哦……晚安。`
        : idolId === '花海咲季'
          ? `制作人！今天练的「${growth.title}」我回宿舍又对着镜子复盘了一遍，手感绝佳！还没发初星圈，先向你汇报！晚安！`
          : idolId === '月村手毬'
            ? `制作人。今天练的「${growth.title}」我回宿舍又确认了一遍，比白天稳了。没发初星圈，先告诉你。……晚安。`
            : idolId === '葛城莉莉娅'
              ? `前辈！今天练的「${growth.title}」我回宿舍又对照笔记复习了一遍，感觉稍微抓住窍门了！还没发初星圈，想先告诉前辈……晚安！`
              : idolId === '花海佑芽'
                ? `制作人先生！今天练的「${growth.title}」我回宿舍又蹦跶着试了好几遍，超顺手的！！还没发初星圈先告诉你，晚安啦！`
                : idolId === '筱泽广'
                  ? `制作人。今天练的「${growth.title}」，我回宿舍躺在床上做了十遍想象训练。没发初星圈，先告诉你。晚安。`
                  : idolId === '仓本千奈'
                    ? `老师♪ 今天练的「${growth.title}」我回宿舍对着镜子又试了一遍，感觉好优雅呀！还没发初星圈，第一个先告诉老师！晚安！`
                    : idolId === '十王星南'
                      ? `前辈，今天练的「${growth.title}」我回宿舍又复盘了一遍——连我自己都察觉到了一丝细微的变化呢。没发初星圈，先告诉你哦。晚安。`
                      : idolId === '紫云清夏'
                        ? `Pっち！今天练的「${growth.title}」手感超棒的！还没发初星圈，先悄悄向P酱炫耀一下♪ 晚安！`
                        : idolId === '有村麻央'
                          ? `制作人，今天练的「${growth.title}」我回宿舍又温习了一遍，感觉离理想中的自己更近了。没发初星圈，先告诉你。晚安。`
                          : idolId === '姬崎莉波'
                            ? `制作人，今天练的「${growth.title}」让我轻松了许多呢♪ 还没发初星圈，想第一个告诉制作人。晚安哦。`
                            : idolId === '雨夜燕'
                              ? `制作人。今天练的「${growth.title}」我回宿舍又确认了一遍，绝不会在正式舞台掉链子。没发初星圈，先告诉你。晚安。`
                              : `制作人，今天练的「${growth.title}」我回宿舍又偷偷试了一遍，感觉更稳了！还没发初星圈，先告诉你～晚安！`)
      : bondPool[lineIndex];
    chosen = {
      id: `bond_dm_${lineIndex}`,
      time: '21:40',
      channel: 'line',
      issueId: '',
      text: body,
      replies: [],
      clueNote: '',
    };
  }

  // 课题驱动动态（低羁绊发滤镜破绽动态，解开后发成长动态）
  if (!chosen && issuePackFor(idolId).length) {
    const issues = normalizeIssues(state?.issues, idolId);
    const issuePosts = idolId === '秦谷美铃'
      ? MISUZU_ISSUE_POSTS
      : idolId === '花海咲季'
        ? SAKI_ISSUE_POSTS
        : idolId === '月村手毬'
          ? TEMARI_ISSUE_POSTS
          : idolId === '葛城莉莉娅'
            ? LILJA_ISSUE_POSTS
            : idolId === '花海佑芽'
              ? UME_ISSUE_POSTS
              : idolId === '筱泽广'
                ? HIRO_ISSUE_POSTS
                : idolId === '仓本千奈'
                  ? CHINA_ISSUE_POSTS
                  : idolId === '十王星南'
                    ? SENA_ISSUE_POSTS
                    : idolId === '紫云清夏'
                      ? SUMIKA_ISSUE_POSTS
                      : idolId === '有村麻央'
                        ? MAO_ISSUE_POSTS
                        : idolId === '姬崎莉波'
                          ? RINAMI_ISSUE_POSTS
                          : idolId === '雨夜燕'
                            ? TSUBAME_ISSUE_POSTS
                            : KOTONE_ISSUE_POSTS;
    const candidates = issuePosts.filter((entry) => {
      if (usedIds.has(entry.id)) return false;
      if (level > entry.maxLevel) return false;
      const item = issues.items[entry.issueId];
      if (!item) return false;
      const stage = item.status === 'unlocked' ? 'unlocked' : issueStage(item, day);
      return entry.stages.includes(stage);
    });
    if (candidates.length) {
      const picked = candidates[stableHash(`${key}|issue-sns`) % candidates.length];
      chosen = { ...picked, replies: (picked.replies || []).map((r) => ({ ...r })) };
    }
  }

  // 兜底：结合当日训练或通用夜间动态
  if (!chosen) {
    const growth = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day).at(-1);
    if (growth) {
      chosen = {
        id: `growth_sns_${growth.id}`,
        time: '22:15',
        channel: 'sns',
        issueId: '',
        text: `今天练了「${growth.title}」，回宿舍还在回味刚才的感觉✨ 明天也要继续打磨！`,
        replies: [{ author: idolId === '花海咲季' ? '紫云清夏' : '花海咲季', text: '状态不错嘛，继续保持。' }],
        clueNote: '',
      };
    } else {
      const pool = GENERIC_POSTS.filter((entry) => !usedIds.has(entry.id));
      const base = (pool.length ? pool : GENERIC_POSTS)[stableHash(`${key}|generic`) % (pool.length ? pool.length : GENERIC_POSTS.length)];
      chosen = {
        ...base,
        channel: 'sns',
        issueId: '',
        replies: (base.replies || []).filter((r) => r.author !== idolId),
        clueNote: '',
      };
    }
  }

  const post = normalizePost({
    id: `${chosen.id}-${day}`,
    day,
    time: chosen.time,
    author: idolId,
    kind: 'idol_night',
    channel: chosen.channel || 'sns',
    text: fill(chosen.text, { idol, full: idolId }),
    replies: chosen.replies || [],
    clueNote: chosen.clueNote || '',
    issueId: chosen.issueId || '',
    note: chosen.channel === 'line' ? '私信抢先看' : (chosen.clueNote ? '有点在意' : '担当动态'),
    liked: false,
    seen: chosen.channel === 'line',
  });
  const nextSns = { ...sns, posts: [...sns.posts, post].slice(-POST_LIMIT) };
  return { state: { ...state, sns: nextSns }, post, channel: post.channel };
}

// ---------- AI 夜间自由活动推演（可发初星圈 / 可发私信 / 可私下藏秘密并影响次日状态） ----------

function todayActivitySummary(state) {
  const day = Math.max(1, int(state?.day, 1));
  const parts = [];
  const milestone = milestoneOnDay(day);
  if (milestone) {
    const record = normalizeCalendar(state?.calendar).records[milestone.id];
    if (record) parts.push(`今天完成了${milestone.label}（${record.missed ? '缺席' : record.rankLabel}）`);
  }
  const slotLog = Array.isArray(state?.slotDay?.log) ? state.slotDay.log : [];
  for (const row of slotLog) {
    const label = text(row?.label, 40);
    if (label && !parts.includes(label)) parts.push(label);
  }
  if (!parts.length && Array.isArray(state?.dailyTimeline)) {
    for (const item of state.dailyTimeline) {
      if (int(item?.day, 0) === day && text(item?.label)) parts.push(text(item.label, 40));
    }
  }
  const growth = normalizeGrowth(state?.growth).log
    .filter((entry) => entry.day === day)
    .map((entry) => `练了「${entry.title}」`);
  return [...parts, ...growth].slice(0, 6).join('；') || '刚结束白天的日程';
}

function issueSummaryForNight(state) {
  const idolId = text(state?.idolId, 20) || '藤田琴音';
  const pack = issuePackFor(idolId);
  if (!pack.length) return '';
  const day = Math.max(1, int(state?.day, 1));
  const issues = normalizeIssues(state?.issues, idolId);
  const lines = [];
  for (const issue of pack) {
    const item = issues.items[issue.id];
    if (!item) continue;
    const stage = issueStage(item, day);
    if (stage === 'revealed' || stage === 'improving') {
      lines.push(`- [进行中] ${issue.title}：${text(issue.symptom, 70)}`);
    } else if (item.status === 'unlocked' || (stage === 'hidden' && item.status !== 'resolved')) {
      lines.push(`- [未挑明] ${issue.title}：${text(issue.symptom, 70)}`);
    }
  }
  return lines.slice(0, 3).join('\n');
}

/** 组装交给 AI 的夜间自由活动推演提示词。 */
export function buildNightActivityPrompt(state, { core = '' } = {}) {
  const day = Math.max(1, int(state?.day, 1));
  const idolId = text(state?.idolId, 20) || '藤田琴音';
  const idol = shortName(idolId);
  const level = bondLevel(state);
  const trust = clamp(state?.stats?.trust, 0, 100);
  const stamina = clamp(state?.stats?.stamina, 0, 100);
  const stress = clamp(state?.stats?.stress, 0, 100);
  const sns = normalizeSns(state?.sns);
  const recentNights = sns.nightLog
    .slice(-3)
    .map((entry) => `第 ${entry.day} 日（${entry.visibility}）：${entry.activity}`)
    .join('\n');
  const recentMemories = (Array.isArray(state?.dayMemories) ? state.dayMemories : [])
    .slice(-2)
    .map((item) => `第 ${item.day} 日：${text(item.text, 120)}`)
    .join('\n');
  const issuesText = issueSummaryForNight(state);

  return [
    `[初星育成系统 · 夜间自由活动推演]`,
    `担当偶像：${idolId}`,
    core ? `人物核心：${text(core, 360)}` : '',
    `当前时间：第 ${day} 日 夜晚（已和制作人道别，制作人独自回到公寓，${idol}进入自己的夜间自由时间）`,
    calendarPromptLine(state),
    `当前状态：羁绊 Lv.${level} · 好感 ${trust}/100 · 体力 ${stamina}/100 · 压力 ${stress}/100`,
    `今天白天的经历：${todayActivitySummary(state)}`,
    recentMemories ? `往日记忆（注意时间换算，过去记忆里的「明天」指它的下一天）：\n${recentMemories}` : '',
    issuesText ? `${idol}眼下心里的烦恼与课题（可作为夜间暗中行动或动态反差的来源）：\n${issuesText}` : '',
    recentNights ? `最近几晚做过的事（避免重复）：\n${recentNights}` : '',
    '',
    `请推演${idol}今晚离开制作人后「可能会做的事情」，并判断她今晚会不会发初星圈（校园社交平台）：`,
    'visibility 只能选以下 4 种之一：',
    '- "sns"：单纯分享生活、训练后的小成就/碎碎念，或者想装作若无其事发一条略带滤镜的初星圈动态。',
    `- "line"：${level >= 3 ? '当前羁绊已达 Lv.3+，可把不想发公开圈的心声或日常抢先私信发给制作人。' : '（当前羁绊未满 Lv.3，不要选 line）'}`,
    '- "secret"：今晚偷偷在做不想让制作人知道的事情（例如熬夜打工、深夜独自加练、躲着算账省钱、偷偷去河边练唱、紧张失眠等）。不发初星圈也不发私信，但会把这件事记入她的私下记忆，并真实影响第二天的状态。',
    '- "quiet"：平平淡淡早早洗漱睡觉或听歌休息，不发动态，第二天状态更好。',
    day === 1
      ? '提示：今天是担当第一天，若符合她今晚的心境，可以优先考虑发一条有生活气息或暗藏一点反差的初星圈动态，也可以按角色真实状态决定。'
      : '提示：请结合她今天的体力、压力、课题和白天经历自然决定，不必每晚都发动态，也不必每晚都藏秘密。',
    '',
    '请只输出一个 JSON 对象，不要解释、不要写 <beat>：',
    '{',
    '  "activity": "今晚她实际做了什么（40~80字，具体有生活细节，第三人称）",',
    '  "visibility": "sns | line | secret | quiet",',
    '  "post": {',
    '    "time": "22:15（若为 sns 或 line 写发布时间，否则留空）",',
    '    "text": "若为 sns 或 line，用她的口吻写动态/私信正文（80字内）；secret 或 quiet 留空字符串",',
    '    "replyAuthor": "可选，若为 sns 可写 1 位同学名字（如 花海咲季/月村手毬/紫云清夏/仓本千奈/葛城莉莉娅/姬崎莉波/筱泽广/花海佑芽），不能写自己；否则留空",',
    '    "replyText": "可选，该同学的一句简短评论（40字内），否则留空",',
    '    "clueNote": "可选，仅当动态表面元气却藏有可疑反差时写一句制作人备忘（50字内）；单纯分享日常时留空"',
    '  },',
    '  "nextDayHint": "第二天早上制作人能从她气色/神态上看出的细微表现（28字内，不直接剧透秘密本身）",',
    '  "nextDayEffect": {',
    '    "stamina": "整数 -12 到 12（熬夜/打工/加练为负，早睡休息为正）",',
    '    "stress": "整数 -8 到 8（疲惫焦虑为正，放松舒缓为负）",',
    '    "Vo": "整数 0 到 8（仅当夜里私下练声时给少量成长，否则 0）",',
    '    "Da": "整数 0 到 8（仅当夜里私下练舞时给少量成长，否则 0）",',
    '    "Vi": "整数 0 到 8（仅当夜里私下练表情/仪态时给少量成长，否则 0）"',
    '  }',
    '}',
  ].filter(Boolean).join('\n');
}

function extractJsonObject(raw) {
  const source = String(raw || '').trim();
  if (!source) return null;
  const fenced = source.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1].trim() : source;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(body.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** 嵌在道别提示词末尾的紧凑指令：和道别同轮一次生成，减少一轮 API 请求并让道别台词与夜间行动自然呼应。 */
export function nightActivityTagPrompt(state = {}) {
  const day = Math.max(1, int(state?.day, 1));
  const idolId = text(state?.idolId, 20) || '藤田琴音';
  const idol = shortName(idolId);
  const level = bondLevel(state);
  const stamina = clamp(state?.stats?.stamina, 0, 100);
  const stress = clamp(state?.stats?.stress, 0, 100);
  const sns = normalizeSns(state?.sns);
  const recentNights = sns.nightLog
    .slice(-2)
    .map((entry) => `第${entry.day}日(${entry.visibility})：${entry.activity}`)
    .join('；');
  const issuesText = issueSummaryForNight(state);
  return [
    `【顺带推演${idol}今晚道别后的动向（合并输出，不要写进台词）】`,
    `当前状态：羁绊 Lv.${level} · 体力 ${stamina}/100 · 压力 ${stress}/100${recentNights ? ` · 前两晚：${recentNights}` : ''}`,
    issuesText ? `她心里的烦恼与课题：\n${issuesText}` : '',
    `请在全部正文/beat 之后另起一行输出 <night_activity>{JSON}</night_activity>，决定${idol}离开制作人后今晚「可能会做的事情」以及是否发初星圈（可以和刚才道别时说的话形成自然呼应或微妙反差）：`,
    `- visibility 选其一："sns"（单纯分享生活或带一点滤镜发初星圈）、${level >= 3 ? '"line"（羁绊 Lv.3+ 可抢先私信发给制作人）、' : ''}"secret"（偷偷做不想让制作人知道的事，不发动态，计入隐藏记忆并影响次日状态）、"quiet"（平淡早睡休息，不发动态）。`,
    '- 若选 "secret" 或 "quiet"，post.text 必须留空；不要每晚都发动态，也不要每晚都藏秘密。',
    '- 格式：<night_activity>{"activity":"今晚实际做了什么(40~80字)","visibility":"sns|line|secret|quiet","post":{"time":"22:15","text":"动态/私信正文(80字内，secret/quiet留空)","replyAuthor":"可选同学名(不能写自己)","replyText":"可选短评(40字内)","clueNote":"可选制作人备忘(仅暗藏反差时写)"},"nextDayHint":"明早制作人能看出的细微气色表现(28字内，不剧透秘密)","nextDayEffect":{"stamina":-12到12,"stress":-8到8,"Vo":0到8,"Da":0到8,"Vi":0到8}}</night_activity>',
  ].filter(Boolean).join('\n');
}

/** 从道别回复中剥离 <night_activity>...</night_activity> 并解析推演结果。 */
export function extractNightActivityTag(raw, state = {}) {
  const source = String(raw ?? '');
  const match = source.match(/<night_activity>([\s\S]*?)<\/night_activity>/i);
  const plan = match ? parseNightActivityReply(match[1], state) : null;
  const script = source
    .replace(NIGHT_TAG_RE, '')
    .replace(/<\/?night_activity[^>]*>/gi, '')
    .trim();
  return { plan, script };
}

/** 解析 AI 返回的夜间自由活动 JSON，做合法性校验与数值封顶。 */
export function parseNightActivityReply(raw, state = {}) {
  const parsed = extractJsonObject(raw);
  if (!parsed) return null;
  const activity = text(parsed.activity, 180);
  if (!activity) return null;
  const idolId = text(state?.idolId, 20) || '藤田琴音';
  const level = bondLevel(state);
  let visibility = NIGHT_VISIBILITIES.has(parsed.visibility) ? parsed.visibility : 'quiet';
  if (visibility === 'line' && level < 3) visibility = 'sns';

  const rawPost = parsed.post && typeof parsed.post === 'object' ? parsed.post : {};
  const postText = text(rawPost.text, 200);
  if ((visibility === 'sns' || visibility === 'line') && !postText) {
    visibility = 'quiet';
  }
  const replyAuthor = text(rawPost.replyAuthor, 20);
  const replyText = text(rawPost.replyText, 100);
  const replies = visibility === 'sns' && replyAuthor && replyText && replyAuthor !== idolId && replyAuthor !== shortName(idolId)
    ? [{ author: replyAuthor, text: replyText }]
    : [];

  return {
    activity,
    visibility,
    post: (visibility === 'sns' || visibility === 'line')
      ? {
          time: text(rawPost.time, 24) || '22:15',
          text: postText,
          replies,
          clueNote: visibility === 'sns' ? text(rawPost.clueNote, 100) : '',
        }
      : null,
    nextDayHint: text(parsed.nextDayHint, 80),
    nextDayEffect: normalizeNightEffect(parsed.nextDayEffect),
  };
}

/** 把夜间活动推演结果写入存档：若选择发动态/私信则同步入初星圈或私信队列。 */
export function recordNightActivity(state, plan, { source = 'ai' } = {}) {
  const day = Math.max(1, int(state?.day, 1));
  const idolId = text(state?.idolId, 20) || '藤田琴音';
  if (!plan?.activity || hasNightActivityForDay(state, day)) {
    return { state, entry: null, post: null, channel: '' };
  }
  const sns = normalizeSns(state?.sns);
  let post = null;
  let channel = '';
  const visibility = NIGHT_VISIBILITIES.has(plan.visibility) ? plan.visibility : 'quiet';
  if ((visibility === 'sns' || visibility === 'line') && plan.post?.text) {
    channel = visibility;
    post = normalizePost({
      id: `night_${source}_${day}`,
      day,
      time: plan.post.time || '22:15',
      author: idolId,
      kind: 'idol_night',
      channel,
      text: plan.post.text,
      replies: plan.post.replies || [],
      clueNote: channel === 'sns' ? (plan.post.clueNote || '') : '',
      issueId: '',
      note: channel === 'line' ? '私信抢先看' : (plan.post.clueNote ? '有点在意' : '担当动态'),
      liked: false,
      seen: channel === 'line',
    });
  }
  const entry = normalizeNightEntry({
    day,
    activity: plan.activity,
    visibility: post ? channel : (visibility === 'secret' ? 'secret' : 'quiet'),
    source,
    nextDayHint: plan.nextDayHint || '',
    nextDayEffect: plan.nextDayEffect,
    effectApplied: false,
    postId: post?.id || '',
  });
  const nextSns = {
    ...sns,
    posts: post ? [...sns.posts, post].slice(-POST_LIMIT) : sns.posts,
    nightLog: entry ? [...sns.nightLog, entry].slice(-NIGHT_LOG_LIMIT) : sns.nightLog,
  };
  return { state: { ...state, sns: nextSns }, entry, post, channel };
}

/** 跨日进入次日早上时，结算昨晚夜间活动对今天状态的影响（每天只结算一次）。 */
export function applyNightActivityToMorning(state, fromDay) {
  const targetDay = Math.max(1, int(fromDay, (int(state?.day, 2) - 1)));
  const sns = normalizeSns(state?.sns);
  const index = sns.nightLog.findIndex((entry) => entry.day === targetDay && !entry.effectApplied);
  if (index < 0) return { state, entry: null, effectsText: '' };
  const entry = sns.nightLog[index];
  const effect = normalizeNightEffect(entry.nextDayEffect);
  const stats = { ...(state?.stats || {}) };
  if (effect.stamina) stats.stamina = clamp((Number(stats.stamina) || 0) + effect.stamina, 0, 100);
  if (effect.stress) stats.stress = clamp((Number(stats.stress) || 0) + effect.stress, 0, 100);
  for (const attr of ['Vo', 'Da', 'Vi']) {
    if (effect[attr]) stats[attr] = Math.max(0, int(stats[attr], 0) + effect[attr]);
  }
  const nightLog = sns.nightLog.slice();
  nightLog[index] = { ...entry, effectApplied: true };
  return {
    state: { ...state, stats, sns: { ...sns, nightLog } },
    entry: nightLog[index],
    effectsText: formatNightEffect(effect),
  };
}

/** 次日晨间简报里的制作人观察（只露外在气色与状态变化，绝不剧透她藏着的秘密）。 */
export function morningNightObservation(state = {}) {
  const day = Math.max(1, int(state?.day, 1));
  if (day <= 1) return null;
  const sns = normalizeSns(state?.sns);
  const entry = [...sns.nightLog].reverse().find((item) => item.day === day - 1);
  if (!entry) return null;
  const effectsText = formatNightEffect(entry.nextDayEffect);
  if (!entry.nextDayHint && !effectsText) return null;
  return {
    hint: entry.nextDayHint,
    effectsText,
    visibility: entry.visibility,
  };
}

// ---------- 委托后的观众 / 粉丝评价 ----------

export function extractCommissionBuzz(raw) {
  const source = String(raw ?? '');
  const match = source.match(/<sns_buzz>([\s\S]*?)<\/sns_buzz>/i);
  const buzz = match ? text(match[1].replace(/<[^>]*>/g, ''), 120) : '';
  const script = source.replace(BUZZ_RE, '').replace(/<\/?sns_buzz[^>]*>/gi, '').trim();
  return { buzz, script };
}

export function fallbackCommissionBuzz(slot, tier, idolName = '藤田琴音') {
  const name = text(idolName, 20) || '新人偶像';
  const place = slot?.locationName || '活动现场';
  if (tier === 'perfect') return `今天在${place}路过看到初星学园的${name}！舞台超亮眼，笑起来太可爱了，已经粉上了✨`;
  if (tier === 'pass') return `在${place}偶遇了初星学园的${name}，很认真地在和观众互动，下次公演想去看看！`;
  if (tier === 'pass_low') return `今天在${place}看到了新人偶像${name}，虽然有点紧张但拼命撑到最后的样子还挺圈粉的。`;
  return `在${place}看到初星学园的新人${name}，现场出了点小状况但还是坚持完成了，下次加油呀。`;
}

const BUZZ_AUTHORS = Object.freeze(['天川街区路人', '初星舞台粉', '路过的观众', '现场打卡观众']);

export function appendCommissionBuzz(state, { slot, tier = 'pass', text: rawText = '' } = {}) {
  const day = Math.max(1, int(state?.day, 1));
  const idolId = text(state?.idolId, 20) || '藤田琴音';
  const body = text(rawText, 120) || fallbackCommissionBuzz(slot, tier, idolId);
  const sns = normalizeSns(state?.sns);
  const author = BUZZ_AUTHORS[stableHash(`${day}|${slot?.poolId || ''}|${idolId}`) % BUZZ_AUTHORS.length];
  const post = normalizePost({
    id: `buzz-${day}-${slot?.slotIndex ?? 0}-${sns.posts.length}`,
    day,
    time: `第 ${day} 日 · ${slot?.locationName || '商演现场'}`,
    author,
    kind: 'commission_buzz',
    channel: 'sns',
    text: body,
    replies: [],
    note: `委托反响 · ${text(slot?.title, 18) || '商演'}`,
    liked: false,
    seen: false,
  });
  const nextSns = { ...sns, posts: [...sns.posts, post].slice(-POST_LIMIT) };
  return { state: { ...state, sns: nextSns }, post };
}

// ---------- 手机展示、已读与点赞 ----------

/** 输出给小手机「初星圈」的帖子列表（最新的在前）。 */
export function snsPhonePosts(state = {}) {
  const day = Math.max(1, int(state?.day, 1));
  const sns = normalizeSns(state?.sns);
  return sns.posts
    .filter((post) => post.channel === 'sns')
    .slice(-12)
    .reverse()
    .map((post) => ({
      key: `sns:${post.id}`,
      id: post.id,
      author: post.author,
      time: post.day === day ? `今天 ${post.time}` : post.day === day - 1 ? `昨天 ${post.time}` : `第 ${post.day} 日`,
      text: post.text,
      replies: post.replies,
      note: post.note,
      clueNote: post.clueNote,
      liked: post.liked,
      canLike: true,
      kind: post.kind,
    }));
}

export function snsFeedKeys(state = {}) {
  return snsPhonePosts(state).map((post) => post.key);
}

/** 打开初星圈后把对应的动态标成已看，次日对话即可引用。 */
export function markSnsSeen(state, keys = []) {
  const ids = new Set((Array.isArray(keys) ? keys : [])
    .map((key) => String(key || ''))
    .filter((key) => key.startsWith('sns:'))
    .map((key) => key.slice(4)));
  if (!ids.size) return state;
  const sns = normalizeSns(state?.sns);
  let changed = false;
  const posts = sns.posts.map((post) => {
    if (!ids.has(post.id) || post.seen) return post;
    changed = true;
    return { ...post, seen: true };
  });
  return changed ? { ...state, sns: { ...sns, posts } } : state;
}

/** 点赞一条初星圈动态：每天首次点赞担当的动态，好感 +1。 */
export function toggleSnsLike(state, postId) {
  const id = text(postId, 60);
  if (!id) return { state, post: null, liked: false, trustDelta: 0 };
  const sns = normalizeSns(state?.sns);
  const index = sns.posts.findIndex((post) => post.id === id);
  if (index < 0) return { state, post: null, liked: false, trustDelta: 0 };
  const target = sns.posts[index];
  const liked = !target.liked;
  const posts = sns.posts.slice();
  posts[index] = { ...target, liked, seen: true };
  const dayKey = String(Math.max(1, int(state?.day, 1)));
  let trustDelta = 0;
  const likedDays = { ...sns.likedDays };
  if (liked && target.kind === 'idol_night' && !likedDays[dayKey]) {
    likedDays[dayKey] = true;
    trustDelta = 1;
  }
  const nextStats = trustDelta
    ? { ...(state?.stats || {}), trust: Math.min(100, Math.max(0, int(state?.stats?.trust, 0) + trustDelta)) }
    : state?.stats;
  return {
    state: { ...state, stats: nextStats, sns: { ...sns, posts, likedDays } },
    post: posts[index],
    liked,
    trustDelta,
  };
}

// ---------- 次日对话 / 早安问候上下文 ----------

/** 把制作人看过或点赞的初星圈动态、担当昨晚私下活动（含秘密记忆）及委托好评注入 AI 上下文。 */
export function snsPromptLine(state = {}) {
  const day = Math.max(1, int(state?.day, 1));
  const idol = shortName(state?.idolId);
  const sns = normalizeSns(state?.sns);
  const lines = [];
  const nightEntry = [...sns.nightLog]
    .reverse()
    .find((entry) => entry.day === day - 1 || entry.day === day);
  const idolPost = [...sns.posts]
    .reverse()
    .find((post) => post.kind === 'idol_night' && (post.day === day - 1 || post.day === day) && (post.seen || post.liked || post.channel === 'line'));

  if (nightEntry) {
    const when = nightEntry.day === day ? '今晚' : '昨晚';
    const effectNote = formatNightEffect(nightEntry.nextDayEffect);
    if (nightEntry.visibility === 'secret') {
      lines.push(`【${when}${idol}私下做的事（制作人并不知道，不要直接自曝）】${when}离开制作人后，${idol}${nightEntry.activity}${nightEntry.nextDayHint ? `。今天的外在状态表现：${nightEntry.nextDayHint}` : ''}${effectNote ? `（状态影响：${effectNote}）` : ''}。制作人目前不知情；若制作人注意到她的异样并追问，她会按性格先掩饰、嘴硬或犹豫是否说出口。`);
    } else if (nightEntry.visibility === 'quiet') {
      lines.push(`【${when}的夜间休息】${idol}${when}没有发初星圈，${nightEntry.activity}${nightEntry.nextDayHint ? `。今天的状态：${nightEntry.nextDayHint}` : ''}。`);
    } else {
      lines.push(`【${when}${idol}的夜间去向】${idol}${when}${nightEntry.activity}${nightEntry.nextDayHint ? `（今日状态：${nightEntry.nextDayHint}）` : ''}。`);
    }
  }

  const todayMilestone = milestoneOnDay(day);
  const todayMilestoneDone = Boolean(todayMilestone && normalizeCalendar(state?.calendar).records[todayMilestone.id]);
  if (idolPost) {
    const when = idolPost.day === day ? '今晚' : '昨晚';
    const dayTag = idolPost.day < day ? `（第 ${idolPost.day} 日夜里）` : '';
    const timeGuard = idolPost.day < day
      ? (todayMilestoneDone
        ? `（注意：这是昨晚发的，今天第 ${day} 日的${todayMilestone.label}已经结束，不要把${todayMilestone.label}说成还没考或「明天」）`
        : `（昨晚口吻里的「明天」指今天第 ${day} 日）`)
      : '';
    if (idolPost.channel === 'line') {
      lines.push(`【${when}的私信分享】${idol}${when}${dayTag}在发初星圈前先把心声发给了制作人：「${idolPost.text}」${timeGuard}见面时可以自然接上。`);
    } else {
      const reaction = idolPost.liked ? '制作人点了赞' : '制作人看到了';
      const clueHint = (idolPost.issueId || idolPost.clueNote)
        ? '动态表面元气但藏着破绽；如果制作人主动追问其中的时间或细节反差，她会先一愣、有点被看穿的慌张或试图找借口岔开。'
        : '可以自然提起，不必每句都说。';
      lines.push(`【初星圈动态】${idol}${when}${dayTag}（${idolPost.time}）发了一条初星圈：「${idolPost.text}」（${reaction}）。${timeGuard}${clueHint}`);
    }
  }
  const buzz = [...sns.posts]
    .reverse()
    .find((post) => post.kind === 'commission_buzz' && (post.day === day - 1 || post.day === day));
  if (buzz) {
    lines.push(`【初星圈观众评价】有路人在初星圈发帖夸了${idol}的商演表现：「${buzz.text}」聊到工作时可以自然带过。`);
  }
  return lines.join('\n');
}
