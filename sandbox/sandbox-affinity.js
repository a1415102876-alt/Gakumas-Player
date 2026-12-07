import { normalizeSandboxState } from './sandbox-core.js?v=20261125-calendar-v1';
import { calendarPromptLine, isRestDay, restDayPromptLine } from './sandbox-calendar.js?v=20261202-calendar-time-v1';
import { describeSlotForPrompt, slotAt } from './sandbox-slots.js?v=20261125-calendar-v1';
import { buildEventWriterContext } from './sandbox-event.js?v=20261028-daily-event-v4';
import { describeIdolOrder } from './sandbox-orders.js';
import { buildSandboxCastOverridePrompt, buildSandboxPresencePrompt } from './sandbox-presence.js?v=20261125-calendar-v1';
import { buildStoryWitnessPrompt } from './sandbox-story-guide.js?v=20261202-calendar-time-v1';
import { getQuestStatusSummary, isFirstLiveReady, praiseQuestHint } from './sandbox-quests.js?v=20261125-calendar-v1';
import { buildIssuePrompt } from './sandbox-issues.js?v=20261202-calendar-time-v1';
import { incidentPromptLine } from './sandbox-incidents.js?v=20261202-calendar-time-v1';
import { growthContextLine } from './sandbox-growth.js?v=20261129-bond-v1';
import { bondContextLine } from './sandbox-bond.js?v=20261129-bond-v2';
import { shopContextLine } from './sandbox-shop.js?v=20261202-force-costume-v1';
import { buildSmashPromptContext } from './sandbox-smash-engine.js?v=20261204-smash-v2';
import { snsPromptLine } from './sandbox-sns.js?v=20261203-misuzu-v1';
import { issuePackFor } from './sandbox-idol-issues.js?v=20261203-misuzu-v1';
import { misuzuWeatherPromptLine } from './sandbox-misuzu-mechanics.js?v=20261203-misuzu-v1';

const AFFINITY_CODES = Object.freeze({
  藤田琴音: 'KOTONE',
  秦谷美铃: 'MISUZU',
  花海咲季: 'SAKI',
  月村手毬: 'TEMARI',
  有村麻央: 'MAO',
  姬崎莉波: 'RINAMI',
  花海佑芽: 'UME',
  仓本千奈: 'CHINA',
  紫云清夏: 'SUMIKA',
  葛城莉莉娅: 'LILIA',
  筱泽广: 'HIRO',
  十王星南: 'SENA',
  雨夜燕: 'TSUBAME',
});

const STAGE_LABELS = Object.freeze({
  0: '初识',
  20: '相互试探',
  40: '核心问题暴露',
  60: '关系转折',
  80: '路线后半',
  100: 'First Live 之后',
});

export function affinityValue(state) {
  return Math.max(0, Math.min(100, Math.round(Number(state?.stats?.trust) || 0)));
}

export function affinityStageThreshold(value) {
  const score = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  if (score >= 100) return 100;
  if (score >= 80) return 80;
  if (score >= 60) return 60;
  if (score >= 40) return 40;
  if (score >= 20) return 20;
  return 0;
}

export function affinityStageLabel(value) {
  return STAGE_LABELS[affinityStageThreshold(value)] || STAGE_LABELS[0];
}

export function affinityStageTag(idolId, value) {
  const code = AFFINITY_CODES[String(idolId || '藤田琴音')] || '';
  return code ? `AFF_${code}_${affinityStageThreshold(value)}` : '';
}

export function parseAffinityDelta(source, idolName = '藤田琴音') {
  const match = String(source || '').match(/<relationship_update>\s*([\s\S]*?)\s*<\/relationship_update>/i);
  if (!match) return 0;
  try {
    const data = JSON.parse(match[1]);
    const raw = data?.[idolName];
    const number = Number(raw);
    if (!Number.isFinite(number)) return 0;
    return Math.max(-5, Math.min(5, Math.round(number)));
  } catch {
    return 0;
  }
}

export function applyAffinityDelta(state, delta) {
  const next = normalizeSandboxState(state);
  const before = affinityValue(next);
  const applied = Math.max(-5, Math.min(5, Math.round(Number(delta) || 0)));
  const after = Math.max(0, Math.min(100, before + applied));
  next.stats.trust = after;
  return {
    state: next,
    before,
    after,
    delta: after - before,
    tag: affinityStageTag(next.idolId, after),
    label: affinityStageLabel(after),
  };
}

function dayMemoryContext(state) {
  const memories = Array.isArray(state?.dayMemories) ? state.dayMemories : [];
  if (!memories.some((item) => item.day < state.day)) return '';
  return [
    '【往日记忆】',
    `这些是已经结束的日子留下的记忆（现在是第 ${state.day} 日）。注意时间换算：往日记忆以当时那一天为「今天」，里面提到的「明天」指的是它的下一天，不要照搬过去记忆里的「明天」说法，也不要把上一天的原始对话当作仍在进行的上下文。`,
    ...memories.filter((item) => item.day < state.day).map((item) => `第 ${item.day} 日：${item.text}`),
  ].join('\n');
}

function formatClockLabel(minutes) {
  const value = Math.max(0, Number(minutes) || 0);
  const hour = Math.floor(value / 60);
  const minute = String(value % 60).padStart(2, '0');
  const period = hour < 12 ? '上午' : hour < 18 ? '下午' : '晚上';
  return `${period} ${String(hour).padStart(2, '0')}:${minute}`;
}

function stressMoodLine(idolId, stress) {
  const value = Math.max(0, Math.round(Number(stress) || 0));
  const raw = String(idolId || '');
  const idol = raw === '藤田琴音' ? '琴音' : raw === '秦谷美铃' ? '美铃' : raw === '花海咲季' ? '咲季' : raw === '月村手毬' ? '手毬' : raw === '葛城莉莉娅' ? '莉莉娅' : raw === '花海佑芽' ? '佑芽' : raw === '筱泽广' ? '广' : raw === '仓本千奈' ? '千奈' : (raw || '担当');
  if (value >= 60) return `【当前压力偏高（${value}/100）】${idol}精神很紧绷、显出疲态，容易烦躁、走神、自我怀疑或嘴硬强撑，很需要休息或放松；不要在台词里说出压力数字。`;
  if (value >= 30) return `【当前略感疲惫（压力 ${value}/100）】${idol}连续运转有些累了，语气里偶尔会露出一丝倦意或急躁，但仍在坚持；不要说出压力数字。`;
  return '';
}

export function buildSandboxAiContext(state, { locationLabel = '', soloAction = false } = {}) {
  const normalized = normalizeSandboxState(state);
  // 休息日不分时段：白天按小时推进，每轮对话一小时（sandbox-rest-day.js），AI 不写时间标记。
  const rest = isRestDay(normalized.day);
  // 有课题数据的偶像用课题层（问题依次浮现、四档状态），不再用旧的固定课题和夸奖计数。
  const issueMode = issuePackFor(normalized.idolId).length > 0;
  const when = rest ? `休息日 ${formatClockLabel(normalized.time.clockMinutes)}` : slotAt(normalized.slotDay?.slotIndex).label;
  const presencePrompt = buildSandboxPresencePrompt(normalized);
  const score = affinityValue(normalized);
  const tag = affinityStageTag(normalized.idolId, score);
  const stage = isFirstLiveReady(normalized)
    ? 'Step1 · 课题已完成，可以开始第一次公开演出'
    : 'Step1 · 第一次公开演出准备中';
  const quests = getQuestStatusSummary(normalized)
    .map((quest) => `${quest.title} ${quest.progress}/${quest.target}${quest.status === 'completed' ? '，已完成' : ''}`)
    .join('；');
  return [
    '【前端状态】',
    `担当：${normalized.idolId}`,
    issueMode ? '' : `育成阶段：${stage}`,
    issueMode ? '' : `当前课题：${quests || '无'}`,
    `日程：第 ${normalized.day} 日 ${when}${locationLabel ? ` · ${locationLabel}` : ''}`,
    `偶像行踪：${describeIdolOrder(normalized)}`,
    presencePrompt,
    presencePrompt.includes('<scene_cast>') ? '' : buildSandboxCastOverridePrompt(normalized),
    `好感度：${score}/100`,
    `好感度阶段：${affinityStageLabel(score)}`,
    tag ? `好感度阶段标签：${tag}` : '',
    `活动力：${normalized.stats.stamina}/100，压力：${normalized.stats.stress}`,
    soloAction ? '' : stressMoodLine(normalized.idolId, normalized.stats.stress),
    soloAction
      ? `${normalized.idolId === '藤田琴音' ? '琴音' : normalized.idolId}不在当前地点。这是制作人自己的行动，不要让她出场或说话。没有与她的互动，relationship_update 写 0。不要输出夸奖任务标记。`
      : '好感度由前端统计。请只根据玩家这一句判断本轮增减，输出 -5 到 +5 的整数；没有实际情感互动时输出 0。',
    soloAction
      ? ''
      : `在全部 beat 之后另起一行写 <relationship_update>{"${normalized.idolId}":1}</relationship_update>。不要把这个标签写进台词、display 或 tts。`,
    soloAction || issueMode ? '' : praiseQuestHint(normalized),
    issueMode ? buildIssuePrompt(normalized, { present: !soloAction }) : '',
    rest ? restDayPromptLine(normalized) : describeSlotForPrompt(normalized.slotDay),
    calendarPromptLine(normalized),
    misuzuWeatherPromptLine(normalized),
    incidentPromptLine(normalized),
    growthContextLine(normalized),
    bondContextLine(normalized),
    shopContextLine(normalized),
    buildSmashPromptContext(normalized.smash, { idolId: normalized.idolId, day: normalized.day }),
    snsPromptLine(normalized),
    dayMemoryContext(normalized),
    buildStoryWitnessPrompt(normalized),
    buildEventWriterContext(normalized),
  ].filter(Boolean).join('\n');
}
