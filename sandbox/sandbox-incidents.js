/**
 * 每日随机事件（参考初星前端 Storyteller 的做法，简化成单机按时段推进的版本）。
 *
 * - 前端决定发生什么：事件从 sandbox-incident-catalog.js 里挑，先过合法性检查
 *   （日子、时段、行动、谁在场、课题阶段、冷却、强度额度），AI 只负责演出来。
 * - 每天开始时定下节奏（平静 / 普通 / 紧张 / 约会），由日历决定：考试和公演前紧张，之后平静，
 *   休息日只有约会向。节奏决定当天附着事件、邀约和中等事件的额度。
 * - 组合：同一个事件按种子挑情景、同场的另一位偶像和 0 到 2 个现场变量，每次都有点不一样。
 * - 防重复：同一事件有冷却，同一类别不连着出，最近没出过的类别加分，同一个人每天最多出场两次，
 *   连着两次同一种风格（王道 / 恋爱）时这种风格的权重减半。
 * - 结果可复现：所有抽取都用「存档种子 + 第几日 + 时段 + 行动」算，读档、重试不会换事件。
 * - 效果由前端结算并显示给玩家；AI 不能改数值。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
import { DAY_CONDITIONS, INCIDENTS, INCIDENT_CATEGORIES, INCIDENT_MODIFIERS } from './sandbox-incident-catalog.js?v=20261204-all13-v1';
import { isRestDay, milestoneAt, milestoneOnDay, normalizeCalendar } from './sandbox-calendar.js?v=20261202-calendar-time-v1';
import { issuePackFor } from './sandbox-idol-issues.js?v=20261128-issues-v1';
import { applyIssueNote, issueStage, normalizeIssues } from './sandbox-issues.js?v=20261128-incidents-v1';
import { beatRules } from './sandbox-outing.js?v=20261125-calendar-v1';
import { producePresetFor } from './sandbox-produce-stats.js?v=20261116-idol-episodes-v1';

export const PACING_BUDGETS = Object.freeze({
  calm: Object.freeze({ attach: 1, invite: 0, moderate: 0, attachChance: 0.3, inviteChance: 0 }),
  normal: Object.freeze({ attach: 2, invite: 1, moderate: 1, attachChance: 0.45, inviteChance: 0.6 }),
  tense: Object.freeze({ attach: 2, invite: 1, moderate: 2, attachChance: 0.55, inviteChance: 0.7 }),
  date: Object.freeze({ attach: 0, invite: 0, moderate: 0, attachChance: 0, inviteChance: 0 }),
});
export const PACING_LABELS = Object.freeze({ calm: '平静', normal: '普通', tense: '紧张', date: '约会' });
const STYLE_WEIGHTS = Object.freeze({
  calm: { heroic: 40, romance: 60 },
  normal: { heroic: 55, romance: 45 },
  tense: { heroic: 70, romance: 30 },
  date: { heroic: 0, romance: 100 },
});
const PHONE_CHANCE = 0.6;
const HISTORY_LIMIT = 40;
const ATTRIBUTES = ['Vo', 'Da', 'Vi'];
const STAT_LABELS = { stamina: '体力', stress: '压力', trust: '好感', Vo: 'Vo', Da: 'Da', Vi: 'Vi' };
const CHANNEL_LABELS = { condition: '今日状况', attach: '碰上的事', invite: '邀约', phone: '夜里的消息' };
const ACTION_LABELS = { training: '训练', commission: '委托', explore: '外出' };
const SLOT_COUNT = 4;

export const DEFAULT_ROSTER = Object.freeze([
  '藤田琴音', '月村手毬', '花海咲季', '紫云清夏', '葛城莉莉娅', '筱泽广',
  '花海佑芽', '秦谷美铃', '仓本千奈', '十王星南', '雨夜燕', '有村麻央', '姬崎莉波',
]);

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

/** FNV-1a，和初星前端 Storyteller 一样的可复现哈希。 */
export function stableHash(value) {
  let hash = 2166136261;
  for (const char of String(value ?? '')) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function roll(key) {
  return stableHash(key) / 4294967296;
}

function weightedPick(items, key, weightOf) {
  const list = items.map((item) => ({ item, weight: Math.max(0, Number(weightOf(item)) || 0) })).filter((row) => row.weight > 0);
  const total = list.reduce((sum, row) => sum + row.weight, 0);
  if (!total) return null;
  let cursor = roll(key) * total;
  for (const row of list) {
    cursor -= row.weight;
    if (cursor < 0) return row.item;
  }
  return list.at(-1).item;
}

function fill(template, { idol = '', other = '' } = {}) {
  return String(template || '').replaceAll('{idol}', idol).replaceAll('{other}', other || '同学');
}

// ---------- 状态 ----------

function normalizeEffects(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const stats = {};
  for (const key of Object.keys(STAT_LABELS)) {
    const value = int(source.stats?.[key], 0);
    if (value) stats[key] = value;
  }
  const bond = {};
  if (source.bond && typeof source.bond === 'object') {
    for (const [name, value] of Object.entries(source.bond)) if (int(value, 0)) bond[text(name, 20)] = int(value, 0);
  }
  const effects = { stats, coins: int(source.coins, 0), fame: int(source.fame, 0), bond };
  if (source.issueNote?.id) effects.issueNote = { id: text(source.issueNote.id, 30), text: text(source.issueNote.text, 80) };
  return effects;
}

function normalizeInstance(raw) {
  if (!raw || typeof raw !== 'object' || !text(raw.id)) return null;
  return {
    id: text(raw.id, 60),
    channel: ['attach', 'invite', 'phone'].includes(raw.channel) ? raw.channel : 'attach',
    variant: Math.max(0, int(raw.variant, 0)),
    actorId: text(raw.actorId, 20),
    modifiers: Array.isArray(raw.modifiers) ? raw.modifiers.map((item) => text(item, 30)).filter((item) => INCIDENT_MODIFIERS[item]).slice(0, 2) : [],
    slotIndex: int(raw.slotIndex, -1),
    action: text(raw.action, 20),
    attribute: ATTRIBUTES.includes(raw.attribute) ? raw.attribute : '',
    locationId: text(raw.locationId, 60),
    effects: normalizeEffects(raw.effects),
    declineEffects: normalizeEffects(raw.declineEffects),
    status: text(raw.status, 20) || 'planned',
  };
}

function normalizeHistoryEntry(raw) {
  if (!raw || typeof raw !== 'object' || !text(raw.id)) return null;
  return {
    day: Math.max(1, int(raw.day, 1)),
    id: text(raw.id, 60),
    channel: text(raw.channel, 20),
    category: text(raw.category, 20),
    style: text(raw.style, 20),
    severity: text(raw.severity, 20),
    actorId: text(raw.actorId, 20),
    locationId: text(raw.locationId, 60),
    slotIndex: int(raw.slotIndex, -1),
    title: text(raw.title, 40),
    effectsText: text(raw.effectsText, 120),
    outcome: text(raw.outcome, 20),
    text: text(raw.text, 200),
  };
}

/** state.incidents 的标准形状。 */
export function normalizeIncidents(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const pacing = PACING_BUDGETS[source.pacing] ? source.pacing : 'normal';
  return {
    seed: text(source.seed, 40),
    day: Math.max(0, int(source.day, 0)),
    pacing,
    condition: DAY_CONDITIONS.some((item) => item.id === source.condition) ? source.condition : '',
    invite: normalizeInstance(source.invite),
    phone: normalizeInstance(source.phone),
    attached: Array.isArray(source.attached) ? source.attached.map(normalizeInstance).filter(Boolean).slice(-8) : [],
    history: Array.isArray(source.history) ? source.history.map(normalizeHistoryEntry).filter(Boolean).slice(-HISTORY_LIMIT) : [],
    conditionLog: Array.isArray(source.conditionLog)
      ? source.conditionLog.filter((row) => row && DAY_CONDITIONS.some((item) => item.id === row.id)).map((row) => ({ day: Math.max(1, int(row.day, 1)), id: row.id })).slice(-30)
      : [],
  };
}

function withIncidents(state, incidents) {
  return { ...state, incidents };
}

function definition(id) {
  return INCIDENTS.find((item) => item.id === id) || null;
}

function conditionDef(id) {
  return DAY_CONDITIONS.find((item) => item.id === id) || null;
}

// ---------- 节奏 ----------

/** 今天的节奏：休息日约会向；考试、公演当天和前一天紧张；第 1 日和考完第二天平静。 */
export function dayPacing(state) {
  const day = Math.max(1, int(state?.day, 1));
  if (isRestDay(day)) return 'date';
  if (day === 1) return 'calm';
  if (milestoneOnDay(day) || milestoneOnDay(day + 1)) return 'tense';
  if (milestoneOnDay(day - 1) || (isRestDay(day - 1) && milestoneOnDay(day - 2))) return 'calm';
  const incidents = normalizeIncidents(state?.incidents);
  const heavy = incidents.history.filter((row) => day - row.day <= 2 && ['moderate', 'major'].includes(row.severity)).length;
  return heavy >= 3 ? 'calm' : 'normal';
}

// ---------- 合法性与挑选 ----------

function issueStageFor(state, issueId) {
  const pack = issuePackFor(state?.idolId);
  if (!pack.some((issue) => issue.id === issueId)) return '';
  const item = normalizeIssues(state.issues, state.idolId).items[issueId];
  return issueStage(item, Math.max(1, int(state.day, 1)));
}

function rosterFor(state, options = {}) {
  const roster = Array.isArray(options.roster) && options.roster.length ? options.roster : DEFAULT_ROSTER;
  return roster.filter((name) => name && name !== state?.idolId);
}

function actorChoices(state, def, options = {}) {
  if (!def.needs?.other) return [''];
  const roster = rosterFor(state, options);
  const pool = Array.isArray(def.otherPool) && def.otherPool.length
    ? def.otherPool.filter((name) => name !== state?.idolId)
    : (Array.isArray(options.others) && options.others.length ? options.others.filter((name) => name !== state?.idolId) : roster);
  return pool.filter(Boolean);
}

function todayEntries(incidents, day) {
  return incidents.history.filter((row) => row.day === day && row.channel !== 'condition');
}

/** 一个事件现在能不能出现。返回 { ok, reason, actors }。 */
export function incidentLegality(state, def, context = {}) {
  const day = Math.max(1, int(state?.day, 1));
  const incidents = normalizeIncidents(state?.incidents);
  const pacing = context.pacing || incidents.pacing;
  const budget = PACING_BUDGETS[pacing] || PACING_BUDGETS.normal;
  const fail = (reason) => ({ ok: false, reason, actors: [] });
  if (def.channel !== context.channel) return fail('channel');
  if (Array.isArray(def.idols) && !def.idols.includes(state?.idolId)) return fail('idol');
  if (Array.isArray(def.days) && (day < def.days[0] || day > def.days[1])) return fail('day');
  const rest = isRestDay(day);
  if (def.channel !== 'phone' && Boolean(def.rest) !== rest) return fail('rest_day');
  if ((STYLE_WEIGHTS[pacing]?.[def.style] ?? 50) <= 0) return fail('style');
  if (def.channel === 'invite') {
    const slot = int(context.slotIndex, -1);
    if (!(def.slots || [0, 2, 3]).includes(slot)) return fail('slot');
    if (milestoneAt(day, slot)) return fail('milestone_slot');
  }
  if (def.channel === 'attach') {
    if (!(def.actions || []).includes(context.action)) return fail('action');
    if (Array.isArray(def.attributes) && !def.attributes.includes(context.attribute)) return fail('attribute');
  }
  if (def.needs?.present && context.present === false) return fail('present');
  if (def.minTrust && int(state?.stats?.trust, 0) < def.minTrust) return fail('trust');
  if (def.issue) {
    const stage = issueStageFor(state, def.issue.id);
    if (!stage || !def.issue.stages.includes(stage)) return fail('issue_stage');
  }
  const cooldown = def.cooldown ?? 2;
  if (incidents.history.some((row) => row.id === def.id && (def.once || day - row.day <= cooldown))) return fail(def.once ? 'once' : 'cooldown');
  const today = todayEntries(incidents, day);
  if (def.severity === 'moderate' && today.filter((row) => row.severity === 'moderate').length >= budget.moderate) return fail('moderate_budget');
  if (def.severity === 'major') {
    if (pacing === 'calm' || day < 3) return fail('major_pacing');
    if (incidents.history.some((row) => row.severity === 'major' && day - row.day <= 3)) return fail('major_cooldown');
  }
  if (def.channel !== 'phone') {
    const recent = incidents.history.filter((row) => row.channel === 'attach' || row.channel === 'invite').slice(-2);
    if (recent.length === 2 && recent.every((row) => row.category === def.category)) return fail('category_streak');
  }
  let actors = actorChoices(state, def, context);
  if (def.needs?.other) {
    actors = actors.filter((name) => today.filter((row) => row.actorId === name).length < 2);
    if (!actors.length) return fail('actor');
  }
  return { ok: true, reason: 'ok', actors };
}

function styleFactor(incidents, pacing, style) {
  const weights = STYLE_WEIGHTS[pacing] || STYLE_WEIGHTS.normal;
  let weight = weights[style] ?? 50;
  const recent = incidents.history.filter((row) => row.channel !== 'condition').slice(-2);
  if (recent.length === 2 && recent.every((row) => row.style === style)) weight /= 2;
  return weight / 50;
}

function incidentScore(state, def, incidents, pacing) {
  const day = Math.max(1, int(state?.day, 1));
  let score = def.weight ?? 8;
  const categoryUsed = incidents.history.some((row) => row.category === def.category && day - row.day <= 3);
  if (!categoryUsed) score += 5;
  if (def.issue?.boost) {
    const stage = issueStageFor(state, def.issue.id);
    if (stage === 'revealed' || stage === 'improving') score += def.issue.boost;
    else if (stage === 'hidden') score += Math.round(def.issue.boost / 3);
  }
  return score * styleFactor(incidents, pacing, def.style);
}

function pickModifiers(def, key) {
  const pool = [...(def.modifiers || [])].filter((id) => INCIDENT_MODIFIERS[id]);
  if (!pool.length) return [];
  const count = stableHash(`${key}|modifier-count`) % Math.min(3, pool.length + 1);
  return pool
    .map((id) => ({ id, rank: stableHash(`${key}|modifier|${id}`) }))
    .sort((left, right) => left.rank - right.rank)
    .slice(0, count)
    .map((row) => row.id);
}

function currentStat(state, key) {
  const preset = producePresetFor(state?.idolId);
  return Math.round((Number(preset?.[key]) || 0) + (Number(state?.stats?.[key]) || 0));
}

function statRoom(state, key) {
  const preset = producePresetFor(state?.idolId);
  const cap = Number(preset?.cap?.[key]);
  if (!Number.isFinite(cap)) return Infinity;
  return Math.max(0, cap - currentStat(state, key));
}

function pickAttribute(state, mode, fallback, key) {
  if (ATTRIBUTES.includes(mode)) return mode;
  if (mode === 'lowest') return [...ATTRIBUTES].sort((left, right) => currentStat(state, left) - currentStat(state, right))[0];
  if (mode === 'seed' || !ATTRIBUTES.includes(fallback)) return ATTRIBUTES[stableHash(`${key}|attr`) % 3];
  return fallback;
}

/** 把目录里的效果换成具体数值：attr 落到哪项属性、bond 给谁。 */
function resolveEffects(state, raw, { attribute = '', actorId = '', key = '' } = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const stats = { ...(source.stats || {}) };
  if (source.attr) {
    const target = pickAttribute(state, source.attrPick, attribute, key);
    stats[target] = (Number(stats[target]) || 0) + source.attr;
  }
  const bond = source.bond && actorId ? { [actorId]: source.bond } : {};
  return normalizeEffects({ stats, coins: source.coins, fame: source.fame, bond, issueNote: source.issueNote });
}

function buildInstance(state, def, context, key, actors) {
  const variant = stableHash(`${key}|variant`) % Math.max(1, def.variants.length);
  const actorId = def.needs?.other && actors.length ? actors[stableHash(`${key}|actor`) % actors.length] : '';
  const attribute = context.attribute || '';
  return normalizeInstance({
    id: def.id,
    channel: def.channel,
    variant,
    actorId,
    modifiers: pickModifiers(def, key),
    slotIndex: context.slotIndex ?? -1,
    action: context.action || '',
    attribute,
    locationId: def.locationId || context.locationId || '',
    effects: resolveEffects(state, def.effects, { attribute, actorId, key }),
    declineEffects: resolveEffects(state, def.declineEffects, { attribute, actorId, key: `${key}|decline` }),
    status: def.channel === 'attach' ? 'attached' : 'planned',
  });
}

/** 从合法候选里按分数可复现地挑一个，返回实例或 null。 */
export function selectIncident(state, context = {}, key = '') {
  const incidents = normalizeIncidents(state?.incidents);
  const pacing = context.pacing || incidents.pacing;
  const legal = [];
  for (const def of INCIDENTS) {
    const verdict = incidentLegality(state, def, { ...context, pacing });
    if (verdict.ok) legal.push({ def, actors: verdict.actors });
  }
  const chosen = weightedPick(legal, `${key}|pick`, (row) => incidentScore(state, row.def, incidents, pacing));
  return chosen ? buildInstance(state, chosen.def, context, key, chosen.actors) : null;
}

// ---------- 效果 ----------

/** 结算效果（属性不超过上限，体力、压力、好感在 0 到 100）。返回 { state, issueResult }。 */
export function applyIncidentEffects(state, effects) {
  const resolved = normalizeEffects(effects);
  const next = JSON.parse(JSON.stringify(state || {}));
  next.stats = next.stats || {};
  next.wallet = next.wallet || { coins: 0, fame: 0 };
  next.idolAffinity = next.idolAffinity && typeof next.idolAffinity === 'object' ? next.idolAffinity : {};
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  for (const [key, value] of Object.entries(resolved.stats)) {
    if (ATTRIBUTES.includes(key)) {
      const delta = value > 0 ? Math.min(value, statRoom(state, key)) : value;
      next.stats[key] = Math.max(0, (Number(next.stats[key]) || 0) + delta);
    } else {
      next.stats[key] = clamp((Number(next.stats[key]) || 0) + value, 0, 100);
    }
  }
  for (const [name, value] of Object.entries(resolved.bond)) {
    if (name === next.idolId) next.stats.trust = clamp((Number(next.stats.trust) || 0) + value, 0, 100);
    else next.idolAffinity[name] = clamp((Number(next.idolAffinity[name]) || 0) + value, -100, 100);
  }
  next.wallet.coins = Math.max(0, (Number(next.wallet.coins) || 0) + resolved.coins);
  next.wallet.fame = Math.max(0, (Number(next.wallet.fame) || 0) + resolved.fame);
  let issueResult = null;
  if (resolved.issueNote) {
    issueResult = applyIssueNote(next, resolved.issueNote.id, resolved.issueNote.text);
    return { state: issueResult.state, issueResult };
  }
  return { state: next, issueResult };
}

export function formatIncidentEffects(effects, { idolId = '' } = {}) {
  const resolved = normalizeEffects(effects);
  const parts = [];
  for (const [key, value] of Object.entries(resolved.stats)) parts.push(`${STAT_LABELS[key]} ${value > 0 ? '+' : ''}${value}`);
  for (const [name, value] of Object.entries(resolved.bond)) parts.push(`${name === idolId ? '好感' : `${name}好感`} ${value > 0 ? '+' : ''}${value}`);
  if (resolved.coins) parts.push(`初星币 ${resolved.coins > 0 ? '+' : ''}${resolved.coins}`);
  if (resolved.fame) parts.push(`知名度 ${resolved.fame > 0 ? '+' : ''}${resolved.fame}`);
  if (resolved.issueNote) parts.push('课题有进展');
  return parts.join(' · ');
}

function historyEntry(state, def, instance, outcome, extra = {}) {
  const idol = shortName(state?.idolId);
  const variant = def.variants[instance.variant] || def.variants[0];
  return normalizeHistoryEntry({
    day: state.day,
    id: def.id,
    channel: def.channel,
    category: def.category,
    style: def.style,
    severity: def.severity,
    actorId: instance.actorId,
    locationId: instance.locationId,
    slotIndex: instance.slotIndex,
    title: fill(variant.title, { idol, other: instance.actorId }),
    effectsText: formatIncidentEffects(instance.effects, { idolId: state.idolId }),
    outcome,
    ...extra,
  });
}

function pushHistory(incidents, entry) {
  return { ...incidents, history: [...incidents.history, entry].slice(-HISTORY_LIMIT) };
}

function replaceLastHistory(incidents, match, patch) {
  const history = [...incidents.history];
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (match(history[index])) {
      history[index] = { ...history[index], ...patch };
      break;
    }
  }
  return { ...incidents, history };
}

// ---------- 每天的计划 ----------

function conditionLegal(state, def) {
  const day = Math.max(1, int(state?.day, 1));
  if (Boolean(def.rest) !== isRestDay(day)) return false;
  if (Array.isArray(def.days) && (day < def.days[0] || day > def.days[1])) return false;
  if (Array.isArray(def.idols) && !def.idols.includes(state?.idolId)) return false;
  if (def.issue) {
    const stage = issueStageFor(state, def.issue.id);
    if (!stage || !def.issue.stages.includes(stage)) return false;
  }
  const incidents = normalizeIncidents(state?.incidents);
  // 同一个非平常状况三天内不重复
  if (!def.quiet && incidents.conditionLog.some((row) => row.id === def.id && day - row.day >= 1 && day - row.day <= 2)) return false;
  return true;
}

function conditionWeight(state, def) {
  let weight = def.weight ?? 8;
  if (def.issue?.boost) {
    const stage = issueStageFor(state, def.issue.id);
    if (stage === 'revealed' || stage === 'improving') weight += def.issue.boost;
  }
  return weight;
}

/**
 * 每天第一次调用时定下今天的节奏、今日状况、邀约（哪个时段）和夜里的消息，
 * 并结算今日状况的开场效果。同一天再调用原样返回。
 * 返回 { state, planned, condition, notice }。
 */
export function planIncidentDay(state, options = {}) {
  const day = Math.max(1, int(state?.day, 1));
  let incidents = normalizeIncidents(state?.incidents);
  if (incidents.day === day) return { state, planned: false, condition: conditionView(state), notice: '' };
  const seed = incidents.seed || text(options.seed, 40) || `s${Date.now().toString(36)}`;
  // 昨天没接也没拒的邀约：算作没回应。
  if (incidents.invite?.status === 'planned') {
    incidents = replaceLastHistory(incidents, (row) => row.id === incidents.invite.id && row.channel === 'invite', { outcome: 'ignored' });
  }
  const pacing = dayPacing({ ...state, incidents });
  incidents = { ...incidents, seed, day, pacing, invite: null, phone: null, attached: [] };
  let next = withIncidents(state, incidents);
  const key = `${seed}|${day}`;

  const condition = weightedPick(DAY_CONDITIONS.filter((def) => conditionLegal(next, def)), `${key}|condition`, (def) => conditionWeight(next, def));
  let notice = '';
  if (condition) {
    incidents = { ...incidents, condition: condition.id, conditionLog: [...incidents.conditionLog, { day, id: condition.id }].slice(-30) };
    next = withIncidents(next, incidents);
    if (condition.dayEffects) next = applyIncidentEffects(next, condition.dayEffects).state;
    if (!condition.quiet) {
      incidents = pushHistory(normalizeIncidents(next.incidents), normalizeHistoryEntry({
        day, id: condition.id, channel: 'condition', category: 'environment', style: '', severity: 'minor', title: fill(condition.title, { idol: shortName(state.idolId) }), outcome: 'applied',
      }));
      next = withIncidents(next, incidents);
      notice = `今日状况：${fill(condition.title, { idol: shortName(state.idolId) })}。${fill(condition.text, { idol: shortName(state.idolId) })}`;
    }
  }

  const budget = PACING_BUDGETS[pacing];
  if (budget.invite > 0 && roll(`${key}|invite-roll`) < budget.inviteChance) {
    const slots = [0, 1, 2, 3].sort((left, right) => stableHash(`${key}|slot|${left}`) - stableHash(`${key}|slot|${right}`));
    for (const slotIndex of slots) {
      const instance = selectIncident(next, { channel: 'invite', slotIndex, pacing, roster: options.roster }, `${key}|invite|${slotIndex}`);
      if (!instance) continue;
      incidents = normalizeIncidents(next.incidents);
      incidents = pushHistory({ ...incidents, invite: instance }, historyEntry(next, definition(instance.id), instance, 'offered'));
      next = withIncidents(next, incidents);
      break;
    }
  }

  const phoneForced = INCIDENTS.some((def) => def.channel === 'phone' && Array.isArray(def.days) && def.days[0] === day && incidentLegality(next, def, { channel: 'phone', pacing }).ok);
  if (phoneForced || roll(`${key}|phone-roll`) < PHONE_CHANCE) {
    const instance = selectIncident(next, { channel: 'phone', pacing }, `${key}|phone`);
    if (instance) {
      incidents = normalizeIncidents(next.incidents);
      incidents = pushHistory({ ...incidents, phone: instance }, historyEntry(next, definition(instance.id), instance, 'planned'));
      next = withIncidents(next, incidents);
    }
  }
  return { state: next, planned: true, condition: conditionView(next), notice };
}

// ---------- 今日状况 ----------

/** 今天的状况（平常的一天返回 null）。 */
export function conditionView(state) {
  const incidents = normalizeIncidents(state?.incidents);
  if (incidents.day !== int(state?.day, 0)) return null;
  const def = conditionDef(incidents.condition);
  if (!def || def.quiet) return null;
  const idol = shortName(state.idolId);
  return { ...def, title: fill(def.title, { idol }), text: fill(def.text, { idol }), prompt: fill(def.prompt, { idol }) };
}

/** 某一天的状况，日历用。 */
export function conditionOnDay(state, day) {
  const incidents = normalizeIncidents(state?.incidents);
  const row = [...incidents.conditionLog].reverse().find((item) => item.day === int(day, 0));
  const def = row ? conditionDef(row.id) : null;
  if (!def || def.quiet) return null;
  return { id: def.id, icon: def.icon, title: fill(def.title, { idol: shortName(state?.idolId) }) };
}

/** 今日状况对训练的影响：按属性放大成长（不超过上限），调整体力和压力消耗。 */
export function applyConditionToTraining(state, settlement) {
  const condition = conditionView(state);
  if (!condition || !settlement) return { settlement, note: '' };
  const rewards = { ...settlement.rewards };
  const costs = { ...settlement.costs };
  const notes = [];
  for (const key of ATTRIBUTES) {
    const factor = Number(condition.training?.[key]) || 1;
    if (factor === 1 || !(rewards[key] > 0)) continue;
    const boosted = Math.max(rewards[key], Math.min(Math.round(rewards[key] * factor), statRoom(state, key)));
    if (boosted !== rewards[key]) notes.push(`${key} ${boosted > rewards[key] ? '+' : ''}${boosted - rewards[key]}`);
    rewards[key] = boosted;
  }
  if (condition.staminaCost) {
    costs.stamina = Math.max(0, (Number(costs.stamina) || 0) + condition.staminaCost);
    notes.push(`体力消耗 +${condition.staminaCost}`);
  }
  if (condition.stressCost) {
    rewards.stress = (Number(rewards.stress) || 0) + condition.stressCost;
    notes.push(`压力 +${condition.stressCost}`);
  }
  return { settlement: { ...settlement, rewards, costs }, note: notes.length ? `${condition.title}：${notes.join('、')}` : '' };
}

/** 委托多给的初星币。 */
export function conditionCommissionBonus(state, coinsGained) {
  const condition = conditionView(state);
  const factor = Number(condition?.commission) || 1;
  if (factor <= 1 || !(coinsGained > 0)) return 0;
  return Math.round(coinsGained * (factor - 1));
}

/** 今天去不了这里（比如下雨时的户外）。返回原因或空字符串。 */
export function conditionBlocksLocation(state, locationId) {
  const condition = conditionView(state);
  if (!condition?.closed?.includes(locationId)) return '';
  return `${condition.title}，今天去不了这里。`;
}

export function conditionOutingTrust(state) {
  return int(conditionView(state)?.outingTrust, 0);
}

// ---------- 附着 ----------

/**
 * 训练、委托或外出时，看看会不会碰上一件事。碰上了就结算效果、记下来。
 * context：{ action, attribute, locationId, slotIndex, present, others, roster }。
 * 返回 { state, incident }，incident 是 incidentView 的结果或 null。
 */
export function rollAttachIncident(state, context = {}) {
  const day = Math.max(1, int(state?.day, 1));
  let incidents = normalizeIncidents(state?.incidents);
  if (incidents.day !== day) return { state, incident: null, issueResult: null };
  const budget = PACING_BUDGETS[incidents.pacing];
  const slotIndex = int(context.slotIndex, -1);
  if (incidents.attached.length >= budget.attach) return { state, incident: null, issueResult: null };
  if (incidents.attached.some((item) => item.slotIndex === slotIndex)) return { state, incident: null, issueResult: null };
  const key = `${incidents.seed}|${day}|${slotIndex}|${context.action}|${context.attribute || ''}|${context.locationId || ''}`;
  if (roll(`${key}|attach-roll`) >= budget.attachChance) return { state, incident: null, issueResult: null };
  const instance = selectIncident(state, { ...context, channel: 'attach', slotIndex }, key);
  if (!instance) return { state, incident: null, issueResult: null };
  const def = definition(instance.id);
  incidents = pushHistory({ ...incidents, attached: [...incidents.attached, instance] }, historyEntry(state, def, instance, 'attached'));
  const applied = applyIncidentEffects(withIncidents(state, incidents), instance.effects);
  return { state: applied.state, incident: incidentView(applied.state, instance), issueResult: applied.issueResult };
}

/** 这个时段附着过的事件（外出剧情要接着写它）。 */
export function attachedIncidentFor(state, { slotIndex, action } = {}) {
  const incidents = normalizeIncidents(state?.incidents);
  if (incidents.day !== int(state?.day, 0)) return null;
  const instance = incidents.attached.find((item) => item.slotIndex === int(slotIndex, -1) && (!action || item.action === action));
  return instance ? incidentView(state, instance) : null;
}

// ---------- 邀约 ----------

/** 这个时段有没有等着回应的邀约。 */
export function inviteForSlot(state, slotIndex) {
  const incidents = normalizeIncidents(state?.incidents);
  if (incidents.day !== int(state?.day, 0)) return null;
  const invite = incidents.invite;
  if (!invite || invite.status !== 'planned' || invite.slotIndex !== int(slotIndex, -1)) return null;
  return incidentView(state, invite);
}

/** 接受邀约：结算效果。返回 { state, incident, issueResult }。 */
export function acceptInvite(state, slotIndex) {
  const view = inviteForSlot(state, slotIndex);
  if (!view) return { state, incident: null, issueResult: null };
  let incidents = normalizeIncidents(state.incidents);
  incidents = replaceLastHistory({ ...incidents, invite: { ...incidents.invite, status: 'accepted' } }, (row) => row.id === view.id && row.channel === 'invite', { outcome: 'accepted' });
  const applied = applyIncidentEffects(withIncidents(state, incidents), view.instance.effects);
  return { state: applied.state, incident: incidentView(applied.state, { ...view.instance, status: 'accepted' }), issueResult: applied.issueResult };
}

/** 婉拒邀约（或者选了别的行动）：结算婉拒的效果。 */
export function declineInvite(state, slotIndex, { outcome = 'declined' } = {}) {
  const view = inviteForSlot(state, slotIndex);
  if (!view) return { state, incident: null };
  let incidents = normalizeIncidents(state.incidents);
  incidents = replaceLastHistory({ ...incidents, invite: { ...incidents.invite, status: outcome } }, (row) => row.id === view.id && row.channel === 'invite', { outcome });
  const applied = applyIncidentEffects(withIncidents(state, incidents), view.instance.declineEffects);
  return { state: applied.state, incident: view };
}

// ---------- 夜里的消息 ----------

export function duePhoneMessage(state) {
  const incidents = normalizeIncidents(state?.incidents);
  if (incidents.day !== int(state?.day, 0) || incidents.phone?.status !== 'planned') return null;
  return incidentView(state, incidents.phone);
}

/** 记下消息已送达。返回 { state, message }。 */
export function deliverPhoneMessage(state) {
  const view = duePhoneMessage(state);
  if (!view) return { state, message: null };
  let incidents = normalizeIncidents(state.incidents);
  incidents = replaceLastHistory({ ...incidents, phone: { ...incidents.phone, status: 'delivered' } }, (row) => row.id === view.id && row.channel === 'phone', { outcome: 'delivered', text: view.text });
  return { state: withIncidents(state, incidents), message: view };
}

// ---------- 展示与提示词 ----------

/** 一个实例的可读信息：标题、起因、同场的人、现场变量、效果文字。 */
export function incidentView(state, instance) {
  const def = definition(instance?.id);
  if (!def) return null;
  const idol = shortName(state?.idolId);
  const variant = def.variants[instance.variant] || def.variants[0];
  const other = instance.actorId;
  return {
    id: def.id,
    channel: def.channel,
    category: def.category,
    categoryLabel: INCIDENT_CATEGORIES[def.category] || '',
    style: def.style,
    severity: def.severity,
    title: fill(variant.title, { idol, other }),
    premise: fill(variant.premise || '', { idol, other }),
    text: fill(variant.idolText?.[state?.idolId] || variant.text || '', { idol, other }),
    fallback: (variant.fallback || []).map((line) => ({ ...line, zh: fill(line.zh, { idol, other }), ja: fill(line.ja || '', { idol, other }) })),
    actorId: other,
    modifiers: instance.modifiers.map((id) => INCIDENT_MODIFIERS[id]).filter(Boolean),
    locationId: instance.locationId,
    needsPresent: Boolean(def.needs?.present),
    acceptLabel: def.accept || '接受',
    declineLabel: def.decline || '婉拒',
    effectsText: formatIncidentEffects(instance.effects, { idolId: state?.idolId }),
    declineText: formatIncidentEffects(instance.declineEffects, { idolId: state?.idolId }),
    instance,
  };
}

/** 每轮交给 AI 的今日状况，以及昨晚她发来的消息（当天重大日程已结束时不再带入昨晚的考前消息）。 */
export function incidentPromptLine(state) {
  const lines = [];
  const condition = conditionView(state);
  if (condition?.prompt) lines.push(`【今天的状况】${condition.prompt}（前端已定。自然带进场景，不必每段都提。）`);
  const incidents = normalizeIncidents(state?.incidents);
  const day = int(state?.day, 0);
  const todayMilestone = milestoneOnDay(day);
  const todayMilestoneDone = Boolean(todayMilestone && normalizeCalendar(state?.calendar).records[todayMilestone.id]);
  const lastNight = !todayMilestoneDone
    ? incidents.history.find((row) => row.channel === 'phone' && row.outcome === 'delivered' && row.day === day - 1)
    : null;
  if (lastNight?.text) {
    lines.push(`【昨晚的消息】${shortName(state?.idolId)}昨晚发来 LINE：「${lastNight.text}」（发于第 ${day - 1} 日夜里，其中的「明天」指今天第 ${day} 日）。见面时可以自然接上，也可以不提。`);
  }
  return lines.join('\n');
}

/** 附着在外出或委托剧情里的事件说明。 */
export function incidentAttachLine(view) {
  if (!view) return '';
  const modifiers = view.modifiers.length ? `现场变量：${view.modifiers.join('；')}。` : '';
  return [
    `【这一次碰上的事】${view.title}：${view.premise}${modifiers}`,
    `这件事前端已经定下并结算（${view.effectsText || '没有数值变化'}）。让它自然发生在这段剧情里，人物按性格反应；不要改数值，不要另开支线，不要输出任何标记。`,
  ].join('\n');
}

/** 训练后附着的小戏、接受邀约后的戏：让 AI 写 3 到 5 个 beat。 */
export function buildIncidentScenePrompt(state, view, { kind = 'after_training', background = '', slotLabel = '', scenes = [], extra = '', present = true } = {}) {
  if (!view) return '';
  const idol = shortName(state?.idolId);
  const moment = kind === 'invite'
    ? `制作人接受了一个邀约：「${view.title}」，决定是「${view.acceptLabel}」。`
    : kind === 'after_training'
      ? `刚刚结束训练，制作人和${idol}还在练习室。`
      : '';
  const cast = [present ? `${state.idolId}（担当）` : '', view.actorId].filter(Boolean);
  const modifiers = view.modifiers.length ? `现场变量：${view.modifiers.join('；')}。` : '';
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒里的一小段戏。第 ${state.day} 日${slotLabel ? ` ${slotLabel}` : ''}。${moment}`,
    incidentPromptLine(state),
    extra,
    `在场的偶像（只有这些人能开口）：${cast.join('、') || '没有偶像在场，只写制作人的见闻'}。制作人也在场。`,
    `【这一段】写 3 到 5 个 <beat>：${view.title}。${view.premise}${modifiers}结果前端已经定了（${view.effectsText || '没有数值变化'}），写出经过和人物的反应，结尾停在一个能被记住的小细节上。`,
    '不要输出 <choice> 或任何标记，不要写数值。',
    beatRules(background, state.idolId, scenes),
  ].filter(Boolean).join('\n');
}

/** AI 没写成时播的模板戏。 */
export function buildIncidentFallbackScene(state, view, { background = '', present = true } = {}) {
  if (!view) return '';
  const scene = escapeBeat(background);
  const usable = view.fallback.filter((line) => present || line.who !== 'idol');
  const lines = usable.length ? usable : [{ who: 'narrator', zh: view.premise || view.title }];
  return lines.map((line) => {
    if (line.who === 'idol' || (line.who === 'other' && view.actorId)) {
      const speaker = line.who === 'idol' ? state.idolId : view.actorId;
      return `<beat speaker="${escapeBeat(speaker)}" cue="说话" face="自然" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line.zh)}</display><tts lang="ja">${escapeBeat(line.ja || '')}</tts></beat>`;
    }
    const speaker = line.who === 'producer' ? '制作人' : '旁白';
    return `<beat speaker="${speaker}" cue="idle" face="neutral" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line.zh)}</display></beat>`;
  }).join('\n');
}

/** 日志用：某一天发生过的事。 */
export function incidentLog(state, day = state?.day) {
  const incidents = normalizeIncidents(state?.incidents);
  const target = int(day, 0);
  const outcomes = { applied: '', attached: '', missed: '没有回应', offered: '没有回应', accepted: '接受了', declined: '婉拒了', ignored: '没有回应', planned: '还没收到', delivered: '收到了' };
  return incidents.history.filter((row) => row.day === target).map((row) => ({
    channel: row.channel,
    channelLabel: CHANNEL_LABELS[row.channel] || '',
    title: row.title,
    effectsText: ['declined', 'offered', 'ignored', 'missed'].includes(row.outcome) ? '' : row.effectsText,
    outcome: outcomes[row.outcome] ?? '',
    slotIndex: row.slotIndex,
    text: row.text,
  }));
}

export { ACTION_LABELS, SLOT_COUNT };
