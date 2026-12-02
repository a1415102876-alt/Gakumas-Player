/**
 * 育成日历：第一阶段用 10 天，目标是担当的初次公演。
 * 第 6 日上午是期中考试，第 10 日傍晚是初次公演，其余时段自由安排。
 * 第 5、8 日是休息日：不分时段，10:00–20:00 按小时推进（每轮对话一小时），和担当一起休养、约会。
 *
 * 考试和公演的结果按能力成长（三项能力比开始时多了多少）结算，结果先定好，
 * 再让 AI 照着结果写演出。本模块只放纯函数，不碰 DOM。
 */
import { producePresetFor, produceMeters } from './sandbox-produce-stats.js?v=20261116-idol-episodes-v1';
import { beatRules } from './sandbox-outing.js?v=20261125-calendar-v1';

export const PRODUCE_STAGE = Object.freeze({
  id: 'stage1',
  label: '第一阶段',
  goal: '初次公演',
  length: 10,
});

/** 日历上的日期：第 1 日是 4 月 10 日（星期四）。4 月 1 日是星期二。 */
export const CALENDAR_MONTH = Object.freeze({
  month: 4,
  name: 'APRIL',
  days: 30,
  firstWeekday: 2,
  startDate: 10,
});

const RANKS = Object.freeze(['S', 'A', 'B', 'C']);

/** 休息日：这两天不分时段。 */
export const REST_DAYS = Object.freeze([5, 8]);

export function isRestDay(day) {
  return REST_DAYS.includes(Math.round(Number(day)));
}

function shortName(idolId) {
  const name = text(idolId, 20);
  return name === '藤田琴音' ? '琴音' : name || '担当';
}

/** 休息日写进 AI 上下文的强调：今天是休养和约会。不是休息日返回空字符串。 */
export function restDayPromptLine(state = {}) {
  if (!isRestDay(state.day)) return '';
  const idol = shortName(state.idolId);
  return [
    `【今天是休息日】第 ${Math.round(Number(state.day))} 日没有课程、训练和日程安排。`,
    `今天的行动是制作人和${idol}一起休养、约会：让身体和心情放松下来，可以一起散步、逛街、吃好吃的、看看风景、聊聊彼此的事。`,
    `剧情以两人轻松、亲近的相处为主，像一次约会那样写。不要安排训练、练习、考试准备或工作，${idol}也不会主动去练习；提到考试或公演时，也只是轻轻带过，今天先好好休息。`,
  ].join('');
}

export const STAGE_MILESTONES = Object.freeze([
  Object.freeze({
    id: 'exam',
    day: 6,
    slotIndex: 0,
    label: '期中考试',
    short: '期中考试',
    locationId: 'hall_waiting',
    hint: '在大堂舞台上接受歌唱、舞蹈和表现力的审查',
    // 能力成长合计达到多少算哪一档
    thresholds: Object.freeze({ S: 600, A: 350, B: 150 }),
    rankLabels: Object.freeze({ S: '出色', A: '良好', B: '合格', C: '不合格' }),
    rewards: Object.freeze({ S: { coins: 300, fame: 6 }, A: { coins: 200, fame: 4 }, B: { coins: 100, fame: 2 }, C: { coins: 0, fame: 0 } }),
  }),
  Object.freeze({
    id: 'debut',
    day: 10,
    slotIndex: 3,
    label: '初次公演',
    short: '初次公演',
    locationId: 'hall_waiting',
    offstageLocationId: 'hall_offstage',
    hint: '先在候场室加油打气，再到舞台后台准备入场完成初次公演 3D Live',
    thresholds: Object.freeze({ S: 1100, A: 650, B: 300 }),
    rankLabels: Object.freeze({ S: '大成功', A: '成功', B: '顺利完成', C: '留下遗憾' }),
    rewards: Object.freeze({
      S: { coins: 600, fame: 30, trust: 20 },
      A: { coins: 400, fame: 20, trust: 20 },
      B: { coins: 250, fame: 10, trust: 20 },
      C: { coins: 100, fame: 5, trust: 0 },
    }),
  }),
]);

export const DEBUT_SUCCESS_TRUST_BONUS = 20;

export const DEBUT_LIVE_SONGS = Object.freeze({
  fktn: Object.freeze({ folder: 'fktn-001', title: '世界一可愛い私' }),
  hski: Object.freeze({ folder: 'hski-001', title: 'Fighting My Way' }),
  ttmr: Object.freeze({ folder: 'ttmr-001', title: 'Luna say maybe' }),
  kllj: Object.freeze({ folder: 'kllj-001', title: '白線' }),
  ssmk: Object.freeze({ folder: 'ssmk-001', title: 'Tame-Lie-One-Step' }),
  amao: Object.freeze({ folder: 'amao-001', title: 'Fluorite' }),
  atbm: Object.freeze({ folder: 'atbm-001', title: '理論武装して' }),
  hmsz: Object.freeze({ folder: 'hmsz-001', title: 'ツキノカメ' }),
  hrnm: Object.freeze({ folder: 'hrnm-001', title: 'clumsy trick' }),
  hume: Object.freeze({ folder: 'hume-001', title: 'The Rolling Riceball' }),
  jsna: Object.freeze({ folder: 'jsna-001', title: '小さな野望' }),
  kcna: Object.freeze({ folder: 'kcna-001', title: 'Wonder Scale' }),
  shro: Object.freeze({ folder: 'shro-001', title: '光景' }),
  hkne: Object.freeze({ folder: 'hkne-001', title: '初次公演 Live' }),
});

export const DEBUT_CHEER_CHOICES = Object.freeze([
  '放轻松，你这些天练过的东西都已经刻在身体里了。',
  '去尽情享受舞台吧，我会一直在台下看着你。',
  '抬头挺胸走上去——今天舞台上最耀眼的人就是你！',
]);

export function isDebutSuccess(record) {
  return Boolean(record && record.id === 'debut' && !record.missed && record.rank !== 'C');
}

/** 构造第 10 天初次公演 3D Live 舞台的嵌入式播放器地址；沿用偶像当前穿着的服装。 */
export function debutLiveLaunchSpec(idolKey, costume = 'Default') {
  const id = String(idolKey || '').trim().toLowerCase();
  const entry = DEBUT_LIVE_SONGS[id];
  if (!entry) return null;
  const cleanCostume = String(costume || 'Default').trim().replace(/^outfit:/i, '') || 'Default';
  const dataPath = `https://pub-2e2f5c45d3714278ab051f56652e15a6.r2.dev/gakumas-live/${entry.folder}/`;
  const url = `./gakumas-live-player.html?data=${encodeURIComponent(dataPath)}&costume=${encodeURIComponent(cleanCostume)}&embed=1&autoplay=1`;
  return {
    idolKey: id,
    folder: entry.folder,
    title: entry.title,
    costume: cleanCostume,
    dataPath,
    url,
  };
}

/** 期中考试的结果会给初次公演加分。 */
const EXAM_BONUS = Object.freeze({ S: 120, A: 60, B: 20, C: 0 });
const TRUST_BONUS_PER_POINT = 3;
const QUEST_BONUS = 100;
/** 每解决一个偶像课题，初次公演加多少分。 */
const ISSUE_BONUS = 60;

const STAT_NAMES = Object.freeze({ Vo: '歌唱', Da: '舞蹈', Vi: '表现力' });

function text(value, max = 200) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function escapeBeat(value) {
  return String(value ?? '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
}

export function milestoneById(id) {
  return STAGE_MILESTONES.find((item) => item.id === id) || null;
}

/** 这一天、这个时段有没有固定日程。 */
export function milestoneAt(day, slotIndex) {
  const value = Math.round(Number(day));
  const slot = Math.round(Number(slotIndex));
  return STAGE_MILESTONES.find((item) => item.day === value && item.slotIndex === slot) || null;
}

export function milestoneOnDay(day) {
  const value = Math.round(Number(day));
  return STAGE_MILESTONES.find((item) => item.day === value) || null;
}

function normalizeRecord(raw, milestone) {
  if (!raw || typeof raw !== 'object') return null;
  const rank = RANKS.includes(raw.rank) ? raw.rank : 'C';
  return {
    id: milestone.id,
    day: milestone.day,
    rank,
    rankLabel: milestone.rankLabels[rank],
    score: Math.max(0, Math.round(Number(raw.score) || 0)),
    gain: Math.max(0, Math.round(Number(raw.gain) || 0)),
    best: STAT_NAMES[raw.best] ? raw.best : '',
    weak: STAT_NAMES[raw.weak] ? raw.weak : '',
    missed: raw.missed === true,
    rewards: {
      coins: Math.max(0, Math.round(Number(raw.rewards?.coins) || 0)),
      fame: Math.max(0, Math.round(Number(raw.rewards?.fame) || 0)),
      trust: Math.max(0, Math.round(Number(raw.rewards?.trust) || 0)),
    },
    ...(raw.breakdown && typeof raw.breakdown === 'object' ? {
      breakdown: {
        gain: Math.max(0, Math.round(Number(raw.breakdown.gain) || 0)),
        examBonus: Math.max(0, Math.round(Number(raw.breakdown.examBonus) || 0)),
        trustBonus: Math.max(0, Math.round(Number(raw.breakdown.trustBonus) || 0)),
        questBonus: Math.max(0, Math.round(Number(raw.breakdown.questBonus) || 0)),
        issueBonus: Math.max(0, Math.round(Number(raw.breakdown.issueBonus) || 0)),
        bondBonus: Math.max(0, Math.round(Number(raw.breakdown.bondBonus) || 0)),
      },
    } : {}),
  };
}

export function normalizeCalendar(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const records = {};
  for (const milestone of STAGE_MILESTONES) {
    const record = normalizeRecord(source.records?.[milestone.id], milestone);
    if (record) records[milestone.id] = record;
  }
  return { stage: PRODUCE_STAGE.id, records };
}

/** 三项能力比开始时多了多少（按上限截过）。 */
export function produceGain(idolId, stats = {}) {
  const preset = producePresetFor(idolId);
  return produceMeters(idolId, stats).reduce((sum, meter) => sum + Math.max(0, meter.value - preset[meter.key]), 0);
}

function strongestAndWeakest(idolId, stats = {}) {
  const meters = produceMeters(idolId, stats);
  const ratio = (meter) => meter.value / (meter.cap || 1);
  const sorted = [...meters].sort((a, b) => ratio(b) - ratio(a));
  return { best: sorted[0].key, weak: sorted.at(-1).key };
}

function rankFor(score, thresholds) {
  return RANKS.find((rank) => rank !== 'C' && score >= thresholds[rank]) || 'C';
}

/** 结算考试或公演。返回的结果还没写进存档。 */
export function evaluateMilestone(id, state = {}, { questReady = false, resolvedIssues = 0, bondBonus = 0 } = {}) {
  const milestone = milestoneById(id);
  if (!milestone) return null;
  const stats = state.stats || {};
  const gain = produceGain(state.idolId, stats);
  let score = gain;
  let breakdown = null;
  if (milestone.id === 'debut') {
    const exam = normalizeCalendar(state.calendar).records.exam;
    const examBonus = EXAM_BONUS[exam?.rank || 'C'];
    const trustBonus = Math.max(0, Math.round(Number(stats.trust) || 0)) * TRUST_BONUS_PER_POINT;
    const questBonus = questReady ? QUEST_BONUS : 0;
    const issueBonus = Math.max(0, Math.round(Number(resolvedIssues) || 0)) * ISSUE_BONUS;
    // 羁绊等级带来的加分（sandbox-bond.js 的 debut perk）。
    const debutBondBonus = Math.max(0, Math.round(Number(bondBonus) || 0));
    score = gain + examBonus + trustBonus + questBonus + issueBonus + debutBondBonus;
    breakdown = { gain, examBonus, trustBonus, questBonus, issueBonus, bondBonus: debutBondBonus };
  }
  const rank = rankFor(score, milestone.thresholds);
  return normalizeRecord({
    rank,
    score,
    gain,
    ...strongestAndWeakest(state.idolId, stats),
    rewards: milestone.rewards[rank],
    ...(breakdown ? { breakdown } : {}),
  }, milestone);
}

/**
 * 把结果写进存档并发奖励。已经有结果时什么都不改（重播演出不会重复发奖励）。
 * 初次公演成功时直接发放好感 +20（上升一个台阶），由调用方决定跳过常规上限截断。
 * 返回 { state, record, fresh, trustBefore, trustAfter, trustGain }。
 */
export function recordMilestone(state, result) {
  const calendar = normalizeCalendar(state?.calendar);
  const existing = result ? calendar.records[result.id] : null;
  const trustBefore = Math.max(0, Math.min(100, Math.round(Number(state?.stats?.trust) || 0)));
  if (!result || existing) {
    return { state, record: existing || null, fresh: false, trustBefore, trustAfter: trustBefore, trustGain: 0 };
  }
  const wallet = state.wallet || {};
  const trustBonus = Math.max(0, Math.round(Number(result.rewards?.trust) || 0));
  const trustAfter = Math.max(0, Math.min(100, trustBefore + trustBonus));
  const stats = state.stats || {};
  return {
    state: {
      ...state,
      calendar: { ...calendar, records: { ...calendar.records, [result.id]: result } },
      stats: trustBonus > 0 ? { ...stats, trust: trustAfter } : stats,
      wallet: {
        ...wallet,
        coins: (Number(wallet.coins) || 0) + result.rewards.coins,
        fame: (Number(wallet.fame) || 0) + result.rewards.fame,
      },
    },
    record: result,
    fresh: true,
    trustBefore,
    trustAfter,
    trustGain: trustAfter - trustBefore,
  };
}

/** 一天结束时，这天及以前没参加的日程记成缺席。 */
export function closeCalendarDay(state, endingDay) {
  const calendar = normalizeCalendar(state?.calendar);
  const records = { ...calendar.records };
  let changed = false;
  for (const milestone of STAGE_MILESTONES) {
    if (milestone.day > endingDay || records[milestone.id]) continue;
    records[milestone.id] = normalizeRecord({ rank: 'C', missed: true, rewards: { coins: 0, fame: 0, trust: 0 } }, milestone);
    changed = true;
  }
  return changed ? { ...state, calendar: { ...calendar, records } } : state;
}

export function formatMilestoneRewards(record) {
  if (!record) return '';
  const parts = [];
  if (record.rewards.coins) parts.push(`初星币 +${record.rewards.coins}`);
  if (record.rewards.fame) parts.push(`知名度 +${record.rewards.fame}`);
  if (record.rewards.trust) parts.push(`好感度 +${record.rewards.trust}`);
  return parts.join('、');
}

function dateOfDay(day) {
  return CALENDAR_MONTH.startDate + day - 1;
}

/** 日历面板要画的东西。 */
export function calendarView(state = {}) {
  const today = Math.max(1, Math.round(Number(state.day) || 1));
  const calendar = normalizeCalendar(state.calendar);
  const cells = [];
  for (let i = 0; i < CALENDAR_MONTH.firstWeekday; i += 1) cells.push({ blank: true });
  for (let date = 1; date <= CALENDAR_MONTH.days; date += 1) {
    const day = date - CALENDAR_MONTH.startDate + 1;
    const inStage = day >= 1 && day <= PRODUCE_STAGE.length;
    const milestone = day >= 1 ? milestoneOnDay(day) : null;
    cells.push({
      date,
      weekday: (CALENDAR_MONTH.firstWeekday + date - 1) % 7,
      day: day >= 1 ? day : 0,
      inStage,
      status: day < 1 ? 'before' : day < today ? 'past' : day === today ? 'today' : 'future',
      milestone: milestone ? { id: milestone.id, label: milestone.short } : null,
      record: milestone ? calendar.records[milestone.id] || null : null,
      rest: day >= 1 && isRestDay(day),
    });
  }
  while (cells.length % 7) cells.push({ blank: true });
  const gain = produceGain(state.idolId, state.stats || {});
  const milestones = STAGE_MILESTONES.map((milestone) => {
    const record = calendar.records[milestone.id] || null;
    return {
      id: milestone.id,
      day: milestone.day,
      date: dateOfDay(milestone.day),
      label: milestone.label,
      record,
      daysLeft: milestone.day - today,
      thresholds: milestone.thresholds,
    };
  });
  return {
    month: CALENDAR_MONTH,
    stage: PRODUCE_STAGE,
    today,
    todayDate: dateOfDay(today),
    dayInStage: Math.min(today, PRODUCE_STAGE.length),
    stageDone: Boolean(calendar.records.debut) || today > PRODUCE_STAGE.length,
    progress: Math.min(1, (Math.min(today, PRODUCE_STAGE.length) - 1) / (PRODUCE_STAGE.length - 1)),
    weeks: Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7)),
    milestones,
    gain,
  };
}

/** 主页角落的一行：离下一个日程还有几天。 */
export function calendarStatusLine(state = {}) {
  const today = Math.max(1, Math.round(Number(state.day) || 1));
  const records = normalizeCalendar(state.calendar).records;
  if (records.debut) return `初次公演 · ${records.debut.missed ? '缺席' : records.debut.rankLabel}`;
  const next = STAGE_MILESTONES.find((milestone) => !records[milestone.id] && milestone.day >= today);
  if (!next) return `${PRODUCE_STAGE.label}结束`;
  if (next.day === today) return `今天是${next.label}`;
  const countdown = `${next.label}还有 ${next.day - today} 天`;
  return isRestDay(today) ? `今天休息 · ${countdown}` : countdown;
}

/** 写进 AI 上下文的一句话，让角色明确知道当前日期与各日程是「未开始 / 正在进行 / 已结束」。 */
export function calendarPromptLine(state = {}, { activeMilestoneId = '' } = {}) {
  const today = Math.max(1, Math.round(Number(state.day) || 1));
  const records = normalizeCalendar(state.calendar).records;
  const parts = STAGE_MILESTONES.map((milestone) => {
    if (activeMilestoneId && milestone.id === activeMilestoneId) {
      return `现在正在进行今天（第 ${milestone.day} 日）的${milestone.label}`;
    }
    const record = records[milestone.id];
    if (record) {
      if (milestone.day === today) {
        return `今天（第 ${milestone.day} 日）的${milestone.label}已经结束（${record.missed ? '缺席' : record.rankLabel}），绝不要再把${milestone.label}说成「还没考/即将开始」或「明天」`;
      }
      return `第 ${milestone.day} 日的${milestone.label}已经结束（${record.missed ? '缺席' : record.rankLabel}）`;
    }
    if (milestone.day === today) return `今天（第 ${milestone.day} 日）就是${milestone.label}`;
    if (milestone.day > today) return `${milestone.label}在第 ${milestone.day} 日，还有 ${milestone.day - today} 天`;
    return '';
  }).filter(Boolean);
  if (!parts.length) return '';
  return `【育成日程】现在是第 ${today} 日。目标是第 ${PRODUCE_STAGE.length} 日的初次公演。${parts.join('；')}。请严格以这里的当前日期和日程状态为准，已经结束的日程不要说成还没到或「明天」。`;
}

const SCENE_PLANS = Object.freeze({
  exam: (idol, record) => record?.rank === 'C'
    ? `写期中考试（受挫转折）：8 到 11 个 <beat>。先在候场室，${idol}紧张地上台；写出表演时露出短板的瞬间和评委严厉但中肯的点评；回到后台或走廊后，写出她压不住的低落与自我怀疑，以及制作人接住她、帮她把目光重新投向第 10 日初次公演的那一刻。`
    : `写期中考试：7 到 10 个 <beat>。先在候场室，${idol}等着上场，和制作人说几句；然后上台接受审查，写出表演里的一两个具体瞬间（把练熟的东西用出来）；再写评委（学园老师）的评语；最后回到制作人身边说说感受。`,
  debut: (idol) => `写初次公演：10 到 14 个 <beat>。先在候场室或后台，开演前${idol}和制作人最后说几句（自然提到她今天穿的衣服、之前约定或期中考试后的变化）；然后登台，写观众席的灯光与欢呼、演出中把这些天练熟的 1 到 2 个具体细节惊艳地呈现出来的瞬间；演出结束后回到后台，两人回扣这十天跨过的坎与一路走来的记忆。`,
});

/** 让 AI 照着已经结算的结果写考试或公演的演出。 */
export function buildMilestonePrompt(id, record, {
  idolName = '',
  slotLabel = '',
  background = '',
  scenes = [],
  memory = '',
  goal = '',
} = {}) {
  const milestone = milestoneById(id);
  if (!milestone || !record) return '';
  const idol = text(idolName, 20) || '担当';
  const best = STAT_NAMES[record.best] || '';
  const weak = STAT_NAMES[record.weak] || '';
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒的育成日程：第 ${milestone.day} 日${slotLabel ? ` ${slotLabel}` : ''}，${idol}的${milestone.label}。地点：大堂（${milestone.hint}）。`,
    goal,
    memory ? `【一路走来的记忆】请自然承接，不要和这些经历矛盾：${text(memory, 800)}` : '',
    `前端已经结算的结果：${record.rankLabel}。${best ? `${idol}现在最拿手的是${best}` : ''}${weak && weak !== best ? `，最弱的是${weak}` : ''}。不要写分数、等级字母或数值，只用剧情表现这个结果：评委或观众的反应、${idol}的状态和情绪。结果不好时也要留下让人想继续努力的火种。`,
    `【这一段】${SCENE_PLANS[milestone.id](idol, record)}`,
    '出场人物以制作人和担当为主，可以有评委、观众或其他偶像的一两句。',
    '不要输出 <choice>。在全部 beat 之后另起一行写 <outing_summary>一句话，30 字以内，给日志用</outing_summary>。',
    beatRules(background, idol, scenes),
  ].filter(Boolean).join('\n');
}

/** 没有 API 或一直没写成时的模板演出。 */
export function buildMilestoneFallbackScene(id, record, { idolName = '', background = '' } = {}) {
  const milestone = milestoneById(id);
  if (!milestone || !record) return '';
  const scene = escapeBeat(background);
  const idol = escapeBeat(text(idolName, 20));
  const narrator = (line) => `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line)}</display></beat>`;
  const say = (line, tts, face = '开心') => (idol
    ? `<beat speaker="${idol}" cue="说话" face="${face}" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line)}</display><tts lang="ja">${escapeBeat(tts)}</tts></beat>`
    : narrator(line));
  const good = record.rank === 'S' || record.rank === 'A';
  const ok = record.rank === 'B';
  if (milestone.id === 'exam') {
    return [
      narrator('候场室里很安静，能听见前一位同学的音乐从舞台那边传过来。'),
      say('制作人……我有点紧张。不过，练过的东西都在这里了。', 'プロデューサー……ちょっと緊張してる。でも、練習したことは全部ここにあるから。', '自然'),
      narrator(`轮到${idolName || '她'}上台了。期中考试的审查开始。`),
      narrator(good ? '评委放下笔，难得地露出了笑容。' : ok ? '评委点了点头，在表上写下了「合格」。' : '评委沉默了一会儿，只说了一句「还需要努力」。'),
      say(good ? '做到了！制作人，你看到了吗！' : ok ? '总算过了……下次要做得更好。' : '……对不起。下一次，我一定会让你看到更好的我。', good ? 'できた！プロデューサー、見てた？' : ok ? 'なんとか合格……次はもっと頑張る。' : '……ごめんね。次は、もっといいところ見せるから。', good ? '开心' : ok ? '自然' : '难过'),
    ].join('\n');
  }
  return [
    narrator('开演前的候场室。门外传来观众席的嘈杂声。'),
    say('这是我第一次真正的舞台。制作人，在台下看着我吧。', 'これが、わたしの初めての本当のステージ。プロデューサー、客席から見ててね。', '自然'),
    narrator(`灯光亮起，${idolName || '她'}走上了大堂的舞台。`),
    narrator(good ? '最后一个音符落下，观众席响起了长久的掌声。' : ok ? '演出顺利结束，台下响起了温暖的掌声。' : '演出结束了。掌声稀稀落落，但第一排有人一直在用力鼓掌。'),
    say(good ? '制作人！大家都在为我鼓掌……谢谢你一直陪着我。' : ok ? '好好地唱完了。这只是开始呢。' : '还不够好……但我想再站上这个舞台。', good ? 'プロデューサー！みんなが拍手してくれて……ずっと一緒にいてくれてありがとう。' : ok ? 'ちゃんと最後までできた。これはまだ始まりだね。' : 'まだまだだけど……またこのステージに立ちたい。', good ? '开心' : ok ? '自然' : '难过'),
  ].join('\n');
}

/** 初次公演 · 阶段 1：大堂候场室开演前，等待制作人为偶像加油打气。 */
export function buildDebutBackstagePrompt({
  idolName = '',
  slotLabel = '',
  background = '',
  scenes = [],
  memory = '',
  goal = '',
  outfitLabel = '',
} = {}) {
  const idol = text(idolName, 20) || '担当';
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒第 10 日${slotLabel ? ` ${slotLabel}` : ''}的初次公演开演前第一段：地点在【大堂候场室】（background="${background}"）。`,
    goal,
    outfitLabel ? `【登台服装】${idol}今天穿的是「${outfitLabel}」，她将穿着这身衣服站上初次公演舞台，请自然提到这身打扮。` : '',
    memory ? `【一路走来的记忆】请自然承接，不要和这些经历矛盾：${text(memory, 800)}` : '',
    `【这一段】写 4 到 6 个 <beat>，全部留在候场室（不要切到舞台后台，也不要写已经登台或演出结束）。`,
    `写出开演前的候场室氛围：在化妆镜与灯光前整理好服装、做最后的深呼吸，${idol}既紧张又期待地回望这十天和制作人一起走来的路，最后看向制作人，等待制作人给她一句加油打气的话。`,
    '出场人物为制作人与担当。不要输出 <choice>，不要在 <beat> 里自己写 costume 属性（系统会自动沿用她当前穿的服装）。',
    beatRules(background, idol, scenes),
  ].filter(Boolean).join('\n');
}

export function buildDebutBackstageFallback({ idolName = '', background = '', outfitLabel = '' } = {}) {
  const scene = escapeBeat(background);
  const idol = escapeBeat(text(idolName, 20));
  const narrator = (line) => `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line)}</display></beat>`;
  const say = (line, tts, face = '自然') => (idol
    ? `<beat speaker="${idol}" cue="说话" face="${face}" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line)}</display><tts lang="ja">${escapeBeat(tts)}</tts></beat>`
    : narrator(line));
  return [
    narrator('明亮的大堂候场室里，电视屏幕正映出观众席渐渐坐满的画面。'),
    say(
      outfitLabel ? `制作人……你看，我换好这身「${outfitLabel}」了，真的马上要站上属于我的第一次舞台了。` : '制作人……马上就要站上属于我的第一次正式舞台了。',
      'プロデューサー……もうすぐ、わたしの初めてのステージだね。',
      '害羞',
    ),
    say('心跳得有点快，不过这十天练过的东西都在这里了。去后台前……能先对我说一句加油吗？', 'ちょっとドキドキしてるけど、この十日間やってきたことは全部ここにあるから。舞台袖に行く前に、一言応援してくれる？', '自然'),
  ].join('\n');
}

/** 初次公演 · 阶段 2：接住制作人的加油打气，从候场室前往舞台后台准备入场登台。 */
export function buildDebutWaitingRoomPrompt({
  idolName = '',
  cheerText = '',
  waitingBackground = '',
  backstageBackground = '',
  scenes = [],
  memory = '',
  goal = '',
  outfitLabel = '',
  songTitle = '',
} = {}) {
  const idol = text(idolName, 20) || '担当';
  const startBg = waitingBackground || backstageBackground;
  const targetBg = backstageBackground || waitingBackground;
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒第 10 日初次公演登台前第二段：先在候场室接住制作人的加油打气，然后衔接到【舞台后台】（background="${targetBg}"）准备入场登台。`,
    goal,
    outfitLabel ? `【登台服装】她正穿着「${outfitLabel}」准备登台。` : '',
    songTitle ? `【演出曲目】即将演唱的 3D Live 曲目是《${songTitle}》。` : '',
    memory ? `【一路走来的记忆】${text(memory, 600)}` : '',
    `【制作人刚才在候场室对${idol}说的加油打气】「${text(cheerText, 240) || '加油，你一定没问题的！'}」`,
    `【这一段】写 5 到 7 个 <beat>：前 2 个 beat 在候场室（background="${startBg}"），写${idol}听完制作人的鼓励后卸下紧张、眼神亮起来、和制作人击掌或约定；后 3 到 5 个 beat 切换到舞台后台（background="${targetBg}"），写两人走到舞台侧幕与台阶旁、听见观众席暗灯后的欢呼声与工作人员压低声音倒计时「准备入场登台」、${idol}深吸一口气露出自信笑容迈向舞台光束。`,
    '停在「踏上舞台的前一秒」，绝对不要写已经唱完或演出结果（接下来会立即播放 3D 舞台 Live）。不要输出 <choice>，不要在 <beat> 里自己写 costume 属性。',
    beatRules(targetBg, idol, scenes),
  ].filter(Boolean).join('\n');
}

export function buildDebutWaitingRoomFallback({
  idolName = '',
  waitingBackground = '',
  backstageBackground = '',
} = {}) {
  const bg1 = escapeBeat(waitingBackground || backstageBackground);
  const bg2 = escapeBeat(backstageBackground || waitingBackground);
  const idol = escapeBeat(text(idolName, 20));
  const narrator = (line, bg) => `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">${escapeBeat(line)}</display></beat>`;
  const say = (line, tts, bg, face = '开心') => (idol
    ? `<beat speaker="${idol}" cue="说话" face="${face}" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">${escapeBeat(line)}</display><tts lang="ja">${escapeBeat(tts)}</tts></beat>`
    : narrator(line, bg));
  return [
    say('……嗯！听你这么说，紧张好像一下子变成干劲了！走吧，我们去舞台后台！', '……うん！そう言ってもらえたら、緊張が全部やる気になったよ！行こう、舞台袖へ！', bg1, '开心'),
    narrator('你们并肩离开候场室，来到紧贴舞台光束的后台侧幕与阶梯旁。', bg2),
    narrator('场内灯光暗下，观众席响起一片期待的欢呼。工作人员打出手势：「倒计时十秒，准备入场！」', bg2),
    say('制作人，我在舞台上等你看着我。——好，我出发了！', 'プロデューサー、ステージの上から見ててね。――よし、行ってきます！', bg2, '开心'),
  ].join('\n');
}

/** 初次公演 · 阶段 4：3D Live 播放结束并宣布结果后的感想与庆祝演出。 */
export function buildDebutResultPrompt(record, {
  idolName = '',
  background = '',
  scenes = [],
  memory = '',
  goal = '',
  songTitle = '',
  succeeded = false,
  trustBefore = 0,
  trustAfter = 0,
  stageBefore = '',
  stageAfter = '',
} = {}) {
  const idol = text(idolName, 20) || '担当';
  const best = STAT_NAMES[record?.best] || '';
  const weak = STAT_NAMES[record?.weak] || '';
  const stepNote = succeeded
    ? `本次初次公演演出成功，${idol}对制作人的信任与好感大幅跃升一个台阶（从「${stageBefore || '当前阶段'}」迈向「${stageAfter || '新阶段'}」，不要说出具体数字），两人的默契与羁绊比开演前更近了一大步。`
    : '本次演出留下了些许遗憾，但台下仍有掌声与制作人的陪伴，她下定决心下次一定会更闪耀。';
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒第 10 日初次公演 3D 舞台 Live 刚刚结束、正式宣布结果后的舞台后台/候场室演出（background="${background}"）。`,
    goal,
    songTitle ? `【刚结束的演出】${idol}刚刚在 3D 舞台上唱完了《${songTitle}》，此刻气喘吁吁、还带着舞台灯光余温。` : '',
    memory ? `【这十天一路走来的记忆】请自然回扣：${text(memory, 800)}` : '',
    `【刚宣布的正式结果】${record?.rankLabel || '顺利完成'}。${best ? `这次舞台上最亮眼的是她的${best}` : ''}${weak && weak !== best ? `，还有提升空间的是${weak}` : ''}。不要写分数、等级字母或数值。`,
    `【关系变化】${stepNote}`,
    `【这一段】写 7 到 10 个 <beat>：从宣布初次公演结果的那一刻写起，写出观众席雷鸣般的掌声或反响、${idol}听到结果后压不住的情绪爆发、回扣这十天跨过的坎与刚才舞台上的高光瞬间，以及和制作人一起迈向新阶段的真挚告白与约定。`,
    '不要输出 <choice>。在全部 beat 之后另起一行写 <outing_summary>一句话，30 字以内，给日志用</outing_summary>。',
    beatRules(background, idol, scenes),
  ].filter(Boolean).join('\n');
}

export function buildDebutResultFallback(record, { idolName = '', background = '' } = {}) {
  const scene = escapeBeat(background);
  const idol = escapeBeat(text(idolName, 20));
  const narrator = (line) => `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line)}</display></beat>`;
  const say = (line, tts, face = '开心') => (idol
    ? `<beat speaker="${idol}" cue="说话" face="${face}" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line)}</display><tts lang="ja">${escapeBeat(tts)}</tts></beat>`
    : narrator(line));
  const succeeded = isDebutSuccess(record);
  const great = record?.rank === 'S' || record?.rank === 'A';
  return [
    narrator(`3D 舞台的灯光渐渐柔和下来，大堂广播与评委席正式宣布了初次公演的结果——「${record?.rankLabel || '顺利完成'}」！`),
    narrator(great ? '观众席爆发出久久不息的欢呼与掌声，荧光棒汇成一片光海。' : succeeded ? '温暖而真挚的掌声回荡在整座大堂里，她顺利完成了属于自己的第一场 Live。' : '掌声虽有些稀落，但最前排制作人用力鼓掌的身影格外清晰。'),
    say(
      great
        ? '制作人……！我们做到了！站在舞台上听见大家呼喊我的名字时，我真的觉得——有你在身边太好了！'
        : succeeded
          ? '呼……顺利唱完了！谢谢你一直陪我走到今天，好像从这一刻起，我真的能更相信自己也更相信你了。'
          : '还是留下了一点遗憾……不过站上舞台的那一刻我一点都不后悔。下次，我一定会让你看到最棒的 Live！',
      great
        ? 'プロデューサー……！やったよ！ステージの上でみんなの声が聞こえて、あなたが隣にいてくれて本当によかったって思った！'
        : succeeded
          ? 'ふぅ……ちゃんと歌いきれた！ここまで一緒に走ってくれてありがとう。これからも、もっと信じてついていくね。'
          : 'まだ悔しいところもあるけど……ステージに立てて本当によかった。次は絶対、最高のライブを見せるから！',
      succeeded ? '开心' : '自然',
    ),
  ].join('\n');
}
