/**
 * 支线剧情的数据结构与纯函数。
 *
 * 一条支线走这条链路：
 *   线索（手机上可见） → 触发（到场 / 捡到触发物 / 回复私聊） → 结算（可带分支） → 奖励
 *
 * 状态流转：
 *   hidden ──线索公开──▶ hinted ──触发──▶ triggered ──结算──▶ settled
 *      │                    │                 │
 *      └──────触发窗口过了──┴──结算窗口过了───┴──▶ missed
 *   一天结束时，还没结算的支线一律变成 expired，进入存档。
 *
 * 分工：AI 只写文字（标题、线索、选项文案、错过后的余波）。
 * 地点 ID、时间窗口、触发物刷新点和奖励由前端决定，或者由前端校验后才接受。
 * 字段不合法时整条支线丢弃，不做猜测性修复。
 *
 * 存档里的位置（尚未接入 sandbox-core.js）：
 *   state.sideStories       今天的支线板 SideStoryBoard
 *   state.sideStoryArchive  已结束的支线 ArchivedSideStory[]
 *   state.inventory         持有的触发物 InventoryEntry[]
 *   state.idolAffinity      担当以外偶像的好感 { [偶像名]: 0..100 }。担当的好感仍在 state.stats.trust。
 */
import { canonicalStoryIdol, canonicalStoryLocation } from './sandbox-story-guide.js?v=20261125-calendar-v1';

// ---------- 常量 ----------

export const SIDE_STORY_KINDS = Object.freeze(['meetup', 'item', 'request']);
export const SIDE_STORY_STATUSES = Object.freeze(['hidden', 'hinted', 'triggered', 'settled', 'missed', 'expired']);
export const CLUE_CHANNELS = Object.freeze(['today', 'feed', 'board', 'dm']);
export const TRIGGER_TYPES = Object.freeze(['arrive', 'pickup', 'message']);
export const PRODUCED_PRESENCE = Object.freeze(['any', 'with', 'without']);
export const INVENTORY_STATUSES = Object.freeze(['held', 'delivered', 'expired']);

export const CHANNEL_AUTHORS = Object.freeze({
  today: 'Hatsuboshi Today',
  board: '匿名',
});

const DAY_START = 8 * 60;
const DAY_END = 24 * 60;
const GRID = 15;
const WINDOW_MIN = 30;
/** 窗口最长时长：赴约是一场戏，触发物会在原地放一阵，送还可以拖到傍晚。 */
// 赴约窗口最长是一个完整时段（上午 08:00-12:00）。
export const WINDOW_MAX = Object.freeze({ meetup: 240, trigger: 240, settle: 480 });
const BOARD_LIMIT = 4;
const CLUE_LIMIT = 4;
const REPLY_LIMIT = 3;
const CHOICE_LIMIT = 3;
const ARCHIVE_LIMIT = 60;
const INVENTORY_LIMIT = 20;

/** 奖励上限。支线是日常调味，单条不应超过一节课（约 +65）的收益。 */
export const SIDE_STORY_REWARD_LIMITS = Object.freeze({
  stat: 30,
  bondMin: -5,
  bondMax: 10,
  coins: 300,
  fame: 5,
});

// ---------- 类型 ----------

/**
 * @typedef {{ start: number, end: number }} TimeWindow  游戏内分钟，15 分钟一格，08:00–24:00。
 *
 * @typedef {object} Clue
 * @property {string} id
 * @property {'today'|'feed'|'board'|'dm'} channel  Hatsuboshi Today / 初星朋友圈 / 匿名墙 / 私聊
 * @property {string} author     偶像名；today 固定为 Hatsuboshi Today，board 固定为 匿名
 * @property {string} text
 * @property {{ author: string, text: string }[]} replies  朋友圈评论，最多 3 条
 * @property {number} revealAt   几点起在手机上可见
 *
 * @typedef {object} Trigger
 * @property {'arrive'|'pickup'|'message'} type
 * @property {string} locationId  arrive / pickup 必填；message 为空
 * @property {TimeWindow} window
 * @property {'any'|'with'|'without'} producedPresence  担当是否必须跟着
 *
 * @typedef {object} SideItem  触发物
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {string} owner       失主（偶像名）
 *
 * @typedef {object} Settle
 * @property {string} locationId
 * @property {TimeWindow} window
 * @property {boolean} requiresItem
 *
 * @typedef {object} Reward
 * @property {{ Vo?: number, Da?: number, Vi?: number }} produced  担当的能力
 * @property {Record<string, number>} bond   偶像名 → 好感变化
 * @property {number} coins
 * @property {number} fame
 *
 * @typedef {object} Choice
 * @property {string} id
 * @property {string} label
 * @property {Reward} rewards  在基础奖励之上叠加
 *
 * @typedef {object} SideStory
 * @property {string} id
 * @property {number} day
 * @property {'meetup'|'item'|'request'} kind
 * @property {{ source: 'story_guide'|'private_chat'|'template', ref: string }} origin
 * @property {string} title
 * @property {string[]} cast       1–3 人
 * @property {string} premise      只给 AI 看，玩家看不到
 * @property {Clue[]} clues
 * @property {Trigger} trigger
 * @property {SideItem|null} item  kind 为 item 时必填
 * @property {Settle|null} settle  为 null 时在触发地点当场结算
 * @property {Choice[]} choices    为空时只有一种结局
 * @property {Reward} rewards      基础奖励
 * @property {string} missedBrief  错过后的余波，用于晚上的朋友圈或日志
 * @property {'hidden'|'hinted'|'triggered'|'settled'|'missed'|'expired'} status
 * @property {{ triggeredAt: number|null, settledAt: number|null, choiceId: string, outcome: string }} progress
 *
 * @typedef {{ day: number, items: SideStory[] }} SideStoryBoard
 *
 * @typedef {object} InventoryEntry
 * @property {string} itemId
 * @property {string} sideStoryId
 * @property {string} name
 * @property {string} description
 * @property {string} owner
 * @property {{ day: number, minutes: number }} pickedAt
 * @property {'held'|'delivered'|'expired'} status
 *
 * @typedef {object} ArchivedSideStory
 * @property {string} id
 * @property {number} day
 * @property {string} title
 * @property {string[]} cast
 * @property {'settled'|'missed'|'expired'} status
 * @property {string} choiceId
 * @property {string} outcome     结算后的一句话；错过时为 missedBrief
 */

// ---------- 小工具 ----------

function text(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function int(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, int(value)));
}

function dayNumber(value) {
  return Math.max(1, int(value, 1));
}

function pick(list, value, fallback) {
  return list.includes(value) ? value : fallback;
}

function parseClock(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const match = text(value, 8).match(/^(\d{1,2})\s*[:：]\s*(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function onGrid(minutes) {
  return Number.isInteger(minutes) && minutes % GRID === 0;
}

/** 窗口必须对齐 15 分钟、落在 08:00–24:00、长度在 30 分钟到 max 之间。不合法返回 null。 */
export function normalizeWindow(raw, max = WINDOW_MAX.meetup) {
  if (!raw || typeof raw !== 'object') return null;
  const start = parseClock(raw.start);
  const end = parseClock(raw.end);
  if (start == null || end == null || !onGrid(start) || !onGrid(end)) return null;
  if (start < DAY_START || end > DAY_END) return null;
  const length = end - start;
  if (length < WINDOW_MIN || length > max) return null;
  return { start, end };
}

function idol(value) {
  return canonicalStoryIdol(value);
}

function location(value) {
  return canonicalStoryLocation(value);
}

// ---------- 奖励 ----------

export function emptyReward() {
  return { produced: {}, bond: {}, coins: 0, fame: 0 };
}

export function normalizeReward(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const limits = SIDE_STORY_REWARD_LIMITS;
  const produced = {};
  for (const key of ['Vo', 'Da', 'Vi']) {
    const value = clamp(source.produced?.[key], 0, limits.stat);
    if (value) produced[key] = value;
  }
  const bond = {};
  for (const [name, delta] of Object.entries(source.bond && typeof source.bond === 'object' ? source.bond : {})) {
    const who = idol(name);
    const value = clamp(delta, limits.bondMin, limits.bondMax);
    if (who && value) bond[who] = value;
  }
  return {
    produced,
    bond,
    coins: clamp(source.coins, 0, limits.coins),
    fame: clamp(source.fame, 0, limits.fame),
  };
}

/** 基础奖励 + 分支奖励，再按上限截断。 */
export function combineRewards(base, extra) {
  const a = normalizeReward(base);
  const b = normalizeReward(extra);
  const bond = { ...a.bond };
  for (const [name, delta] of Object.entries(b.bond)) bond[name] = (bond[name] || 0) + delta;
  return normalizeReward({
    produced: { Vo: (a.produced.Vo || 0) + (b.produced.Vo || 0), Da: (a.produced.Da || 0) + (b.produced.Da || 0), Vi: (a.produced.Vi || 0) + (b.produced.Vi || 0) },
    bond,
    coins: a.coins + b.coins,
    fame: a.fame + b.fame,
  });
}

// ---------- 单条支线 ----------

function normalizeClue(raw, index, cast) {
  if (!raw || typeof raw !== 'object') return null;
  const channel = pick(CLUE_CHANNELS, text(raw.channel, 12), '');
  const body = text(raw.text, 120);
  if (!channel || !body) return null;
  const author = CHANNEL_AUTHORS[channel] || idol(raw.author);
  if (!author) return null;
  if ((channel === 'feed' || channel === 'dm') && !cast.includes(author)) return null;
  const revealAt = parseClock(raw.revealAt);
  const replies = [];
  if (channel === 'feed') {
    for (const reply of Array.isArray(raw.replies) ? raw.replies : []) {
      const who = idol(reply?.author);
      const line = text(reply?.text, 60);
      if (who && line && replies.length < REPLY_LIMIT) replies.push({ author: who, text: line });
    }
  }
  return {
    id: text(raw.id, 24) || `clue-${index + 1}`,
    channel,
    author,
    text: body,
    replies,
    revealAt: revealAt != null && onGrid(revealAt) && revealAt >= DAY_START && revealAt < DAY_END ? revealAt : DAY_START,
  };
}

function normalizeTrigger(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = pick(TRIGGER_TYPES, text(raw.type, 12), '');
  const window = normalizeWindow(raw.window, type === 'arrive' ? WINDOW_MAX.meetup : WINDOW_MAX.trigger);
  if (!type || !window) return null;
  const locationId = type === 'message' ? '' : location(raw.locationId);
  if (type !== 'message' && !locationId) return null;
  return {
    type,
    locationId,
    window,
    producedPresence: pick(PRODUCED_PRESENCE, text(raw.producedPresence, 12), 'any'),
  };
}

function normalizeItem(raw, id) {
  if (!raw || typeof raw !== 'object') return null;
  const name = text(raw.name, 16);
  const owner = idol(raw.owner);
  if (!name || !owner) return null;
  return {
    id: text(raw.id, 32) || `${id}-item`,
    name,
    description: text(raw.description, 80),
    owner,
  };
}

function normalizeSettle(raw, trigger) {
  if (!raw || typeof raw !== 'object') return null;
  const locationId = location(raw.locationId);
  const window = normalizeWindow(raw.window, WINDOW_MAX.settle);
  if (!locationId || !window) return undefined;
  // 结算不能早于触发窗口开始，否则玩家无论怎么走都来不及。
  if (window.end <= trigger.window.start) return undefined;
  return { locationId, window, requiresItem: Boolean(raw.requiresItem) };
}

function normalizeChoices(raw) {
  const choices = [];
  for (const [index, item] of (Array.isArray(raw) ? raw : []).entries()) {
    const label = text(item?.label, 40);
    if (!label || choices.some((choice) => choice.label === label)) continue;
    choices.push({ id: text(item?.id, 16) || `c${index + 1}`, label, rewards: normalizeReward(item?.rewards) });
    if (choices.length >= CHOICE_LIMIT) break;
  }
  // 只有一个选项等于没有选择。
  return choices.length >= 2 ? choices : [];
}

function normalizeProgress(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const at = (value) => (value == null || !Number.isFinite(Number(value)) ? null : clamp(value, 0, DAY_END));
  return {
    triggeredAt: at(source.triggeredAt),
    settledAt: at(source.settledAt),
    choiceId: text(source.choiceId, 16),
    outcome: text(source.outcome, 120),
  };
}

/**
 * 校验并整理一条支线。任何机制字段不合法都返回 null。
 * @returns {SideStory|null}
 */
export function normalizeSideStory(raw, { day = 1, index = 0 } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const storyDay = dayNumber(raw.day ?? day);
  const id = text(raw.id, 32) || `ss-${storyDay}-${index + 1}`;
  const kind = pick(SIDE_STORY_KINDS, text(raw.kind, 12), '');
  const title = text(raw.title, 16);
  const cast = [];
  for (const name of Array.isArray(raw.cast) ? raw.cast : []) {
    const who = idol(name);
    if (who && !cast.includes(who)) cast.push(who);
  }
  if (!kind || !title || cast.length < 1 || cast.length > 3) return null;

  const trigger = normalizeTrigger(raw.trigger);
  if (!trigger) return null;
  if (kind === 'item' && trigger.type !== 'pickup') return null;
  if (kind === 'request' && trigger.type !== 'message') return null;
  if (kind === 'meetup' && trigger.type !== 'arrive') return null;

  const item = kind === 'item' ? normalizeItem(raw.item, id) : null;
  if (kind === 'item' && !item) return null;

  const settle = raw.settle == null ? null : normalizeSettle(raw.settle, trigger);
  if (settle === undefined) return null;
  // 捡到东西之后总得送到某个地方；私聊委托也需要一个见面地点。
  if ((kind === 'item' || kind === 'request') && !settle) return null;
  if (settle && kind === 'item') settle.requiresItem = true;

  const clues = [];
  for (const [clueIndex, clue] of (Array.isArray(raw.clues) ? raw.clues : []).entries()) {
    const normalized = normalizeClue(clue, clueIndex, cast);
    if (normalized) clues.push(normalized);
    if (clues.length >= CLUE_LIMIT) break;
  }
  // 没有线索的支线只能靠碰运气，违背这套系统的初衷。
  if (!clues.length) return null;
  if (kind === 'request' && !clues.some((clue) => clue.channel === 'dm')) return null;

  const origin = raw.origin && typeof raw.origin === 'object' ? raw.origin : {};
  return {
    id,
    day: storyDay,
    kind,
    origin: {
      source: pick(['story_guide', 'private_chat', 'template'], text(origin.source, 16), 'story_guide'),
      ref: text(origin.ref, 32),
    },
    title,
    cast,
    premise: text(raw.premise, 160),
    clues,
    trigger,
    item,
    settle,
    choices: normalizeChoices(raw.choices),
    rewards: normalizeReward(raw.rewards),
    missedBrief: text(raw.missedBrief, 120),
    status: pick(SIDE_STORY_STATUSES, text(raw.status, 12), 'hidden'),
    progress: normalizeProgress(raw.progress),
  };
}

// ---------- 支线板 ----------

/** @returns {SideStoryBoard} */
export function emptySideStoryBoard(day = 1) {
  return { day: dayNumber(day), items: [] };
}

/** @returns {SideStoryBoard} */
export function normalizeSideStoryBoard(raw, day = 1) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const boardDay = dayNumber(source.day ?? day);
  const items = [];
  const ids = new Set();
  for (const [index, item] of (Array.isArray(source.items) ? source.items : []).entries()) {
    const story = normalizeSideStory(item, { day: boardDay, index });
    if (!story || story.day !== boardDay || ids.has(story.id)) continue;
    ids.add(story.id);
    items.push(story);
    if (items.length >= BOARD_LIMIT) break;
  }
  return { day: boardDay, items };
}

function cloneBoard(board) {
  return JSON.parse(JSON.stringify(normalizeSideStoryBoard(board, board?.day)));
}

function isOpen(story) {
  return story.status === 'hidden' || story.status === 'hinted' || story.status === 'triggered';
}

/**
 * 时间推进后调用：公开到点的线索，把错过窗口的支线标成 missed。
 * @returns {{ board: SideStoryBoard, hinted: string[], missed: string[] }}
 */
export function refreshSideStoryClock(board, minutes) {
  const next = cloneBoard(board);
  const now = int(minutes, DAY_START);
  const hinted = [];
  const missed = [];
  for (const story of next.items) {
    if (story.status === 'hidden' && story.clues.some((clue) => clue.revealAt <= now)) {
      story.status = 'hinted';
      hinted.push(story.id);
    }
    if (!isOpen(story)) continue;
    if (story.status !== 'triggered' && now >= story.trigger.window.end) {
      story.status = 'missed';
      missed.push(story.id);
    } else if (story.status === 'triggered' && story.settle && now >= story.settle.window.end) {
      story.status = 'missed';
      missed.push(story.id);
    }
  }
  return { board: next, hinted, missed };
}

/** 手机上当前能看到的线索，按渠道分组，晚公开的在前。 */
export function visibleClues(board, minutes) {
  const now = int(minutes, DAY_START);
  const groups = Object.fromEntries(CLUE_CHANNELS.map((channel) => [channel, []]));
  for (const story of normalizeSideStoryBoard(board, board?.day).items) {
    for (const clue of story.clues) {
      if (clue.revealAt <= now) groups[clue.channel].push({ ...clue, sideStoryId: story.id, status: story.status });
    }
  }
  for (const list of Object.values(groups)) list.sort((a, b) => b.revealAt - a.revealAt);
  return groups;
}

function inWindow(window, minutes) {
  return minutes >= window.start && minutes < window.end;
}

function presenceAllows(rule, producedPresent) {
  if (rule === 'with') return Boolean(producedPresent);
  if (rule === 'without') return !producedPresent;
  return true;
}

/**
 * 玩家到达某地或在某地停留时调用，找出此刻能发生的支线。
 * 同一时刻最多返回一条：先结算，后触发，按支线板顺序。
 * @returns {{ story: SideStory, phase: 'trigger'|'settle' } | null}
 */
export function sideStoryAt(board, { locationId = '', minutes = DAY_START, producedPresent = false, inventory = [] } = {}) {
  const place = location(locationId);
  if (!place) return null;
  const now = int(minutes, DAY_START);
  const held = new Set(normalizeInventory(inventory).filter((entry) => entry.status === 'held').map((entry) => entry.sideStoryId));
  const stories = normalizeSideStoryBoard(board, board?.day).items;
  for (const story of stories) {
    if (story.status !== 'triggered' || !story.settle) continue;
    if (story.settle.locationId !== place || !inWindow(story.settle.window, now)) continue;
    if (story.settle.requiresItem && !held.has(story.id)) continue;
    return { story, phase: 'settle' };
  }
  for (const story of stories) {
    if (story.status !== 'hidden' && story.status !== 'hinted') continue;
    if (story.trigger.type === 'message') continue;
    if (story.trigger.locationId !== place || !inWindow(story.trigger.window, now)) continue;
    if (!presenceAllows(story.trigger.producedPresence, producedPresent)) continue;
    return { story, phase: 'trigger' };
  }
  return null;
}

function updateStory(board, id, update) {
  const next = cloneBoard(board);
  const story = next.items.find((item) => item.id === id);
  if (!story) return { ok: false, reason: 'missing', board: next };
  const result = update(story);
  if (result) return { ok: false, reason: result, board: normalizeSideStoryBoard(board, board?.day) };
  return { ok: true, board: next, story: { ...story } };
}

/**
 * 标记触发。kind 为 item 时同时把触发物放进背包。
 * @returns {{ ok: boolean, reason?: string, board: SideStoryBoard, inventory: InventoryEntry[], story?: SideStory }}
 */
export function triggerSideStory(board, id, { day = 1, minutes = DAY_START, inventory = [] } = {}) {
  let pickedItem = null;
  const result = updateStory(board, id, (story) => {
    if (story.status !== 'hidden' && story.status !== 'hinted') return 'not_open';
    story.status = 'triggered';
    story.progress.triggeredAt = clamp(minutes, 0, DAY_END);
    if (story.item) pickedItem = { story, item: story.item };
    return '';
  });
  let nextInventory = normalizeInventory(inventory);
  if (result.ok && pickedItem) {
    nextInventory = normalizeInventory([...nextInventory, {
      itemId: pickedItem.item.id,
      sideStoryId: pickedItem.story.id,
      name: pickedItem.item.name,
      description: pickedItem.item.description,
      owner: pickedItem.item.owner,
      pickedAt: { day: dayNumber(day), minutes: clamp(minutes, 0, DAY_END) },
      status: 'held',
    }]);
  }
  return { ...result, inventory: nextInventory };
}

/**
 * 结算支线并把奖励写进存档。state 至少需要 sideStories、stats、wallet、idolAffinity、inventory。
 * 奖励 = 基础奖励 + 所选分支奖励 + extraRewards，每一步都按上限截断。
 * 担当的好感写进 stats.trust，其他偶像写进 idolAffinity。
 */
export function settleSideStory(state, id, { choiceId = '', minutes, outcome = '', extraRewards = null } = {}) {
  const source = state && typeof state === 'object' ? state : {};
  const board = normalizeSideStoryBoard(source.sideStories, source.day);
  const story = board.items.find((item) => item.id === id);
  if (!story) return { ok: false, reason: 'missing', state: source };
  // 没有 settle 的支线（当场结算）也要先 triggerSideStory，再在开场演完后结算。
  if (story.status !== 'triggered') return { ok: false, reason: 'not_triggered', state: source };
  const choice = story.choices.find((item) => item.id === choiceId) || null;
  if (story.choices.length && !choice) return { ok: false, reason: 'choice_required', state: source };
  // extraRewards 由前端按现场情况追加，例如担当跟着一起来时的能力加成。
  const rewards = combineRewards(combineRewards(story.rewards, choice?.rewards), extraRewards);
  const now = clamp(minutes ?? source.time?.clockMinutes ?? DAY_START, 0, DAY_END);

  const next = JSON.parse(JSON.stringify(source));
  next.stats = { ...(next.stats || {}) };
  next.wallet = { coins: 0, fame: 0, ...(next.wallet || {}) };
  next.idolAffinity = normalizeIdolAffinity(next.idolAffinity);
  for (const [key, delta] of Object.entries(rewards.produced)) next.stats[key] = Math.max(0, int(next.stats[key]) + delta);
  const produced = idol(next.idolId);
  for (const [name, delta] of Object.entries(rewards.bond)) {
    if (name === produced) next.stats.trust = clamp(int(next.stats.trust) + delta, 0, 100);
    else next.idolAffinity[name] = clamp((next.idolAffinity[name] || 0) + delta, 0, 100);
  }
  next.wallet.coins = Math.max(0, int(next.wallet.coins) + rewards.coins);
  next.wallet.fame = Math.max(0, int(next.wallet.fame) + rewards.fame);
  next.inventory = normalizeInventory(next.inventory).map((entry) => (
    entry.sideStoryId === id && entry.status === 'held' ? { ...entry, status: 'delivered' } : entry
  ));
  const settledBoard = cloneBoard(board);
  const target = settledBoard.items.find((item) => item.id === id);
  target.status = 'settled';
  target.progress.triggeredAt ??= now;
  target.progress.settledAt = now;
  target.progress.choiceId = choice?.id || '';
  target.progress.outcome = text(outcome, 120);
  next.sideStories = settledBoard;
  return { ok: true, state: next, story: { ...target }, rewards, choice };
}

/**
 * 一天结束时调用：没结算的支线记为 expired，全部写进存档，触发物作废，返回新一天的空支线板。
 */
export function closeSideStoryDay(state, nextDay) {
  const source = state && typeof state === 'object' ? state : {};
  const board = normalizeSideStoryBoard(source.sideStories, source.day);
  const archived = board.items.map((story) => ({
    id: story.id,
    day: story.day,
    title: story.title,
    cast: [...story.cast],
    status: story.status === 'settled' || story.status === 'missed' ? story.status : 'expired',
    choiceId: story.progress.choiceId,
    outcome: story.status === 'settled' ? story.progress.outcome : story.missedBrief,
  }));
  const ended = new Set(board.items.map((story) => story.id));
  return {
    sideStories: emptySideStoryBoard(nextDay ?? board.day + 1),
    sideStoryArchive: normalizeSideStoryArchive([...(Array.isArray(source.sideStoryArchive) ? source.sideStoryArchive : []), ...archived]),
    inventory: normalizeInventory(source.inventory).map((entry) => (
      ended.has(entry.sideStoryId) && entry.status === 'held' ? { ...entry, status: 'expired' } : entry
    )),
    archived,
  };
}

// ---------- 背包、存档、好感 ----------

/** @returns {InventoryEntry[]} */
export function normalizeInventory(raw) {
  if (!Array.isArray(raw)) return [];
  const entries = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const itemId = text(item.itemId, 32);
    const sideStoryId = text(item.sideStoryId, 32);
    const name = text(item.name, 16);
    if (!itemId || !sideStoryId || !name) continue;
    const existing = entries.findIndex((entry) => entry.itemId === itemId && entry.sideStoryId === sideStoryId);
    if (existing >= 0) entries.splice(existing, 1);
    entries.push({
      itemId,
      sideStoryId,
      name,
      description: text(item.description, 80),
      owner: idol(item.owner),
      pickedAt: { day: dayNumber(item.pickedAt?.day), minutes: clamp(item.pickedAt?.minutes, 0, DAY_END) },
      status: pick(INVENTORY_STATUSES, text(item.status, 12), 'held'),
    });
  }
  return entries.slice(-INVENTORY_LIMIT);
}

/** @returns {ArchivedSideStory[]} */
export function normalizeSideStoryArchive(raw) {
  if (!Array.isArray(raw)) return [];
  const entries = [];
  for (const item of raw) {
    const id = text(item?.id, 32);
    const title = text(item?.title, 16);
    if (!id || !title) continue;
    const existing = entries.findIndex((entry) => entry.id === id);
    if (existing >= 0) entries.splice(existing, 1);
    entries.push({
      id,
      day: dayNumber(item.day),
      title,
      cast: (Array.isArray(item.cast) ? item.cast : []).map(idol).filter(Boolean).slice(0, 3),
      status: pick(['settled', 'missed', 'expired'], text(item.status, 12), 'expired'),
      choiceId: text(item.choiceId, 16),
      outcome: text(item.outcome, 120),
    });
  }
  return entries.slice(-ARCHIVE_LIMIT);
}

/** 担当以外偶像的好感。键统一成正式名，值 0–100。 */
export function normalizeIdolAffinity(raw) {
  const result = {};
  for (const [name, value] of Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})) {
    const who = idol(name);
    if (who) result[who] = clamp(value, 0, 100);
  }
  return result;
}
