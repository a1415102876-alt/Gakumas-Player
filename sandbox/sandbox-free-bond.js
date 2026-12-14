/**
 * 自由沙盒的羁绊剧情（和育成模式「日常沙盒」同一套）。
 *
 * - 每位担当有 5 话升级剧情，数据在 sandbox-bond-catalog.js（门槛 20 / 40 / 60 / 80 / 100）。
 * - 羁绊值涨到下一话的门槛就停住；看完那一话才升级、才能继续涨。
 * - 一话是一整段 AI 写的剧情（12–20 个 beat），把她对制作人的态度从旧的距离感演到新的关系。
 * - 看完以后：她对制作人的态度（rank.relation）写进之后所有对话的提示词，解锁一个养成帮助。
 *
 * 存档里每位担当的字段：bondSeen（看过的话 id）、bondLog（每话的日子和一句回忆）。
 * 旧存档只有 bondCap（20 → 45 → 70 → 100 三档），读档时换算成看过的话。
 *
 * 本模块只放纯函数，不碰 DOM，也不引用 sandbox-free-core.js（core 读档时要用这里的换算）。
 */
import { BOND_RANKS } from './sandbox-bond-catalog.js?v=20261202-bond-catalog-v1';

const text = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (value, fallback = 0) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
};

/** 自由沙盒里的养成帮助。id 和 sandbox-bond-catalog.js 的 perk.id 对应，数值按自由沙盒的玩法重新定。 */
export const FREE_BOND_PERKS = Object.freeze({
  tier: Object.freeze({ value: 4, text: '和她一起特训时，能力多涨 4' }),
  rest: Object.freeze({ value: 5, text: '在食堂、咖啡馆休息时，体力多回复 5' }),
  solo: Object.freeze({ value: 2, text: '她每晚会自己加练，最弱的一项能力 +2' }),
  debut: Object.freeze({ value: 5, text: '主打歌每次练习的进度多 5%（一次最多 17%）' }),
  story: Object.freeze({ value: 0, text: '只有剧情上的变化' }),
});

/** 这位偶像的升级剧情（按门槛排好）。没有数据返回空数组。 */
export function freeBondRanks(name) {
  return [...(BOND_RANKS[text(name, 20)] || [])].sort((a, b) => a.threshold - b.threshold);
}

/** 旧存档：bondCap 45 / 70 / 100 表示突破过 1 / 2 / 3 次，算作看过前几话。 */
export function legacyBondSeen(name, bondCap) {
  const cap = int(bondCap, 20);
  const count = cap >= 100 ? 3 : cap >= 70 ? 2 : cap >= 45 ? 1 : 0;
  return freeBondRanks(name).slice(0, count).map((rank) => rank.id);
}

/** 读档：整理 bondSeen / bondLog，没有 bondSeen 的旧存档从 bondCap 换算。 */
export function normalizeFreeBond(name, src = {}) {
  const ids = new Set(freeBondRanks(name).map((rank) => rank.id));
  const rawSeen = Array.isArray(src.bondSeen) ? src.bondSeen : legacyBondSeen(name, src.bondCap ?? src.unlockedCap);
  const bondSeen = [...new Set(rawSeen.map((id) => int(id, 0)).filter((id) => ids.has(id)))];
  const bondLog = (Array.isArray(src.bondLog) ? src.bondLog : [])
    .map((entry) => ({ id: int(entry?.id, 0), day: Math.max(1, int(entry?.day, 1)), title: text(entry?.title, 40), memory: text(entry?.memory, 120) }))
    .filter((entry) => bondSeen.includes(entry.id));
  return { bondSeen, bondLog, bondCap: freeBondCap({ name, bondSeen }) };
}

function seenRanks(entry) {
  const seen = new Set(entry?.bondSeen || []);
  return freeBondRanks(entry?.name).filter((rank) => seen.has(rank.id));
}

/** 羁绊等级：签约（第 1 话）算 Lv.1，之后每看完一话 +1。 */
export function freeBondLevel(entry) {
  return 1 + seenRanks(entry).length;
}

/** 下一话：按顺序第一个没看过的。 */
export function nextFreeBondRank(entry) {
  const seen = new Set(entry?.bondSeen || []);
  return freeBondRanks(entry?.name).find((rank) => !seen.has(rank.id)) || null;
}

/** 羁绊上限：停在下一话的门槛上，全部看完是 100。 */
export function freeBondCap(entry) {
  const next = nextFreeBondRank(entry);
  return next ? Math.max(20, Math.min(100, next.threshold)) : 100;
}

/**
 * 有的话要等事情发生过才能看。自由沙盒没有期中考试，只认初次公演（debut）。
 * @returns {string} 还差什么；空字符串表示条件满足
 */
function conditionMissing(entry, rank) {
  if (rank?.requires?.milestone === 'debut' && !entry?.firstLiveCleared) return '初次公演之后';
  return '';
}

/**
 * 下一话现在能不能看。
 * status：ready 可以看 / need_bond 羁绊还不够 / need_condition 要等事情发生 / none 全部看完或不是担当
 */
export function freeBondStatus(entry) {
  const rank = entry?.isProduced ? nextFreeBondRank(entry) : null;
  if (!rank) return { rank: null, status: 'none', ready: false, reason: '' };
  const bond = int(entry.bond, 0);
  if (bond < rank.threshold) {
    return { rank, status: 'need_bond', ready: false, reason: `羁绊到 ${rank.threshold} 解锁（现在 ${bond}）` };
  }
  const missing = conditionMissing(entry, rank);
  if (missing) return { rank, status: 'need_condition', ready: false, reason: `${missing}解锁` };
  return { rank, status: 'ready', ready: true, reason: '' };
}

export function freeBondPerkValue(entry, id) {
  return seenRanks(entry).some((rank) => rank.perk?.id === id) ? Number(FREE_BOND_PERKS[id]?.value) || 0 : 0;
}

/** 看完一话：记下来，抬高上限，记进她的回忆和关系标签。返回新的 roster 条目。 */
export function markFreeBondSeenEntry(entry, rank, { day = 1, memory = '' } = {}) {
  if (!entry || !rank) return entry;
  const bondSeen = [...new Set([...(entry.bondSeen || []), rank.id])];
  const line = text(memory, 120) || text(rank.relation, 60);
  const bondLog = [...(entry.bondLog || []).filter((item) => item.id !== rank.id), { id: rank.id, day: Math.max(1, int(day, 1)), title: rank.title, memory: line }];
  const next = { ...entry, bondSeen, bondLog };
  const cap = freeBondCap(next);
  const tags = entry.relationTags || [];
  const hooks = entry.memoryHooks || [];
  const hook = text(`羁绊剧情《${rank.title}》：${line}`, 60);
  return {
    ...next,
    bondCap: cap,
    unlockedCap: cap,
    relationTags: tags.includes(rank.stage) ? tags : [...tags, rank.stage].slice(-8),
    memoryHooks: hooks.includes(hook) ? hooks : [...hooks, hook].slice(-12),
  };
}

/** 写进对话提示词：她经历过哪几话、现在对制作人是什么态度。没看过任何一话返回空字符串。 */
export function freeBondContextLine(entry) {
  const ranks = seenRanks(entry);
  if (!ranks.length) return '';
  const log = new Map((entry.bondLog || []).map((item) => [item.id, item]));
  const done = ranks.map((rank) => `《${rank.title}》${log.get(rank.id)?.memory ? `（${log.get(rank.id).memory}）` : ''}`).join('；');
  return `  ${entry.short || entry.name}的羁绊 Lv.${freeBondLevel(entry)}，已经发生的羁绊剧情：${done}。这些都演过了，不要重演。她现在对制作人的态度：${ranks.at(-1).relation}`;
}

/** 升级后的卡片内容。 */
export function freeBondRankUpView(entry, rank) {
  if (!entry || !rank) return null;
  const perk = FREE_BOND_PERKS[rank.perk?.id] || FREE_BOND_PERKS.story;
  return {
    name: entry.name,
    level: freeBondLevel(entry),
    title: rank.title,
    stage: rank.stage,
    perkLabel: rank.perk?.label || '关系更进一步',
    perkText: perk.text,
    relation: rank.relation,
  };
}

/** 名录里的羁绊一栏：每一话的状态。 */
export function freeBondJournal(entry, { placeLabel = (id) => id } = {}) {
  const seen = new Set(entry?.bondSeen || []);
  const log = new Map((entry?.bondLog || []).map((item) => [item.id, item]));
  const status = freeBondStatus(entry);
  return freeBondRanks(entry?.name).map((rank, index) => {
    let state = 'locked';
    let reason = `羁绊 ${rank.threshold}${rank.requires?.milestone === 'debut' ? ' · 初次公演之后' : ''}`;
    if (seen.has(rank.id)) {
      state = 'seen';
      reason = log.get(rank.id)?.memory || rank.stage;
    } else if (status.rank?.id === rank.id) {
      state = status.status;
      reason = status.ready ? `去「${placeLabel(rank.locationId)}」赴约就能观看` : status.reason;
    }
    const perk = FREE_BOND_PERKS[rank.perk?.id] || FREE_BOND_PERKS.story;
    return { id: rank.id, level: index + 2, title: rank.title, stage: rank.stage, threshold: rank.threshold, state, reason, perkLabel: rank.perk?.label || '', perkText: perk.text };
  });
}

/**
 * 一话羁绊剧情的提示词，写法和育成模式一致。
 * @param {object} options
 * @param {object} options.entry       roster 条目
 * @param {object} options.rank        这一话
 * @param {string} options.background  演出地点的 background id
 * @param {string} options.placeLabel
 * @param {string} options.clockText
 * @param {string} [options.producerName]
 * @param {string} [options.recent]    最近发生的事（剧情记忆、共同回忆），给 AI 接上
 * @param {string} [options.stageHint] beatStageHint() 的输出
 * @param {string} [options.guide]     OUTING_GUIDE
 */
export function buildFreeBondEpisodePrompt({ entry, rank, background, placeLabel, clockText, producerName = '制作人', recent = '', stageHint = '', guide = '' }) {
  if (!entry || !rank) return '';
  const level = freeBondLevel(entry);
  const before = seenRanks(entry).at(-1)?.relation || '刚签约不久，彼此还在试探，信任还没建立起来。';
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写${entry.name}的羁绊剧情第${rank.id}话《${rank.title}》（羁绊 Lv.${level} → Lv.${level + 1}），不是日常闲聊。这是她和${producerName}的关系往前走一步的一话。`,
    `时间：${clockText}｜地点：${placeLabel}｜background 固定为 ${background}｜出场：${entry.name}、制作人（两人单独相处，别的偶像不要出场）。`,
    `她的现状：好感 ${int(entry.affection, 0)}，羁绊 ${int(entry.bond, 0)}，Vo ${int(entry.stats?.Vo, 0)} / Da ${int(entry.stats?.Da, 0)} / Vi ${int(entry.stats?.Vi, 0)}${entry.firstLiveCleared ? '，已经完成初次公演' : '，还没有初次公演'}。`,
    `【这一话之前】她对制作人的态度：${before}`,
    `【这一话】${rank.stage}`,
    `【剧情种子】${rank.seed}`,
    `【这一话之后】她对制作人的态度会变成：${rank.relation}`,
    '要把这个变化演出来：开头还是之前的距离感，经过这一话里的事，结尾落在新的关系上。变化要有具体的触发：一件事、一句话、一个被看见的瞬间，而不是突然想通。',
    '【要接上的事】种子只给矛盾结构和锚点。具体的事尽量从沙盒里已经发生过的事里找：一起做过的训练、去过的地方、共同的回忆。种子和现状冲突时以现状为准，还没发生的事不要写成已经发生。',
    recent ? `【最近发生的事】\n${recent}` : '',
    `【写法】一次写完，写 12 到 20 个 <beat>。主要是${entry.name}和制作人的对话，可以有旁白；制作人的台词也写出来（speaker="producer"，不写 tts），不要让玩家做选择。偶像台词同时写 <display lang="zh">中文</display><tts lang="ja">日语</tts>。不要写数值，不要输出 <choice>、<options>、<world_delta> 或任何别的标签。`,
    '关键的一句可以用 shot="close" 加 camera-motion="push_in_slow"。',
    '全部 beat 之后另起一行写 <bond_memory>一句话：这一话里两人之间发生了什么、关系怎么变了，30 字以内</bond_memory>。',
    guide,
    stageHint,
  ].filter(Boolean).join('\n');
}

/** 拆出 <bond_memory>，剩下的是剧本。 */
export function extractFreeBondMemory(raw) {
  const source = String(raw ?? '');
  const match = source.match(/<bond_memory>([\s\S]*?)<\/bond_memory>/i);
  const memory = match ? text(match[1].replace(/<[^>]*>/g, ''), 120) : '';
  const script = source.replace(/<bond_memory>[\s\S]*?<\/bond_memory>/gi, '').trim();
  return { memory, script };
}
