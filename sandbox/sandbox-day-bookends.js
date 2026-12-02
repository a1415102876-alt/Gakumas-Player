/**
 * 每日的开头和结尾：早上担当接着前面的剧情打个招呼，夜里结束一天时向制作人道别。
 *
 * - 道别：玩家主动结束一天时演一小段；时间走到 24:00 自动进入第二天时，改成一条晚安 LINE。
 *   担当不在身边时也发 LINE。道别里她说的话会记下来，第二天早上的问候可以接上。
 * - 问候：新的一天记忆写好以后生成，等玩家回到家教室、没有别的演出时再播。不在身边就发 LINE。
 * - 只写一两句：AI 写 1 到 3 个 beat；没写成用模板台词。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
import { STAGE_MILESTONES, calendarPromptLine, milestoneOnDay, normalizeCalendar } from './sandbox-calendar.js?v=20261202-calendar-time-v1';
import { incidentLog, incidentPromptLine } from './sandbox-incidents.js?v=20261202-calendar-time-v1';
import { buildIssuePrompt } from './sandbox-issues.js?v=20261202-calendar-time-v1';
import { STEP_LABELS, growthContextLine, normalizeGrowth } from './sandbox-growth.js?v=20261129-bond-v1';
import { bondContextLine } from './sandbox-bond.js?v=20261129-bond-v2';
import { shopContextLine } from './sandbox-shop.js?v=20261202-all-outfits-v1';
import { hasNightActivityForDay, nightActivityTagPrompt, snsPromptLine } from './sandbox-sns.js?v=20261202-calendar-time-v1';
import { beatRules } from './sandbox-outing.js?v=20261125-calendar-v1';

function text(value, max = 200) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function int(value, fallback = 0) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

function escapeBeat(value) {
  return String(value ?? '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
}

function shortName(idolId) {
  const name = text(idolId, 20);
  return name === '藤田琴音' ? '琴音' : name || '担当';
}

// ---------- 存档 ----------

/** state.bookends 的标准形状。 */
export function normalizeBookends(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    greetDay: Math.max(0, int(source.greetDay, 0)),
    greeted: Boolean(source.greeted),
    greetingText: text(source.greetingText, 160),
    farewellDay: Math.max(0, int(source.farewellDay, 0)),
    farewellText: text(source.farewellText, 160),
  };
}

function withBookends(state, patch) {
  return { ...state, bookends: { ...normalizeBookends(state?.bookends), ...patch } };
}

export function farewellDone(state, day = state?.day) {
  return normalizeBookends(state?.bookends).farewellDay === int(day, 0);
}

export function markFarewell(state, day, said = '') {
  return withBookends(state, { farewellDay: int(day, 0), farewellText: text(said, 160) });
}

/** 新的一天开始：等着播早上的问候。 */
export function markGreetingPending(state, day = state?.day) {
  return withBookends(state, { greetDay: int(day, 0), greeted: false, greetingText: '' });
}

export function markGreeted(state, day, said = '') {
  return withBookends(state, { greetDay: int(day, 0), greeted: true, greetingText: text(said, 160) });
}

export function greetingPending(state) {
  const bookends = normalizeBookends(state?.bookends);
  return bookends.greetDay > 1 && bookends.greetDay === int(state?.day, 0) && !bookends.greeted;
}

// ---------- 那一天发生了什么 ----------

/** 某一天值得一提的事：行动、训练成长、碰上的事件、日程。 */
export function dayHighlights(state, day = state?.day) {
  const target = int(day, 0);
  const lines = [];
  const slotLog = state?.slotDay?.day === target && Array.isArray(state.slotDay.log) ? state.slotDay.log : [];
  const timeline = Array.isArray(state?.dailyTimeline) ? state.dailyTimeline : [];
  const actions = (slotLog.length ? slotLog.map((row) => row.label) : timeline.map((row) => row.label || row.kind)).map((label) => text(label, 30)).filter(Boolean);
  if (actions.length) lines.push(`做过的事：${actions.join('、')}`);
  const growth = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === target);
  for (const entry of growth) lines.push(`${entry.attribute}${entry.kind === 'lesson' ? '公开课' : '训练'}${STEP_LABELS[entry.step]}「${entry.title}」：${entry.note}`);
  for (const row of incidentLog(state, target)) {
    if (!row.title || row.channel === 'condition') continue;
    lines.push(`${row.channelLabel ? `${row.channelLabel}：` : ''}${row.title}${row.outcome ? `（${row.outcome}）` : ''}`);
  }
  const milestone = milestoneOnDay(target);
  if (milestone) {
    const record = normalizeCalendar(state?.calendar).records[milestone.id];
    if (record) lines.push(`第 ${target} 日完成了${milestone.label}（${record.missed ? '缺席' : record.rankLabel}）`);
    else lines.push(`今天是${milestone.label}`);
  }
  return lines;
}

function memoryOf(state, day) {
  const memories = Array.isArray(state?.dayMemories) ? state.dayMemories : [];
  return text(memories.find((item) => item.day === int(day, 0))?.text, 400);
}

function sharedContext(state) {
  return [
    bondContextLine(state),
    shopContextLine(state),
    calendarPromptLine(state),
    buildIssuePrompt(state, { present: false }),
  ].filter(Boolean).join('\n');
}

// ---------- 道别 ----------

function farewellFacts(state, day) {
  const idol = shortName(state?.idolId);
  const highlights = dayHighlights(state, day);
  return [
    highlights.length ? `【第 ${day} 日发生的事】${highlights.join('；')}。` : `【第 ${day} 日】今天没什么特别的安排。`,
    growthContextLine(state),
    sharedContext(state),
    `挑今天里${idol}最在意的一件具体的事说一句（练习里的一个瞬间、碰上的事、和制作人的一句话都行），不要把一天从头总结一遍。`,
  ].filter(Boolean).join('\n');
}

/** 当面道别的小戏（默认同时附带 <night_activity> 推演，一次请求完成道别与今晚动向）。 */
export function buildFarewellPrompt(state, { background = '', locationLabel = '', scenes = [], includeNightActivity = true } = {}) {
  const idol = shortName(state?.idolId);
  const day = int(state?.day, 1);
  const withNight = Boolean(includeNightActivity) && !hasNightActivityForDay(state, day);
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒里第 ${day} 日结束时的道别。夜里，${idol}要回宿舍了，临走前向制作人道别。${locationLabel ? `地点：${locationLabel}。` : ''}`,
    farewellFacts(state, day),
    `在场的偶像（只有这些人能开口）：${state.idolId}（担当）。制作人也在场。`,
    withNight
      ? `【这一段】写 1 到 3 个 <beat>，主要是${idol}开口（可以加一句旁白或制作人的一句回应）：说一件今天的具体的事，再说晚安；可以带一点对明天的期待、撒娇或者嘴硬，按她的性格来。不要写数值，不要输出 <choice>。`
      : `【这一段】写 1 到 3 个 <beat>，主要是${idol}开口（可以加一句旁白或制作人的一句回应）：说一件今天的具体的事，再说晚安；可以带一点对明天的期待、撒娇或者嘴硬，按她的性格来。不要写数值，不要输出 <choice> 或任何标记。`,
    beatRules(background, state.idolId, scenes),
    withNight ? nightActivityTagPrompt(state) : '',
  ].filter(Boolean).join('\n');
}

/** 不在身边或者睡前才想起来：发一条晚安 LINE。includeNightActivity=true 时末尾附带 <night_activity>。 */
export function buildFarewellLinePrompt(state, day = state?.day, { includeNightActivity = false } = {}) {
  const idol = shortName(state?.idolId);
  const targetDay = int(day, 1);
  const withNight = Boolean(includeNightActivity) && !hasNightActivityForDay(state, targetDay);
  return [
    `你在扮演${state.idolId}，第 ${targetDay} 日夜里睡前给制作人发一条 LINE 道晚安。`,
    farewellFacts(state, targetDay),
    withNight
      ? `先输出这条 LINE 的正文（一到两句，口语，像${idol}平时发消息的样子，可以带一个表情符号，不要加引号或名字），然后另起一行按下面要求附加 <night_activity>。`
      : `只输出这条 LINE 的正文：一到两句，口语，像${idol}平时发消息的样子，可以带一个表情符号。不要加引号、名字、说明或任何标签。`,
    withNight ? nightActivityTagPrompt(state) : '',
  ].filter(Boolean).join('\n');
}

export function farewellFallback(state, day = state?.day) {
  const growth = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === int(day, 0)).at(-1);
  if (growth) {
    return {
      zh: `今天辛苦啦，制作人。「${growth.title}」的感觉，我睡前还要再想一遍……明天也要一起加油哦，晚安！`,
      ja: 'お疲れ様でした、プロデューサー。今日の練習の感覚、寝る前にもう一回思い出しておきます……明日も一緒に頑張りましょうね、おやすみなさい！',
    };
  }
  return {
    zh: '今天辛苦啦，制作人。明天也请多指教……晚安！',
    ja: 'お疲れ様でした、プロデューサー。明日もよろしくお願いします……おやすみなさい！',
  };
}

// ---------- 问候 ----------

function greetingFacts(state) {
  const idol = shortName(state?.idolId);
  const day = int(state?.day, 1);
  const bookends = normalizeBookends(state?.bookends);
  const yesterday = memoryOf(state, day - 1);
  const highlights = dayHighlights(state, day - 1);
  return [
    yesterday ? `【昨天（第 ${day - 1} 日）】${yesterday}` : (highlights.length ? `【昨天（第 ${day - 1} 日）】${highlights.join('；')}。` : ''),
    bookends.farewellDay === day - 1 && bookends.farewellText ? `【昨晚分别时】${idol}说：「${bookends.farewellText}」` : '',
    incidentPromptLine(state),
    snsPromptLine(state),
    growthContextLine(state),
    sharedContext(state),
    `问候要接上前面的剧情：比如昨天练的东西、昨晚说过的话、昨晚的 LINE、今天的状况或者快到的日程，挑一个最自然的说，不要全都提。`,
  ].filter(Boolean).join('\n');
}

/** 早上见面时的问候。 */
export function buildGreetingPrompt(state, { background = '', locationLabel = '', scenes = [] } = {}) {
  const idol = shortName(state?.idolId);
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒里第 ${int(state?.day, 1)} 日早上的问候。${idol}一早见到制作人，先打个招呼。${locationLabel ? `地点：${locationLabel}。` : ''}`,
    greetingFacts(state),
    `在场的偶像（只有这些人能开口）：${state.idolId}（担当）。制作人也在场。`,
    `【这一段】写 1 到 3 个 <beat>，主要是${idol}开口（可以加一句旁白）：一句早上的问候，自然接上前面的事，像她平时会说的话。不要长篇，不要让制作人做选择，不要写数值，不要输出 <choice> 或任何标记。`,
    beatRules(background, state.idolId, scenes),
  ].filter(Boolean).join('\n');
}

/** 早上不在身边：发一条早安 LINE。 */
export function buildGreetingLinePrompt(state) {
  const idol = shortName(state?.idolId);
  return [
    `你在扮演${state.idolId}，第 ${int(state?.day, 1)} 日早上给制作人发一条 LINE 道早安。`,
    greetingFacts(state),
    `只输出这条 LINE 的正文：一到两句，口语，像${idol}平时发消息的样子，可以带一个表情符号。不要加引号、名字、说明或任何标签。`,
  ].filter(Boolean).join('\n');
}

export function greetingFallback(state) {
  const day = int(state?.day, 1);
  const records = normalizeCalendar(state?.calendar).records;
  const milestone = STAGE_MILESTONES.find((item) => !records[item.id] && item.day >= day && item.day - day <= 2) || null;
  if (milestone) {
    const left = milestone.day - day;
    return {
      zh: left === 0 ? `早上好，制作人！今天就是${milestone.label}了……没问题的，我练了那么多！` : `早上好，制作人！离${milestone.label}还有 ${left} 天……今天也要好好练！`,
      ja: left === 0 ? 'おはようございます、プロデューサー！ ついに本番の日ですね……大丈夫、いっぱい練習しましたから！' : 'おはようございます、プロデューサー！ 本番まであと少し……今日もしっかり練習しましょう！',
    };
  }
  const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
  if (last) {
    return {
      zh: `早上好，制作人！昨天练的「${last.title}」，我睡前又在脑子里过了一遍～今天也拜托啦！`,
      ja: 'おはようございます、プロデューサー！ 昨日の練習、寝る前に頭の中でおさらいしたんです～ 今日もよろしくお願いします！',
    };
  }
  return { zh: '早上好，制作人！今天也请多指教！', ja: 'おはようございます、プロデューサー！ 今日もよろしくお願いします！' };
}

// ---------- 共用 ----------

/** 模板台词变成一个 beat。 */
export function bookendFallbackScene(state, line, { background = '' } = {}) {
  return `<beat speaker="${escapeBeat(state?.idolId)}" cue="说话" face="高兴" look="camera" position="center" background="${escapeBeat(background)}" shot="medium"><display lang="zh">${escapeBeat(line?.zh)}</display><tts lang="ja">${escapeBeat(line?.ja || '')}</tts></beat>`;
}

/** 剧本里担当说的话（记下来给第二天用）。 */
export function spokenText(script, idolId) {
  const lines = [];
  const pattern = /<beat\b([^>]*)>([\s\S]*?)<\/beat>/gi;
  let match;
  while ((match = pattern.exec(String(script || '')))) {
    const speaker = (match[1].match(/speaker="([^"]*)"/) || [])[1] || '';
    if (speaker !== idolId && !(idolId === '藤田琴音' && /^(kotone|琴音)$/i.test(speaker))) continue;
    const display = (match[2].match(/<display[^>]*>([\s\S]*?)<\/display>/i) || [])[1] || '';
    const clean = text(display.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"'), 160);
    if (clean) lines.push(clean);
  }
  return text(lines.join(' '), 160);
}

/** LINE 回复只留正文。 */
export function cleanLineText(raw, fallback = '') {
  const stripped = String(raw ?? '').replace(/<night_activity>[\s\S]*?<\/night_activity>/gi, '');
  const clean = text(stripped.replace(/<[^>]*>/g, '').replace(/^["“「『]+|["”」』]+$/g, ''), 160);
  return clean || text(fallback, 160);
}
