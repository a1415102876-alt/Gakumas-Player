/**
 * 自由沙盒：初次公演的筹备。
 *
 * 主打歌练完、登台门槛都达到之后：
 *   1. 递交申请：去制作人科教室找亚纱里老师，选一个公演主题（固定剧情，不用 AI）。
 *   2. 订档期：去大堂选 2～5 天后的午场或夜场，付场地费。
 *   3. 彩排：和她在大堂里彩排一次（一段 AI 剧情）。可以不做，做了会写进登台前剧情。
 *   4. 当天：开场前 2 小时起在候场室会合，登台。错过了就改期，收一点改期费，不会作废。
 *
 * 存档里每位担当的 debutPlan 字段：{ stage, theme, day, slot, costumeId, costumeName, rehearsed }。
 * 「现在是哪一步」都由日期和时间算出来，不另存。
 * 本模块只放纯函数，不碰 DOM，也不引用 sandbox-free-core.js（花钱、走时间在那边）。
 */

const int = (value, fallback = 0) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
};

export const DEBUT_APPLY_LOCATION = 'home_classroom';
/** 大堂里的地方：都能订档期。 */
export const DEBUT_HALL_LOCATIONS = Object.freeze(['hall_exterior', 'hall_offstage', 'hall_waiting']);
export const DEBUT_REHEARSAL_LOCATIONS = Object.freeze(['hall_offstage', 'hall_waiting']);
/** 当天能登台的地方。 */
export const DEBUT_STAGE_LOCATIONS = Object.freeze(['hall_waiting', 'hall_offstage']);

export const DEBUT_VENUE_FEE = 500;
export const DEBUT_REBOOK_FEE = 200;
export const DEBUT_LEAD_DAYS = Object.freeze([2, 5]);
export const DEBUT_REHEARSAL_COST = Object.freeze({ minutes: 90, energy: 25 });
export const DEBUT_GATHER_MINUTES = 120; // 开场前多久可以登台
export const DEBUT_LATE_MINUTES = 60; // 开场后多久还没到就算错过

export const DEBUT_SLOTS = Object.freeze([
  Object.freeze({ id: 'noon', label: '午场', start: 14 * 60 }),
  Object.freeze({ id: 'night', label: '夜场', start: 18 * 60 }),
]);

export const DEBUT_THEMES = Object.freeze([
  Object.freeze({
    id: 'hello',
    label: '让大家认识她',
    answer: '我想让更多人认识她。现在的她，已经值得被大家看见了。',
    replyZh: '嗯，第一次公演就是一次自我介绍呢。别想着把什么都塞进去，让大家记住她的样子就很好。',
    replyJa: 'ええ、初めての公演は自己紹介みたいなものですからね。あれもこれもと詰め込まずに、その子らしさを覚えてもらえたら十分ですよ。',
  }),
  Object.freeze({
    id: 'thanks',
    label: '唱给支持她的人',
    answer: '一路上有很多人在支持她。这次公演，我想让她唱给那些人听。',
    replyZh: '真好呀。心里有想传达的对象，歌声是会变的。记得也把你自己算进那些人里面哦。',
    replyJa: '素敵ですね。届けたい相手がいると、歌声って変わるんですよ。その中に、プロデューサーさんご自身も入れておいてくださいね。',
  }),
  Object.freeze({
    id: 'prove',
    label: '证明她的实力',
    answer: '她练到今天，靠的是实打实的努力。我想让大家看到这一点。',
    replyZh: '很有志气嘛。不过越是想证明什么，肩膀就越容易用力。当天请你帮她把那份力气卸下来一点。',
    replyJa: '頼もしいですね。でも、証明しようと思うほど肩に力が入ってしまうものです。当日は、その力を少し抜いてあげてくださいね。',
  }),
]);

const THEME_IDS = new Set(DEBUT_THEMES.map((item) => item.id));
const SLOT_BY_ID = new Map(DEBUT_SLOTS.map((item) => [item.id, item]));

export const debutTheme = (id) => DEBUT_THEMES.find((item) => item.id === id) || null;
export const debutSlot = (id) => SLOT_BY_ID.get(id) || null;

export function debutClock(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const STAT_LABELS = Object.freeze({ Vo: '歌唱', Da: '舞蹈', Vi: '表现力' });

export const DEBUT_RESULT_RANKS = Object.freeze([
  Object.freeze({ rank: 'S', label: '大成功', minScore: 1100, coins: 1300, affection: 20, bond: 20, summary: '全场沸腾，演出大获成功！' }),
  Object.freeze({ rank: 'A', label: '成功', minScore: 750, coins: 1000, affection: 16, bond: 16, summary: '掌声雷动，完成了闪耀的初次公演！' }),
  Object.freeze({ rank: 'B', label: '顺利完成', minScore: 0, coins: 800, affection: 15, bond: 15, summary: '在温暖的掌声中顺利唱完了出道曲！' }),
]);

/** 计算初次公演的评价结果（S / A / B）与分档奖励。 */
export function evaluateFirstLiveResult(entry, { costumeItem = null, bondBonus = 0 } = {}) {
  const plan = normalizeDebutPlan(entry?.debutPlan);
  const stats = entry?.stats || {};
  const vo = Math.max(0, int(stats.Vo, 0));
  const da = Math.max(0, int(stats.Da, 0));
  const vi = Math.max(0, int(stats.Vi, 0));
  const statTotal = vo + da + vi;
  const pairs = [['Vo', vo], ['Da', da], ['Vi', vi]].sort((a, b) => b[1] - a[1]);
  const best = pairs[0][0];
  const weak = pairs[pairs.length - 1][0];
  const songMastery = Math.max(0, Math.min(100, int(entry?.song?.mastery, 0)));
  const rehearsed = Boolean(plan.rehearsed);
  const isStageCostume = costumeItem?.group === 'cstm';
  const costumeBonus = isStageCostume ? 120 : costumeItem ? 40 : 0;
  const rehearsalBonus = rehearsed ? 120 : 0;
  const bondPts = Math.max(0, int(entry?.bond, 0)) * 2 + Math.max(0, int(bondBonus, 0)) * 8;
  const score = statTotal + songMastery * 2 + rehearsalBonus + costumeBonus + bondPts;
  const tier = DEBUT_RESULT_RANKS.find((t) => score >= t.minScore) || DEBUT_RESULT_RANKS[DEBUT_RESULT_RANKS.length - 1];
  return {
    rank: tier.rank,
    rankLabel: tier.label,
    summary: tier.summary,
    score,
    statTotal,
    best,
    bestLabel: STAT_LABELS[best] || best,
    weak,
    weakLabel: STAT_LABELS[weak] || weak,
    songMastery,
    rehearsed,
    rehearsalBonus,
    costumeId: costumeItem?.id || plan.costumeId || '',
    costumeName: costumeItem?.name || plan.costumeName || '日常服装',
    isStageCostume,
    costumeBonus,
    rewards: { coins: tier.coins, affection: tier.affection, bond: tier.bond },
  };
}

/** 读档：整理 debutPlan 字段。stage：none / applied / booked。 */
export function normalizeDebutPlan(src) {
  const raw = src && typeof src === 'object' ? src : {};
  const theme = THEME_IDS.has(raw.theme) ? raw.theme : '';
  const day = Math.max(0, int(raw.day, 0));
  const slot = SLOT_BY_ID.has(raw.slot) ? raw.slot : '';
  let stage = ['applied', 'booked'].includes(raw.stage) && theme ? raw.stage : 'none';
  if (stage === 'booked' && (!day || !slot)) stage = 'applied';
  const booked = stage === 'booked';
  const costumeId = booked && typeof raw.costumeId === 'string' ? raw.costumeId.trim().slice(0, 80) : '';
  const costumeName = costumeId && typeof raw.costumeName === 'string' ? raw.costumeName.trim().slice(0, 60) : '';
  return {
    stage,
    theme: stage === 'none' ? '' : theme,
    day: booked ? day : 0,
    slot: booked ? slot : '',
    costumeId,
    costumeName,
    rehearsed: booked && Boolean(raw.rehearsed),
  };
}

/** 「第 5 日 夜场 18:00」 */
export function debutDateLabel(plan) {
  const slot = debutSlot(plan?.slot);
  return slot ? `第 ${plan.day} 日 ${slot.label} ${debutClock(slot.start)}` : '';
}

/**
 * 现在该做哪一步。eligible：登台门槛都达到了（evaluateFirstLiveReadiness）。
 * step：none / apply / book / rehearse / wait / show / missed / cleared。
 * canPerform：此时此地就能登台；canWait：当天已经到了候场室或后台，等到集合时间就行。
 */
export function debutStatus(entry, { day = 1, clockMinutes = 480, locationId = '', present = false, eligible = false } = {}) {
  const plan = normalizeDebutPlan(entry?.debutPlan);
  const slot = debutSlot(plan.slot);
  const base = { plan, slot, theme: debutTheme(plan.theme), canPerform: false, canWait: false, today: false };
  if (!entry?.isProduced) return { ...base, step: 'none', label: '' };
  if (entry.firstLiveCleared) return { ...base, step: 'cleared', label: '初次公演已经圆满完成' };
  if (plan.stage === 'none') {
    return eligible
      ? { ...base, step: 'apply', label: locationId === DEBUT_APPLY_LOCATION ? '亚纱里老师就在教室，把公演申请交给她' : '去制作人科教室，向亚纱里老师递交公演申请' }
      : { ...base, step: 'none', label: '' };
  }
  if (plan.stage === 'applied') return { ...base, step: 'book', label: DEBUT_HALL_LOCATIONS.includes(locationId) ? '申请批下来了，在这里选好日期和场次' : '申请批下来了，去大堂订档期' };
  const date = debutDateLabel(plan);
  const onStageSide = DEBUT_STAGE_LOCATIONS.includes(locationId) && present;
  const gather = slot.start - DEBUT_GATHER_MINUTES;
  if (day > plan.day || (day === plan.day && clockMinutes > slot.start + DEBUT_LATE_MINUTES && !onStageSide)) {
    return { ...base, step: 'missed', label: `错过了${date}的公演，重新订个日期吧` };
  }
  if (day === plan.day && clockMinutes >= gather) {
    return { ...base, step: 'show', canPerform: onStageSide, label: onStageSide ? `她准备好了，${debutClock(slot.start)} 开演` : `今天 ${debutClock(slot.start)} 开演，去候场室和她会合` };
  }
  const left = plan.day - day;
  const when = left <= 0 ? `今天 ${debutClock(slot.start)} 开演，${debutClock(gather)} 起在候场室会合` : `${date}，还有 ${left} 天`;
  const costumeHint = plan.costumeId ? '' : '记得先买好并定下演出服。';
  return { ...base, step: plan.rehearsed ? 'wait' : 'rehearse', canWait: left <= 0 && DEBUT_STAGE_LOCATIONS.includes(locationId), today: left <= 0, label: plan.rehearsed ? `${when}。彩排做完了，${costumeHint || '等那天到来'}` : `${when}。${costumeHint}可以先和她去大堂彩排一次` };
}

/** 能订的日子：今天起 2～5 天后。 */
export function debutBookingDays(today) {
  const [from, to] = DEBUT_LEAD_DAYS;
  return Array.from({ length: to - from + 1 }, (_, i) => Math.max(1, int(today, 1)) + from + i);
}

/** 公演当天她会提前到候场室。在候场时段里返回 { locationId, activity }，否则 null。 */
export function debutWaitingStay(entry, { day, clockMinutes }) {
  if (!entry?.isProduced || entry.firstLiveCleared) return null;
  const plan = normalizeDebutPlan(entry.debutPlan);
  const slot = debutSlot(plan.slot);
  if (plan.stage !== 'booked' || plan.day !== day || !slot) return null;
  if (clockMinutes < slot.start - DEBUT_GATHER_MINUTES - 60 || clockMinutes > slot.start + DEBUT_LATE_MINUTES) return null;
  return { locationId: 'hall_waiting', activity: `为 ${debutClock(slot.start)} 的初次公演候场` };
}

/** 给日常对话和 LINE 的一行：她知道公演定在哪天。 */
export function debutContextLine(entry, { day = 1, clockMinutes = 480 } = {}) {
  const status = debutStatus(entry, { day, clockMinutes });
  const { plan, theme, step } = status;
  if (step === 'cleared' || plan.stage === 'none') return '';
  const who = entry.short || entry.name;
  const about = theme ? `主题是「${theme.label}」` : '';
  if (plan.stage === 'applied') return `  ${who}的初次公演：申请已经批准（${about}），还没订日期。`;
  if (step === 'missed') return `  ${who}的初次公演：原定${debutDateLabel(plan)}，没能赶上，还没改好新日期。`;
  const left = plan.day - day;
  const when = left <= 0 ? `就在今天 ${debutClock(status.slot.start)}` : `${left === 1 ? '明天' : `${left} 天后`}（${debutDateLabel(plan)}）`;
  const outfitNote = plan.costumeName ? `演出服已定为「${plan.costumeName}」` : '演出服还没定好';
  return `  ${who}的初次公演：${when}，在学园大堂，${about}，${outfitNote}，${plan.rehearsed ? '已经和制作人彩排过' : '还没彩排'}。她记着这件事，话题合适时会按自己的性格提起（期待、紧张或准备），不必每次都说。公演还没开始，不要写成已经演过。`;
}

/** 给彩排和登台前剧情的提示词。 */
export function debutPlanPromptLine(entry) {
  const plan = normalizeDebutPlan(entry?.debutPlan);
  const theme = debutTheme(plan.theme);
  if (plan.stage !== 'booked' || !theme) return '';
  const outfitPart = plan.costumeName ? `。本次登台穿着的演出服是「${plan.costumeName}」` : '';
  return `【公演安排】${debutDateLabel(plan)}，学园大堂。公演主题是「${theme.label}」，制作人申请时说过：「${theme.answer}」${outfitPart}`;
}

/** 手机上的日程提醒。没有就返回 null；key 用来保证同一条只弹一次。 */
export function debutReminder(entry, { day, clockMinutes, locationId = '' }) {
  if (!entry?.isProduced || entry.firstLiveCleared) return null;
  const plan = normalizeDebutPlan(entry.debutPlan);
  const slot = debutSlot(plan.slot);
  if (plan.stage !== 'booked' || !slot) return null;
  const who = entry.short || entry.name;
  const key = (kind) => `${entry.idolId}:${plan.day}:${plan.slot}:${kind}`;
  if (plan.day - day === 1) {
    return { key: key('eve'), text: `明天 ${debutClock(slot.start)} 是${who}的初次公演。${plan.rehearsed ? '今晚早点休息。' : '还没彩排，今天可以去大堂走一遍。'}` };
  }
  if (plan.day !== day || clockMinutes > slot.start + DEBUT_LATE_MINUTES) return null;
  if (clockMinutes >= slot.start - DEBUT_GATHER_MINUTES) {
    if (DEBUT_STAGE_LOCATIONS.includes(locationId)) return null;
    return { key: key('gather'), text: `${who}已经在候场室等你了，${debutClock(slot.start)} 开演。` };
  }
  return { key: key('morning'), text: `今天 ${debutClock(slot.start)} 是${who}的初次公演，${debutClock(slot.start - DEBUT_GATHER_MINUTES)} 起在大堂候场室会合。` };
}
