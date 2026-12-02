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
  return name === '藤田琴音' ? '琴音' : name || '担当';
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
    const lineIndex = stableHash(`${key}|bond-line`) % HIGH_BOND_LINES.length;
    const growth = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day).at(-1);
    const body = growth && day % 3 === 0
      ? `制作人，今天练的「${growth.title}」我回宿舍又偷偷试了一遍，感觉更稳了！还没发初星圈，先告诉你～晚安！`
      : HIGH_BOND_LINES[lineIndex];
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
  if (!chosen && idolId === '藤田琴音' && issuePackFor(idolId).length) {
    const issues = normalizeIssues(state?.issues, idolId);
    const candidates = KOTONE_ISSUE_POSTS.filter((entry) => {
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
