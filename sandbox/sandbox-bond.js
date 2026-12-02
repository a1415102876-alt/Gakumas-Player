/**
 * 好感升级剧情（羁绊等级）。
 *
 * - 第 1 话（担当开场）是 Lv.1。之后每一话对应一个好感门槛，见 sandbox-bond-catalog.js。
 * - 好感涨到下一话的门槛就停住，要看完那一话才升级、才能继续涨（参考 Persona 的 Confidant 系统）。
 * - 有的话还要等日历上的日程结束（期中考试、初次公演）。
 * - 看完一话：她对制作人的态度变了（写进之后的提示词），解锁一个养成帮助。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
import { BOND_PERK_VALUES, BOND_RANKS } from './sandbox-bond-catalog.js?v=20261129-bond-v1';
import { milestoneById, normalizeCalendar } from './sandbox-calendar.js?v=20261128-issues-v1';
import { beatRules } from './sandbox-outing.js?v=20261125-calendar-v1';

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

function trustOf(state) {
  return Math.max(0, Math.min(100, int(state?.stats?.trust, 0)));
}

// ---------- 等级 ----------

/** 这个偶像的升级剧情（不含第 1 话）。没有数据的偶像返回空数组，整个系统就不起作用。 */
export function bondRanks(idolId) {
  return BOND_RANKS[idolId] || [];
}

export function bondSeenIds(state) {
  const seen = state?.flags?.bondSeen;
  return Array.isArray(seen) ? seen.map((id) => int(id, 0)).filter((id) => id > 0) : [];
}

function seenRanks(state) {
  const seen = new Set(bondSeenIds(state));
  return bondRanks(state?.idolId).filter((rank) => seen.has(rank.id));
}

/** 羁绊等级：第 1 话算 Lv.1，之后每看完一话 +1。 */
export function bondLevel(state) {
  return 1 + seenRanks(state).length;
}

/** 下一话（按顺序第一个没看过的）。 */
export function nextBondRank(state) {
  const seen = new Set(bondSeenIds(state));
  return bondRanks(state?.idolId).find((rank) => !seen.has(rank.id)) || null;
}

function conditionMet(state, rank) {
  const milestone = rank?.requires?.milestone;
  if (!milestone) return true;
  return Boolean(normalizeCalendar(state?.calendar).records[milestone]);
}

function conditionHint(rank) {
  const milestone = rank?.requires?.milestone;
  if (!milestone) return '';
  return text(rank.requires.hint, 30) || `${milestoneById(milestone)?.label || '日程'}之后`;
}

/**
 * 下一话现在能不能看。
 * status：ready 可以看 / need_trust 好感还不够 / need_condition 好感够了，还要等日程。
 */
export function bondRankStatus(state, rank = nextBondRank(state)) {
  if (!rank) return null;
  const trust = trustOf(state);
  if (trust < rank.threshold) {
    return { rank, status: 'need_trust', ready: false, reason: `好感到 ${rank.threshold} 解锁（现在 ${trust}）` };
  }
  if (!conditionMet(state, rank)) {
    return { rank, status: 'need_condition', ready: false, reason: `${conditionHint(rank)}解锁` };
  }
  return { rank, status: 'ready', ready: true, reason: '' };
}

/** 好感的上限：停在下一话的门槛上。 */
export function bondTrustCap(state) {
  const next = nextBondRank(state);
  return next ? next.threshold : 100;
}

/**
 * 把好感压在上限以内。只拦住往上涨，不会把已经超过上限的旧存档往下扣。
 * previousTrust：这次变化之前的好感。
 */
export function capBondTrust(next, previousTrust = 0) {
  if (!bondRanks(next?.idolId).length) return next;
  const trust = trustOf(next);
  const cap = Math.max(bondTrustCap(next), Math.max(0, int(previousTrust, 0)));
  if (trust <= cap) return next;
  return { ...next, stats: { ...next.stats, trust: cap } };
}

/** 好感停在门槛上、在等升级剧情。 */
export function bondTrustCapped(state) {
  const next = nextBondRank(state);
  return Boolean(next && trustOf(state) >= next.threshold);
}

// ---------- 看过的话 ----------

export function bondLog(state) {
  const log = Array.isArray(state?.bond?.log) ? state.bond.log : [];
  return log
    .filter((entry) => entry && int(entry.id, 0) > 0)
    .map((entry) => ({ id: int(entry.id, 0), day: Math.max(1, int(entry.day, 1)), title: text(entry.title, 40), memory: text(entry.memory, 120) }));
}

/** 看完一话：记下来，升级。 */
export function markBondRankSeen(state, rank, { day = state?.day, memory = '' } = {}) {
  if (!rank) return state;
  const seen = new Set(bondSeenIds(state));
  seen.add(rank.id);
  const log = bondLog(state).filter((entry) => entry.id !== rank.id);
  log.push({ id: rank.id, day: Math.max(1, int(day, 1)), title: rank.title, memory: text(memory, 120) || text(rank.relation, 60) });
  return {
    ...state,
    flags: { ...(state?.flags || {}), bondSeen: [...seen] },
    bond: { ...(state?.bond || {}), log },
  };
}

// ---------- 养成帮助 ----------

export function bondPerkIds(state) {
  return seenRanks(state).map((rank) => rank.perk?.id).filter(Boolean);
}

/** 解锁了就返回数值，没解锁返回 0。 */
export function bondPerkValue(state, id) {
  return bondPerkIds(state).includes(id) ? Number(BOND_PERK_VALUES[id]) || 0 : 0;
}

// ---------- 提示词 ----------

/** 写进之后所有对话的一段：看过哪几话、她现在对制作人是什么态度。 */
export function bondContextLine(state) {
  const ranks = seenRanks(state);
  if (!ranks.length) return '';
  const idol = shortName(state?.idolId);
  const log = new Map(bondLog(state).map((entry) => [entry.id, entry]));
  const latest = ranks.at(-1);
  return [
    `【羁绊 Lv.${bondLevel(state)}】已经发生的好感度剧情：${ranks.map((rank) => `第${rank.id}话《${rank.title}》${log.get(rank.id)?.memory ? `（${log.get(rank.id).memory}）` : ''}`).join('；')}。这些已经演过，不要再演一遍。`,
    `${idol}现在对制作人的态度：${latest.relation}`,
  ].join('\n');
}

/**
 * 升级剧情的提示词。
 * aiContext：sandbox-affinity.js 的 buildSandboxAiContext 输出（前端状态、记忆、训练、课题）。
 */
export function buildBondEpisodePrompt(state, rank, { aiContext = '', background = '', locationLabel = '', scenes = [] } = {}) {
  if (!rank) return '';
  const idol = shortName(state?.idolId);
  const level = bondLevel(state);
  // 通用上下文里让 AI 判断好感增减的几行不要：升级剧情的好感由前端按等级处理。
  const context = String(aiContext || '').split('\n').filter((line) => !/relationship_update|好感度由前端统计/.test(line)).join('\n');
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写${state.idolId}的好感度剧情第${rank.id}话《${rank.title}》（羁绊 Lv.${level} → Lv.${level + 1}），不是日常闲聊。这是她和制作人的关系往前走一步的一话。`,
    context,
    `【这一话】好感度 ${rank.threshold} · ${rank.stage}${locationLabel ? ` · 地点：${locationLabel}` : ''}`,
    `【剧情种子】${rank.seed}`,
    `【这一话之后】${idol}对制作人的态度会变成：${rank.relation}`,
    '要把这个变化演出来：开头还是之前的距离感，经过这一话里的事，结尾落在新的关系上。',
    '【要接上的事】种子只给矛盾结构和锚点。具体的事要从沙盒里已经发生过的事里找：最近的训练、课题、往日记忆、委托和日程。种子和沙盒现状冲突时以现状为准，还没到的日程不要写成已经发生。不要复述原作台词。',
    `【写法】一次写完，写 12 到 20 个 <beat>。主要是${idol}和制作人的对话，可以有旁白；制作人的台词也写出来，不要让玩家做选择。不要写数值，不要输出 <choice>、<relationship_update> 或任何别的标记。`,
    '全部 beat 之后另起一行写 <bond_memory>一句话：这一话里两人之间发生了什么、关系怎么变了，30 字以内</bond_memory>。',
    beatRules(background, state.idolId, scenes),
    'cue 只用这些中文：说话、吃惊、询问、疑问、思考、害羞、得意、干劲、点头、摇头、鞠躬。吃惊、害羞、得意、干劲、询问自带表情，不要再写 face。',
    'face 只在 cue="说话" 时使用：高兴、惊讶、害羞、困扰、自然、难过、生气。',
  ].filter(Boolean).join('\n');
}

/** 拆出 <bond_memory>，剩下的是剧本。 */
export function extractBondMemory(raw) {
  const source = String(raw ?? '');
  const match = source.match(/<bond_memory>([\s\S]*?)<\/bond_memory>/i);
  const memory = match ? text(match[1].replace(/<[^>]*>/g, ''), 120) : '';
  const script = source.replace(/<bond_memory>[\s\S]*?<\/bond_memory>/gi, '').trim();
  return { memory, script };
}

// ---------- 界面 ----------

/** 升级后弹出的卡片。 */
export function bondRankUpView(state, rank) {
  if (!rank) return null;
  return {
    level: bondLevel(state),
    title: rank.title,
    stage: rank.stage,
    perkLabel: rank.perk?.label || '',
    perkText: rank.perk?.text || '',
    relation: rank.relation,
  };
}

/** 主页左侧的提示：好感到门槛了。 */
export function bondHookView(state) {
  const status = bondRankStatus(state);
  if (!status || status.status === 'need_trust') return null;
  return {
    ready: status.ready,
    level: bondLevel(state),
    title: status.rank.title,
    hint: status.ready ? '' : status.reason,
  };
}

/** 日志里的羁绊一栏。 */
export function bondJournalView(state) {
  const seen = new Set(bondSeenIds(state));
  const log = new Map(bondLog(state).map((entry) => [entry.id, entry]));
  const next = nextBondRank(state);
  const nextStatus = bondRankStatus(state, next);
  const ranks = bondRanks(state?.idolId).map((rank, index) => {
    const condition = conditionHint(rank);
    let status = 'locked';
    let reason = `好感 ${rank.threshold}${condition ? ` · ${condition}` : ''}`;
    if (seen.has(rank.id)) {
      status = 'seen';
      reason = log.get(rank.id)?.memory || '';
    } else if (next && rank.id === next.id) {
      status = nextStatus.status;
      reason = nextStatus.ready ? '可以观看：在时段里选「羁绊剧情」' : nextStatus.reason;
    }
    return {
      id: rank.id,
      level: index + 2,
      threshold: rank.threshold,
      title: rank.title,
      stage: rank.stage,
      status,
      reason,
      perkLabel: rank.perk?.label || '',
      perkText: rank.perk?.text || '',
      day: log.get(rank.id)?.day || 0,
    };
  });
  return { level: bondLevel(state), trust: trustOf(state), cap: bondTrustCap(state), capped: bondTrustCapped(state), ranks };
}
