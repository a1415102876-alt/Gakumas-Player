/**
 * 偶像课题：她身上的问题依次浮现，玩家自己想办法解决。
 *
 * - 前端决定什么时候「可以暴露」（解锁条件），同一时间只把一个课题交给 AI。
 * - AI 决定怎么暴露：在合适的情景里自然流露，写出来时输出 <issue_reveal id="…"/>。
 * - 前端只认交出去的那个课题，一天最多记一个新课题；到了时限 AI 还没写，前端补一段戏。
 * - 暴露后，玩家真正触到问题时 AI 输出 <issue_progress id="…">做了什么</issue_progress>，
 *   游戏里的实际行为也算一部分进展。进展满了就解决。
 * - 每个课题有四档状态（暴露未解决、好转中、刚解决、解决以后），每轮都把当前状态交给 AI。
 *
 * 课题数据在 sandbox-idol-issues.js。本模块只放纯函数，不碰 DOM。
 */
import { issuePackFor } from './sandbox-idol-issues.js?v=20261128-issues-v1';
import { calendarPromptLine, isRestDay } from './sandbox-calendar.js?v=20261202-calendar-time-v1';
import { beatRules } from './sandbox-outing.js?v=20261125-calendar-v1';

const STATUSES = new Set(['locked', 'unlocked', 'revealed', 'resolved']);
const EVENTS = new Set(['training', 'commission', 'exam']);
const NOTE_LIMIT = 6;
/** 解决后过几天，从「刚解决」变成「解决以后」。 */
const SETTLE_DAYS = 2;

const REVEAL_RE = /<issue_reveal\s+id=["']([\w-]+)["']\s*\/?>(?:\s*<\/issue_reveal>)?/gi;
const PROGRESS_RE = /<issue_progress\s+id=["']([\w-]+)["']\s*>([\s\S]*?)<\/issue_progress>|<issue_progress\s+id=["']([\w-]+)["']\s*\/>/gi;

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

function emptyItem() {
  return { status: 'locked', unlockedDay: 0, unlockedBy: '', revealedDay: 0, revealedBy: '', progress: 0, notes: [], resolvedDay: 0 };
}

function normalizeItem(raw, issue) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const status = STATUSES.has(source.status) ? source.status : 'locked';
  const notes = Array.isArray(source.notes) ? source.notes
    .filter((note) => note && typeof note === 'object' && text(note.text))
    .map((note) => ({ day: Math.max(1, int(note.day, 1)), text: text(note.text, 80), source: note.source === 'signal' ? 'signal' : 'story' }))
    .slice(-NOTE_LIMIT) : [];
  return {
    status,
    unlockedDay: status === 'locked' ? 0 : Math.max(1, int(source.unlockedDay, 1)),
    unlockedBy: status === 'locked' ? '' : text(source.unlockedBy, 20),
    revealedDay: status === 'revealed' || status === 'resolved' ? Math.max(1, int(source.revealedDay, 1)) : 0,
    revealedBy: status === 'revealed' || status === 'resolved' ? (source.revealedBy === 'fallback' ? 'fallback' : 'story') : '',
    progress: Math.max(0, Math.min(issue.target, int(source.progress, 0))),
    notes,
    resolvedDay: status === 'resolved' ? Math.max(1, int(source.resolvedDay, 1)) : 0,
  };
}

/** state.issues 的标准形状。没有课题数据的偶像返回空的 items。 */
export function normalizeIssues(raw, idolId) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const pack = issuePackFor(idolId);
  const items = {};
  for (const issue of pack) items[issue.id] = normalizeItem(source.items?.[issue.id], issue);
  const events = {};
  for (const event of EVENTS) if (source.events?.[event]) events[event] = true;
  const signalDays = {};
  if (source.signalDays && typeof source.signalDays === 'object') {
    for (const [key, day] of Object.entries(source.signalDays)) signalDays[text(key, 60)] = Math.max(0, int(day, 0));
  }
  return { items, events, signalDays, lastRevealDay: Math.max(0, int(source.lastRevealDay, 0)) };
}

function withIssues(state, issues) {
  return { ...state, issues };
}

function issueOf(idolId, id) {
  return issuePackFor(idolId).find((issue) => issue.id === id) || null;
}

/** 这个课题现在处于哪一档：hidden / revealed / improving / resolved / settled。 */
export function issueStage(item, day = 1) {
  if (!item || item.status === 'locked' || item.status === 'unlocked') return 'hidden';
  if (item.status === 'resolved') return int(day, 1) - item.resolvedDay >= SETTLE_DAYS ? 'settled' : 'resolved';
  return item.progress > 0 ? 'improving' : 'revealed';
}

/** 按天数解锁。没有变化时原样返回。 */
export function refreshIssueUnlocks(state) {
  const pack = issuePackFor(state?.idolId);
  if (!pack.length) return state;
  const issues = normalizeIssues(state.issues, state.idolId);
  const day = Math.max(1, int(state.day, 1));
  let changed = !state.issues;
  for (const issue of pack) {
    const item = issues.items[issue.id];
    if (item.status !== 'locked' || !issue.unlock.day || issue.unlock.day > day) continue;
    issues.items[issue.id] = { ...item, status: 'unlocked', unlockedDay: day, unlockedBy: 'day' };
    changed = true;
  }
  return changed ? withIssues(state, issues) : state;
}

/** 某个行为发生（第一次训练、完成委托、考试结束），解锁对应的课题。返回 { state, unlocked }。 */
export function unlockIssuesByEvent(state, event) {
  const pack = issuePackFor(state?.idolId);
  if (!pack.length || !EVENTS.has(event)) return { state, unlocked: [] };
  const issues = normalizeIssues(state.issues, state.idolId);
  const day = Math.max(1, int(state.day, 1));
  const unlocked = [];
  issues.events[event] = true;
  for (const issue of pack) {
    const item = issues.items[issue.id];
    if (item.status !== 'locked' || issue.unlock.event !== event) continue;
    issues.items[issue.id] = { ...item, status: 'unlocked', unlockedDay: day, unlockedBy: event };
    unlocked.push(issue);
  }
  return { state: withIssues(state, issues), unlocked };
}

/** 从 day 起往后数 extra 个非休息日。 */
function workingDay(day, extra = 0) {
  let current = Math.max(1, int(day, 1));
  while (isRestDay(current)) current += 1;
  for (let i = 0; i < extra; i += 1) {
    current += 1;
    while (isRestDay(current)) current += 1;
  }
  return current;
}

/** 解锁后最晚哪天夜里由前端补戏。 */
export function issueDeadline(issue, item) {
  if (!item?.unlockedDay) return Infinity;
  return workingDay(item.unlockedDay, issue.fallback === 'next_night' ? 1 : 0);
}

function revealOpen(state, issues) {
  const day = Math.max(1, int(state.day, 1));
  return !isRestDay(day) && issues.lastRevealDay !== day;
}

/** 这一轮可以交给 AI 暴露的课题（最多一个）。休息日、今天已经暴露过一个时没有。 */
export function revealCandidate(state) {
  const pack = issuePackFor(state?.idolId);
  if (!pack.length) return null;
  const issues = normalizeIssues(state.issues, state.idolId);
  if (!revealOpen(state, issues)) return null;
  const waiting = pack
    .map((issue, index) => ({ issue, item: issues.items[issue.id], index }))
    .filter(({ item }) => item.status === 'unlocked')
    .sort((a, b) => a.item.unlockedDay - b.item.unlockedDay || a.index - b.index);
  return waiting[0]?.issue || null;
}

/**
 * 需要前端补戏的课题。
 * - when = after_action：刚发生的 event 解锁了一个 after_action 课题（比如第一次训练后）。
 * - when = night：等着暴露的课题已经到了时限。
 */
export function dueFallbackReveal(state, { when = 'night', event = '' } = {}) {
  const pack = issuePackFor(state?.idolId);
  if (!pack.length) return null;
  const issues = normalizeIssues(state.issues, state.idolId);
  if (!revealOpen(state, issues)) return null;
  const day = Math.max(1, int(state.day, 1));
  if (when === 'after_action') {
    return pack.find((issue) => {
      const item = issues.items[issue.id];
      return issue.fallback === 'after_action' && item.status === 'unlocked' && item.unlockedBy === event && item.unlockedDay === day;
    }) || null;
  }
  const candidate = revealCandidate(state);
  if (!candidate) return null;
  return issueDeadline(candidate, issues.items[candidate.id]) <= day ? candidate : null;
}

/** 记下一个课题暴露了。by = story（AI 写出来的）或 fallback（前端补的戏）。 */
export function revealIssue(state, id, { by = 'story' } = {}) {
  const issue = issueOf(state?.idolId, id);
  if (!issue) return state;
  const issues = normalizeIssues(state.issues, state.idolId);
  const item = issues.items[id];
  if (item.status !== 'unlocked') return state;
  const day = Math.max(1, int(state.day, 1));
  issues.items[id] = { ...item, status: 'revealed', revealedDay: day, revealedBy: by === 'fallback' ? 'fallback' : 'story' };
  issues.lastRevealDay = day;
  return withIssues(state, issues);
}

function addProgress(issues, issue, { day, note, source, cap }) {
  const item = issues.items[issue.id];
  if (item.status !== 'revealed') return null;
  const limit = Math.min(issue.target, cap ?? issue.target);
  if (item.progress >= limit) return null;
  const progress = item.progress + 1;
  const resolved = progress >= issue.target;
  const next = {
    ...item,
    progress,
    notes: note ? [...item.notes, { day, text: text(note, 80), source }].slice(-NOTE_LIMIT) : item.notes,
    status: resolved ? 'resolved' : 'revealed',
    resolvedDay: resolved ? day : 0,
  };
  issues.items[issue.id] = next;
  return { issue, item: next, resolved };
}

export function parseIssueMarkers(raw) {
  const source = String(raw || '');
  const reveals = [...source.matchAll(REVEAL_RE)].map((match) => match[1]);
  const progress = [...source.matchAll(PROGRESS_RE)].map((match) => ({
    id: match[1] || match[3],
    note: text(match[2] || '', 80),
  }));
  return { reveals, progress };
}

export function stripIssueMarkers(raw) {
  return String(raw || '').replace(REVEAL_RE, '').replace(PROGRESS_RE, '').trim();
}

/**
 * 处理一条回复里的课题标记。
 * candidateId：这一轮交给 AI 暴露的课题（别的 reveal 标记一律不认）。
 * 每个课题一轮最多一次进展。返回 { state, revealed, progressed, resolved }。
 */
export function applyIssueMarkers(state, markers, { candidateId = '' } = {}) {
  const pack = issuePackFor(state?.idolId);
  const empty = { state, revealed: null, progressed: [], resolved: [] };
  if (!pack.length || !markers) return empty;
  let next = state;
  let revealed = null;
  if (candidateId && markers.reveals?.includes(candidateId)) {
    const before = next;
    next = revealIssue(next, candidateId, { by: 'story' });
    if (next !== before) revealed = issueOf(state.idolId, candidateId);
  }
  const issues = normalizeIssues(next.issues, next.idolId);
  const day = Math.max(1, int(next.day, 1));
  const progressed = [];
  const seen = new Set();
  for (const mark of markers.progress || []) {
    const issue = issueOf(state.idolId, mark.id);
    if (!issue || seen.has(issue.id)) continue;
    seen.add(issue.id);
    const result = addProgress(issues, issue, { day, note: mark.note, source: 'story' });
    if (result) progressed.push(result);
  }
  if (!progressed.length) return { state: next, revealed, progressed, resolved: [] };
  return {
    state: withIssues(next, issues),
    revealed,
    progressed,
    resolved: progressed.filter((row) => row.resolved).map((row) => row.issue),
  };
}

/**
 * 游戏里的实际行为算进展（比如没训练、上了声乐课）。同一个课题的同一个信号一天只算一次，
 * 最多算到差一步：最后一步要靠剧情里真正触到她。返回 { state, progressed }。
 */
export function applyIssueSignal(state, signal, { day = state?.day } = {}) {
  const pack = issuePackFor(state?.idolId);
  if (!pack.length) return { state, progressed: [] };
  const issues = normalizeIssues(state.issues, state.idolId);
  const today = Math.max(1, int(day, 1));
  const progressed = [];
  for (const issue of pack) {
    const note = issue.signals?.[signal];
    if (!note) continue;
    const key = `${issue.id}:${signal}`;
    if (issues.signalDays[key] === today) continue;
    const result = addProgress(issues, issue, { day: today, note: `第 ${today} 日${note}`, source: 'signal', cap: issue.target - 1 });
    if (!result) continue;
    issues.signalDays[key] = today;
    progressed.push(result);
  }
  return progressed.length ? { state: withIssues(state, issues), progressed } : { state, progressed };
}

/** 前端事件带来的一次进展（比如接受了某个邀约）。和游戏信号一样最多算到差一步。 */
export function applyIssueNote(state, id, note, { day = state?.day } = {}) {
  const issue = issueOf(state?.idolId, id);
  if (!issue) return { state, progressed: [] };
  const issues = normalizeIssues(state.issues, state.idolId);
  const today = Math.max(1, int(day, 1));
  const result = addProgress(issues, issue, { day: today, note: `第 ${today} 日${text(note, 60)}`, source: 'signal', cap: issue.target - 1 });
  return result ? { state: withIssues(state, issues), progressed: [result] } : { state, progressed: [] };
}

export function resolvedIssueCount(state) {
  const issues = normalizeIssues(state?.issues, state?.idolId);
  return Object.values(issues.items).filter((item) => item.status === 'resolved').length;
}

/** 课题面板：已经浮现的课题和还没浮现的数量。 */
export function issueBoard(state) {
  const pack = issuePackFor(state?.idolId);
  const issues = normalizeIssues(state?.issues, state?.idolId);
  const day = Math.max(1, int(state?.day, 1));
  const shown = pack
    .map((issue) => ({ issue, item: issues.items[issue.id], stage: issueStage(issues.items[issue.id], day) }))
    .filter((row) => row.stage !== 'hidden')
    .sort((a, b) => (a.item.status === 'resolved') - (b.item.status === 'resolved') || a.item.revealedDay - b.item.revealedDay);
  return {
    hasPack: pack.length > 0,
    rows: shown,
    hiddenCount: pack.length - shown.length,
    openCount: shown.filter((row) => row.item.status === 'revealed').length,
  };
}

const STAGE_LABELS = Object.freeze({
  revealed: '问题还很明显',
  improving: '在好转',
  resolved: '刚刚解决',
  settled: '已经解决',
});

function notesLine(item) {
  if (!item.notes.length) return '';
  return `制作人做过：${item.notes.map((note) => (note.source === 'signal' ? note.text : `第 ${note.day} 日${note.text}`)).join('；')}。`;
}

/** 每轮交给 AI 的「她现在的状态」。present = 担当在场；不在场时只给状态，不要标记。 */
export function buildIssuePrompt(state, { present = true } = {}) {
  const pack = issuePackFor(state?.idolId);
  if (!pack.length) return '';
  const issues = normalizeIssues(state.issues, state.idolId);
  const day = Math.max(1, int(state.day, 1));
  const idol = shortName(state.idolId);
  const rows = pack
    .map((issue) => ({ issue, item: issues.items[issue.id], stage: issueStage(issues.items[issue.id], day) }))
    .filter((row) => row.stage !== 'hidden');
  const lines = [];
  if (rows.length) {
    lines.push(`【${idol}现在的状态】下面是她身上的问题和现在的样子。只在合适的情景里自然体现，不要每段都提，也不要让她把问题直接说破。`);
    for (const { issue, item, stage } of rows) {
      const progress = stage === 'improving' ? `，进展 ${item.progress}/${issue.target}` : '';
      const last = stage === 'improving' && item.progress === issue.target - 1 ? '再真正触到一次就会解决：如果这一轮解决了，把她转变的那一刻写出来。' : '';
      lines.push(`- ${issue.title}（${STAGE_LABELS[stage]}${progress}）：${issue.states[stage]}${notesLine(item)}${last}`);
    }
  }
  if (!present) return lines.join('\n');
  const candidate = revealCandidate(state);
  if (candidate) {
    lines.push(`【这一次可以流露的问题】${candidate.title}：${candidate.reveal}只在情景合适时流露，不合适就先不写。如果这一轮写出来了，在全部 beat 之后另起一行写 <issue_reveal id="${candidate.id}"/>。没写就不要输出这个标记。`);
  }
  const open = rows.filter(({ item }) => item.status === 'revealed');
  if (open.length) {
    lines.push(`【课题进展】${open.map(({ issue }) => `${issue.id}=${issue.title}（算数的做法：${issue.resolveHint}）`).join('；')}。`);
    lines.push('如果玩家这一轮真正触到了其中一个问题（不只是提到），在全部 beat 之后另起一行写 <issue_progress id="课题id">一句话写制作人做了什么</issue_progress>。一轮最多写一个。没有就不要写。标记不要写进台词、display 或 tts。');
  }
  return lines.join('\n');
}

/** 考试和公演用：已经解决的课题体现成长，没解决的会露出来。 */
export function buildIssueStageNote(state) {
  const board = issueBoard(state);
  if (!board.rows.length) return '';
  const idol = shortName(state.idolId);
  const solved = board.rows.filter((row) => row.item.status === 'resolved');
  const open = board.rows.filter((row) => row.item.status !== 'resolved');
  return [
    solved.length ? `${idol}已经跨过的坎（演出里体现她的成长，可以回扣制作人当时的做法）：${solved.map(({ issue, item }) => `${issue.title}（${item.notes.at(-1)?.text || '制作人陪她走过来了'}）`).join('；')}。` : '',
    open.length ? `还没解决的问题（会在登台前后露出来）：${open.map(({ issue }) => issue.title).join('、')}。` : '',
  ].filter(Boolean).join('\n');
}

/** 前端补的暴露戏：让 AI 写一小段，只写这个问题露出来。 */
export function buildIssueRevealScenePrompt(state, id, { when = 'night', background = '', slotLabel = '' } = {}) {
  const issue = issueOf(state?.idolId, id);
  if (!issue) return '';
  const idol = shortName(state.idolId);
  const moment = when === 'after_action'
    ? `刚刚结束训练，制作人和${idol}还在练习室。`
    : `今天的行动结束了，到了夜晚。可以是回宿舍的路上、碰巧遇见，或者${idol}发来的消息。`;
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒里的一小段戏。第 ${state.day} 日${slotLabel ? ` ${slotLabel}` : ''}。${moment}`,
    calendarPromptLine(state),
    buildIssuePrompt(state, { present: false }),
    `【这一段】写 3 到 5 个 <beat>，让${idol}身上的这个问题第一次露出来：${issue.title}。${issue.reveal}停在制作人注意到了的地方，不要写出解决办法。`,
    '不要输出 <choice> 或任何标记。',
    beatRules(background, state.idolId, []),
  ].filter(Boolean).join('\n');
}

/** AI 没写成时的模板暴露戏。 */
export function buildIssueFallbackScene(state, id, { background = '' } = {}) {
  const issue = issueOf(state?.idolId, id);
  if (!issue) return '';
  const scene = escapeBeat(background);
  return issue.fallbackScene.map((line) => {
    if (line.who === 'idol') {
      return `<beat speaker="${escapeBeat(state.idolId)}" cue="说话" face="自然" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line.zh)}</display><tts lang="ja">${escapeBeat(line.ja || '')}</tts></beat>`;
    }
    const speaker = line.who === 'producer' ? '制作人' : '旁白';
    return `<beat speaker="${speaker}" cue="idle" face="neutral" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line.zh)}</display></beat>`;
  }).join('\n');
}
