/**
 * 训练成长链：每一次上课或训练都拿到一个具体的成长，下一次训练接着它演。
 *
 * - 上课（lesson）：老师教一个新的成长点 → 学到。成长线学完了就帮她把学到的练熟。
 * - 训练（training）：把最早学到、还没练熟的点练熟。还没学过东西时，她自己摸索下一个点。
 *   一条线全部练熟以后进入精修，靠记录链接着往下写。
 * - 每次训练前，前端定好：上次的收获（开场要用出来）、今天的重点、练法、状态（顺利 / 普通 / 吃力）、
 *   课题带来的阻碍。AI 只写戏，并在最后用 <growth> 写一句这次具体学到了什么，存进记录。
 * - 记录会写进下一次训练、考试和公演的提示词，也会显示在成长卡和 P 手账上。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
import {
  ATTRIBUTE_LABELS, GROWTH_TRACKS, IDOL_TRACK_NOTES, ISSUE_TRAINING_LINKS, LESSON_TEACHERS, PRACTICE_METHODS, SESSION_TIERS,
  allGrowthPointsFor, growthTracksFor,
} from './sandbox-growth-catalog.js?v=20261203-misuzu-v1';
import { issuePackFor } from './sandbox-idol-issues.js?v=20261128-issues-v1';
import { issueStage, normalizeIssues } from './sandbox-issues.js?v=20261128-incidents-v1';
import { conditionView, stableHash } from './sandbox-incidents.js?v=20261202-invite-buff-v1';
import { beatRules } from './sandbox-outing.js?v=20261125-calendar-v1';

export const GROWTH_ATTRIBUTES = Object.freeze(['Vo', 'Da', 'Vi']);
export const GROWTH_LOG_MAX = 60;
const RECENT_FOR_PROMPT = 3;

export const STEP_LABELS = Object.freeze({
  learn: '学到了',
  self_learn: '自己摸到了',
  master: '练熟了',
  refine: '精修',
});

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

function fill(value, idol) {
  return String(value || '').replaceAll('{idol}', idol);
}

function roll(key) {
  return stableHash(key) / 4294967296;
}

function attributeOf(value) {
  return GROWTH_ATTRIBUTES.includes(value) ? value : 'Vo';
}

function pointOf(attribute, id, idolId = '') {
  const attr = attributeOf(attribute);
  if (idolId) {
    const scoped = growthTracksFor(idolId, attr).find((point) => point.id === id);
    if (scoped) return scoped;
  }
  return allGrowthPointsFor(attr).find((point) => point.id === id) || null;
}

function kindLabel(kind, attribute) {
  return `${attribute}${kind === 'lesson' ? '公开课' : '训练'}`;
}

// ---------- 存档形状 ----------

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const attribute = attributeOf(raw.attribute);
  const step = STEP_LABELS[raw.step] ? raw.step : 'refine';
  return {
    id: Math.max(1, int(raw.id, 1)),
    day: Math.max(1, int(raw.day, 1)),
    slotIndex: Math.max(-1, int(raw.slotIndex, -1)),
    kind: raw.kind === 'lesson' ? 'lesson' : 'training',
    attribute,
    pointId: pointOf(attribute, raw.pointId) ? raw.pointId : '',
    title: text(raw.title, 40),
    step,
    tier: SESSION_TIERS[raw.tier] ? raw.tier : 'steady',
    method: text(raw.method, 40),
    note: text(raw.note, 90),
    gains: text(raw.gains, 60),
  };
}

/** state.growth 的标准形状。 */
export function normalizeGrowth(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const tracks = {};
  for (const attribute of GROWTH_ATTRIBUTES) {
    const row = {};
    const saved = source.tracks?.[attribute] || {};
    for (const point of allGrowthPointsFor(attribute)) {
      if (saved[point.id] === 'learned' || saved[point.id] === 'mastered') row[point.id] = saved[point.id];
    }
    tracks[attribute] = row;
  }
  const log = (Array.isArray(source.log) ? source.log : []).map(normalizeEntry).filter(Boolean).slice(-GROWTH_LOG_MAX);
  const seq = Math.max(int(source.seq, 0), ...log.map((entry) => entry.id), 0);
  return { tracks, log, seq };
}

/** 某条成长线现在的样子：每个成长点的状态和最近一次记录。 */
export function trackView(state, attribute) {
  const key = attributeOf(attribute);
  const growth = normalizeGrowth(state?.growth);
  return growthTracksFor(state?.idolId, key).map((point) => {
    const status = growth.tracks[key][point.id] || 'locked';
    const last = [...growth.log].reverse().find((entry) => entry.pointId === point.id);
    return { id: point.id, title: point.title, sign: point.sign, status, note: last?.note || '' };
  });
}

// ---------- 这一次练什么 ----------

function pickStep(growth, attribute, kind, idolId = '') {
  const points = growthTracksFor(idolId, attribute);
  const status = growth.tracks[attribute];
  const next = points.find((point) => !status[point.id]);
  const learned = points.find((point) => status[point.id] === 'learned');
  if (kind === 'lesson') {
    if (next) return { step: 'learn', point: next };
    if (learned) return { step: 'master', point: learned };
    return { step: 'refine', point: null };
  }
  if (learned) return { step: 'master', point: learned };
  if (next) return { step: 'self_learn', point: next };
  return { step: 'refine', point: null };
}

/** 状态三档。体力和压力定个大概，再加一点按存档算的起伏。 */
export function sessionTier(state, { staminaAfter, key = '', bonus = 0 } = {}) {
  const stamina = Number.isFinite(Number(staminaAfter)) ? Number(staminaAfter) : Number(state?.stats?.stamina) || 0;
  const stress = Number(state?.stats?.stress) || 0;
  const condition = conditionView(state)?.id || '';
  let score = stamina / 100 - stress / 100;
  if (condition === 'full_energy' || condition === 'clear') score += 0.15;
  if (condition === 'overslept') score -= 0.25;
  score += (roll(`tier|${key}`) - 0.5) * 0.3;
  // 羁绊等级带来的稳定（sandbox-bond.js 的 tier perk）。
  score += Number(bonus) || 0;
  if (stamina < 20 || score < 0.2) return 'struggle';
  if (score >= 0.55) return 'smooth';
  return 'steady';
}

/** 课题会不会卡在这次训练上：还没解决的优先，刚解决的会演成她迈过去。 */
export function trainingObstacle(state, attribute, key = '') {
  const pack = issuePackFor(state?.idolId);
  if (!pack.length) return null;
  const issues = normalizeIssues(state?.issues, state?.idolId);
  const day = Math.max(1, int(state?.day, 1));
  const rows = pack
    .filter((issue) => (ISSUE_TRAINING_LINKS[issue.id] || GROWTH_ATTRIBUTES).includes(attribute))
    .map((issue) => ({ issue, stage: issueStage(issues.items[issue.id], day) }))
    .filter((row) => ['revealed', 'improving', 'resolved'].includes(row.stage));
  if (!rows.length) return null;
  const open = rows.filter((row) => row.stage !== 'resolved');
  const pool = open.length ? open : rows;
  const { issue, stage } = pool[stableHash(`obstacle|${key}`) % pool.length];
  return { id: issue.id, title: issue.title, stage, resolved: stage === 'resolved', text: issue.states[stage] };
}

function pickMethod(growth, attribute, key) {
  const methods = PRACTICE_METHODS[attribute];
  const last = [...growth.log].reverse().find((entry) => entry.attribute === attribute)?.method;
  const options = methods.filter((method) => method !== last);
  return options[stableHash(`method|${key}`) % options.length];
}

/**
 * 定下这一次训练：练哪个点、哪一步、上次的收获、练法、状态和阻碍。
 * seed / day / slotIndex 让同一个时段读档重来时结果不变。
 */
export function planTrainingSession(state, { kind = 'training', attribute = 'Vo', seed = '', slotIndex = -1, staminaAfter, tierBonus = 0, sp = false } = {}) {
  const attr = attributeOf(attribute);
  const lesson = kind === 'lesson';
  const spActive = !lesson && Boolean(sp);
  const growth = normalizeGrowth(state?.growth);
  const key = `${seed}|${int(state?.day, 1)}|${slotIndex}|${kind}|${attr}|${growth.seq}`;
  const { step, point } = pickStep(growth, attr, lesson ? 'lesson' : 'training', state?.idolId);
  const history = growth.log.filter((entry) => entry.attribute === attr);
  const callback = history.at(-1) || null;
  return {
    kind: lesson ? 'lesson' : 'training',
    sp: spActive,
    attribute: attr,
    attributeLabel: ATTRIBUTE_LABELS[attr],
    label: spActive ? `${attr} SP训练` : kindLabel(lesson ? 'lesson' : 'training', attr),
    step,
    pointId: point?.id || '',
    title: point?.title || `${ATTRIBUTE_LABELS[attr]}精修`,
    learn: point?.learn || '',
    practice: point?.practice || '',
    sign: point?.sign || '',
    idolNote: point ? text(IDOL_TRACK_NOTES[text(state?.idolId, 20)]?.[point.id], 120) : '',
    teacher: lesson ? LESSON_TEACHERS[attr] : '',
    method: pickMethod(growth, attr, key),
    tier: sessionTier(state, { staminaAfter, key, bonus: tierBonus }),
    obstacle: trainingObstacle(state, attr, key),
    callback: callback ? { day: callback.day, kind: callback.kind, step: callback.step, title: callback.title, note: callback.note } : null,
    firstTime: !history.length,
    recent: growth.log.slice(-RECENT_FOR_PROMPT).map((entry) => `${kindLabel(entry.kind, entry.attribute)} · ${entry.title}：${entry.note}`),
    sessionNumber: history.length + 1,
  };
}

function defaultNote(session) {
  if (session.step === 'learn') return `「${session.title}」能做出来了，还不太稳。`;
  if (session.step === 'self_learn') return `自己摸索「${session.title}」，摸到了一点门道。`;
  if (session.step === 'master') return `「${session.title}」练熟了：${session.sign}`;
  return `把学过的${session.attributeLabel}又磨细了一点。`;
}

/** 记下这次成长：更新成长线，追加一条记录。返回新的 state 和这条记录。 */
export function applyTrainingGrowth(state, session, { day = state?.day, slotIndex = -1, gains = '' } = {}) {
  const growth = normalizeGrowth(state?.growth);
  const attribute = attributeOf(session?.attribute);
  const tracks = { ...growth.tracks, [attribute]: { ...growth.tracks[attribute] } };
  if (session?.pointId && pointOf(attribute, session.pointId, state?.idolId)) {
    if (session.step === 'learn' || session.step === 'self_learn') {
      if (tracks[attribute][session.pointId] !== 'mastered') tracks[attribute][session.pointId] = 'learned';
    } else if (session.step === 'master') {
      tracks[attribute][session.pointId] = 'mastered';
    }
  }
  const entry = normalizeEntry({
    id: growth.seq + 1,
    day,
    slotIndex,
    kind: session?.kind,
    attribute,
    pointId: session?.pointId,
    title: session?.title,
    step: session?.step,
    tier: session?.tier,
    method: session?.method,
    note: defaultNote(session || {}),
    gains,
  });
  const log = [...growth.log, entry].slice(-GROWTH_LOG_MAX);
  return { state: { ...state, growth: { tracks, log, seq: entry.id } }, entry };
}

/** AI 写出的「这次具体学到了什么」替换掉默认的记录。 */
export function setGrowthNote(state, entryId, note) {
  const clean = text(note, 90);
  if (!clean) return state;
  const growth = normalizeGrowth(state?.growth);
  const index = growth.log.findIndex((entry) => entry.id === int(entryId, 0));
  if (index < 0) return state;
  const log = growth.log.slice();
  log[index] = { ...log[index], note: clean };
  return { ...state, growth: { ...growth, log } };
}

/** 从 AI 回复里取出 <growth>……</growth>，并把标记从剧本里去掉。 */
export function extractGrowthNote(raw) {
  const source = String(raw ?? '');
  const match = source.match(/<growth>([\s\S]*?)<\/growth>/i);
  const note = match ? text(match[1].replace(/<[^>]*>/g, ''), 90) : '';
  return { note, script: source.replace(/<growth>[\s\S]*?<\/growth>/gi, '').replace(/<\/?growth[^>]*>/gi, '').trim() };
}

/** 成长卡上显示的内容。 */
export function growthCardView(session, entry, rewards = {}) {
  const gains = GROWTH_ATTRIBUTES
    .filter((key) => Number(rewards?.[key]) > 0)
    .map((key) => `${key} +${Math.round(Number(rewards[key]))}`);
  return {
    attribute: attributeOf(session?.attribute),
    attributeLabel: ATTRIBUTE_LABELS[attributeOf(session?.attribute)],
    sp: Boolean(session?.sp),
    stepLabel: STEP_LABELS[session?.step] || '精修',
    title: session?.title || '',
    tierLabel: SESSION_TIERS[session?.tier]?.label || '',
    gains: gains.join(' · '),
    entryId: entry?.id || 0,
  };
}

export function gainsText(rewards = {}) {
  return GROWTH_ATTRIBUTES.filter((key) => Number(rewards?.[key]) > 0).map((key) => `${key}+${Math.round(Number(rewards[key]))}`).join(' ');
}

// ---------- 提示词 ----------

function callbackLine(session, idol) {
  if (session.callback) {
    const when = `第 ${session.callback.day} 日的${kindLabel(session.callback.kind, session.attribute)}`;
    return `【上次的收获】${when}，${idol}${STEP_LABELS[session.callback.step]}「${session.callback.title}」：${session.callback.note}\n开场先让这份收获自然地用出来（具体写出和以前哪里不一样），并让在场的人注意到；不要让她自己总结"我进步了"。`;
  }
  return `【第一次${session.attributeLabel}训练】这是${idol}第一次在这里练${session.attributeLabel}。开场让人看清她现在的起点：哪里还很生涩、哪里有一点天分。`;
}

function focusLine(session, idol) {
  const note = session.idolNote ? `${idol}在这一点上的难处：${session.idolNote}` : '';
  if (session.step === 'learn') {
    return `【今天的重点】${session.teacher}教新的东西：「${session.title}」。${session.learn}${note}\n结尾她要学到它：能做出来，但还不稳，留一点"下次要练熟"的余地。老师不是能开口的角色，老师的话用旁白转述，或者由制作人复述。`;
  }
  if (session.step === 'self_learn') {
    return `【今天的重点】没有老师，${idol}自己摸索「${session.title}」。参考做法：${session.learn}${note}\n结尾她靠自己摸到一点门道，但还很粗糙。`;
  }
  if (session.step === 'master') {
    return `【今天的重点】把之前学到的「${session.title}」练熟。${session.practice}${note}\n结尾她要做到：${session.sign}写出身体记住它的那一刻。`;
  }
  return `【今天的重点】${session.attributeLabel}的基础都练熟了，今天是精修：从最近的记录接着往下，挑一个更细的地方打磨（比如更难的曲子、更细的表情、更长的段落），自己想一个具体的新目标。`;
}

function obstacleLine(session, idol) {
  const obstacle = session.obstacle;
  if (!obstacle) return '';
  if (obstacle.resolved) {
    return `【今天的转变】${idol}刚刚跨过了「${obstacle.title}」：${obstacle.text}\n在训练里找一个以前会卡住的地方，让她这次自然地迈过去。`;
  }
  return `【今天的阻碍】${idol}身上的问题「${obstacle.title}」会卡在这次训练里：${obstacle.text}\n让它在练习的某个具体环节冒出来、卡住她一下，不要把问题说破，也不要在这一段里解决它。`;
}

/**
 * 训练戏的提示词。
 * extra：其他要带进来的上下文（今日状况、课题状态、碰上的事件等），由调用方拼好。
 */
export function buildTrainingScenePrompt(state, session, { background = '', slotLabel = '', locationLabel = '', scenes = [], present = true, others = [], extra = '' } = {}) {
  if (!session) return '';
  const idol = shortName(state?.idolId);
  const cast = [present ? `${state.idolId}（担当）` : '', ...others].filter(Boolean);
  const tier = SESSION_TIERS[session.tier] || SESSION_TIERS.steady;
  const where = locationLabel ? `地点：${locationLabel}。` : '';
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒里的一段训练戏。第 ${state.day} 日${slotLabel ? ` ${slotLabel}` : ''}，${session.label}（${idol}的第 ${session.sessionNumber} 次${session.attributeLabel}练习）。${where}`,
    session.sp ? '【SP 特别训练】这是本时段难得触发的高强度 SP 特别训练，练习密度更高、突破感更强，把她拼尽全力冲破瓶颈的那股劲写出来。' : '',
    callbackLine(session, idol),
    focusLine(session, idol),
    `【练法】今天用的练法：${session.method}。把练法写成具体的画面。`,
    `【今天的状态】${tier.label}：${tier.prompt}`,
    obstacleLine(session, idol),
    extra,
    session.recent.length ? `【最近的训练记录】${session.recent.join('；')}。不要重复这些记录里的桥段、比喻和台词。` : '',
    `在场的偶像（只有这些人能开口）：${cast.join('、') || '没有偶像在场，只写制作人的见闻'}。制作人也在场。`,
    `【这一段】写 6 到 10 个 <beat>：开场${session.callback ? '接上次的收获' : '交代她现在的起点'}，中间练今天的重点（有一次卡住或失败），结尾停在她具体的变化上。数值已经由前端结算，不要写数值。`,
    '在全部 beat 之后另起一行写 <growth>一句话</growth>：这一次具体学到或练熟了什么，20 到 40 字，写身体上的做法或感受（比如"唱长句前先把气沉到小腹，句尾不再断"），不要写数值、不要写"进步了"这种空话。不要输出 <choice>。',
    beatRules(background, state.idolId, scenes),
  ].filter(Boolean).join('\n');
}

function fallbackBeat(state, row, background) {
  const scene = escapeBeat(background);
  if (row.who === 'idol') {
    return `<beat speaker="${escapeBeat(state.idolId)}" cue="说话" face="自然" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(row.zh)}</display><tts lang="ja">${escapeBeat(row.ja || '')}</tts></beat>`;
  }
  const speaker = row.who === 'producer' ? '制作人' : '旁白';
  return `<beat speaker="${speaker}" cue="idle" face="neutral" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(row.zh)}</display></beat>`;
}

/** AI 没写成时播的模板戏。extraLines：附带的事件模板台词（同样的 who / zh / ja）。 */
export function buildTrainingFallbackScene(state, session, { background = '', present = true, extraLines = [] } = {}) {
  if (!session) return '';
  const idol = shortName(state?.idolId);
  const point = pointOf(session.attribute, session.pointId);
  let rows;
  if (point && session.step === 'learn') rows = point.fallback.learn.slice();
  else if (point && session.step === 'master') rows = point.fallback.master.slice();
  else if (point) rows = [
    { who: 'narrator', zh: `没有老师在，${idol}用「${session.method}」的办法，自己琢磨「${session.title}」。` },
    { who: 'narrator', zh: '试了好几次，总算摸到了一点门道。' },
  ];
  else rows = [{ who: 'narrator', zh: `${idol}用「${session.method}」的办法，把练过的${session.attributeLabel}又过了一遍，一点一点抠细节。` }];
  const opener = session.callback ? [{ who: 'narrator', zh: `开始之前，${idol}先试了一下上次练的「${session.callback.title}」——这次一下就做出来了。` }] : [];
  const tierLine = session.tier !== 'steady' ? [SESSION_TIERS[session.tier].line] : [];
  const lines = [...opener, rows[0], ...tierLine, ...rows.slice(1), ...extraLines]
    .filter(Boolean)
    .map((row) => ({ ...row, zh: fill(row.zh, idol) }))
    .filter((row) => present || row.who !== 'idol');
  return (lines.length ? lines : [{ who: 'narrator', zh: `${session.label}结束了。` }]).map((row) => fallbackBeat(state, row, background)).join('\n');
}

/** 考试和公演用：练熟的东西要在台上用出来。 */
export function growthStageLine(state) {
  const growth = normalizeGrowth(state?.growth);
  const idol = shortName(state?.idolId);
  const mastered = [];
  const learned = [];
  for (const attribute of GROWTH_ATTRIBUTES) {
    for (const point of growthTracksFor(state?.idolId, attribute)) {
      const status = growth.tracks[attribute][point.id];
      const note = [...growth.log].reverse().find((entry) => entry.pointId === point.id)?.note || point.sign;
      if (status === 'mastered') mastered.push(`${attribute}「${point.title}」（${note}）`);
      else if (status === 'learned') learned.push(`${attribute}「${point.title}」`);
    }
  }
  if (!mastered.length && !learned.length) return '';
  return [
    `【${idol}练过的东西】`,
    mastered.length ? `已经练熟（演出里点名用出来，让人看到之前的练习在台上开花）：${mastered.join('；')}。` : '',
    learned.length ? `学到了但还没练熟（可能用出来一半，或者紧张时失误）：${learned.join('、')}。` : '',
  ].filter(Boolean).join('');
}

/** 闲聊等日常提示词用：最近两次训练。 */
export function growthContextLine(state) {
  const growth = normalizeGrowth(state?.growth);
  const recent = growth.log.slice(-2);
  if (!recent.length) return '';
  return `【最近的训练】${recent.map((entry) => `第 ${entry.day} 日${kindLabel(entry.kind, entry.attribute)}，${STEP_LABELS[entry.step]}「${entry.title}」：${entry.note}`).join('；')}。聊天时可以自然提起，不必每次都说。`;
}

/** P 手账的成长线页面。 */
export function growthJournalView(state) {
  const growth = normalizeGrowth(state?.growth);
  const tracks = GROWTH_ATTRIBUTES.map((attribute) => {
    const points = trackView(state, attribute);
    return {
      attribute,
      label: ATTRIBUTE_LABELS[attribute],
      points,
      mastered: points.filter((point) => point.status === 'mastered').length,
      learned: points.filter((point) => point.status === 'learned').length,
      total: points.length,
    };
  });
  const recent = growth.log.slice(-8).reverse().map((entry) => ({
    ...entry,
    label: kindLabel(entry.kind, entry.attribute),
    stepLabel: STEP_LABELS[entry.step],
    tierLabel: SESSION_TIERS[entry.tier]?.label || '',
  }));
  return { tracks, recent };
}

/** 训练一开始先播的一句旁白：AI 写戏的时候先让玩家知道今天练什么。 */
export function buildTrainingIntroBeat(state, session, { background = '' } = {}) {
  if (!session) return '';
  const idol = shortName(state?.idolId);
  const goal = session.step === 'refine' ? `把${session.attributeLabel}再磨细一点` : `${session.step === 'master' ? '练熟' : '学会'}「${session.title}」`;
  const tail = session.callback ? `上次${STEP_LABELS[session.callback.step]}「${session.callback.title}」，今天接着来。` : '';
  return `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${escapeBeat(background)}" shot="medium"><display lang="zh">${escapeBeat(`${session.label} · ${idol}的第 ${session.sessionNumber} 次${session.attributeLabel}练习。今天的目标：${goal}。${tail}`)}</display></beat>`;
}
