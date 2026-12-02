/**
 * 休息日按小时推进：白天 10:00–20:00 分成 10 个小时，每轮对话写满一个小时。
 *
 * - 时钟由前端推进（每轮一小时），AI 不再写时间标记。
 * - AI 每轮写一段较长的戏（一个小时里接连发生的两三件小事），再给出下一小时的 4 个安排。
 * - 20:00 白天结束，进入晚上：可以看看小手机，然后结束这一天。
 * - 羁绊剧情、游戏机等别的行动也按小时花时间，和这里共用同一条时钟。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
import { isRestDay } from './sandbox-calendar.js?v=20261128-issues-v1';

export const REST_DAY_HOURS = Object.freeze({
  // 休息日睡个懒觉，10:00 开始
  startMinutes: 10 * 60,
  // 每轮对话一小时
  blockMinutes: 60,
  // 白天一共几小时（10:00–20:00）
  blocks: 10,
});

const DAY_END = REST_DAY_HOURS.startMinutes + REST_DAY_HOURS.blockMinutes * REST_DAY_HOURS.blocks;

function int(value, fallback = 0) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

export function clockText(minutes) {
  const value = Math.max(0, int(minutes));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function shortName(idolId) {
  const name = String(idolId || '').trim();
  return name === '藤田琴音' ? '琴音' : name || '担当';
}

/** 休息日白天结束的钟点。 */
export function restDayEndMinutes() {
  return DAY_END;
}

/**
 * 现在这一小时的样子。不是休息日返回 null。
 * { index, total, start, end, startLabel, endLabel, remaining, last, over }
 */
export function restHourView(state) {
  if (!isRestDay(state?.day)) return null;
  const { startMinutes, blockMinutes, blocks } = REST_DAY_HOURS;
  const clock = Math.max(startMinutes, int(state?.time?.clockMinutes, startMinutes));
  const over = clock >= DAY_END;
  const remaining = over ? 0 : Math.ceil((DAY_END - clock) / blockMinutes);
  const end = over ? clock : Math.min(DAY_END, clock + blockMinutes);
  return {
    index: over ? blocks : blocks - remaining + 1,
    total: blocks,
    start: clock,
    end,
    startLabel: clockText(clock),
    endLabel: clockText(end),
    remaining,
    last: remaining === 1,
    over,
  };
}

/** 休息日的早上：时钟早于 10:00 就拨到 10:00。别的日子原样返回。 */
export function restDayMorning(state) {
  if (!isRestDay(state?.day)) return state;
  const clock = int(state?.time?.clockMinutes, 0);
  if (clock >= REST_DAY_HOURS.startMinutes) return state;
  return { ...state, time: { ...(state.time || {}), clockMinutes: REST_DAY_HOURS.startMinutes } };
}

/**
 * 过完一小时：记进今天的时间线，时钟走到这一小时的结尾。
 * 返回 { state, applied, over }；白天已经结束时 applied 为 0。
 */
export function applyRestHour(state, { label = '', locationId = '' } = {}) {
  const view = restHourView(state);
  if (!view || view.over) return { state, applied: 0, over: Boolean(view?.over) };
  const duration = view.end - view.start;
  const entry = {
    day: int(state.day, 1),
    start: view.start,
    duration,
    end: view.end,
    kind: 'rest_hour',
    label: String(label || '休息日').replace(/\s+/g, ' ').trim().slice(0, 60) || '休息日',
    idolId: String(state.idolId || ''),
    locationId: String(locationId || state.currentLocationId || ''),
    commissionId: '',
    costs: {},
    rewards: {},
  };
  return {
    state: {
      ...state,
      dailyTimeline: [...(Array.isArray(state.dailyTimeline) ? state.dailyTimeline : []), entry],
      time: { ...(state.time || {}), clockMinutes: view.end },
    },
    applied: duration,
    over: view.end >= DAY_END,
  };
}

/** 每轮对话的提示词：这一轮要写满一个小时。present=false 是制作人独自度过。 */
export function restHourPrompt(state, { present = true } = {}) {
  const view = restHourView(state);
  if (!view) return '';
  const idol = shortName(state?.idolId);
  if (view.over) {
    return [
      `【休息日 · 晚上】白天（到 ${clockText(DAY_END)}）已经过完了。`,
      present
        ? `这一轮只是晚上的一小段相处，输出 4 到 8 个 beat，带着一天结束的气氛，可以聊聊今天、约好下次，或者准备分开回家。`
        : '这一轮是制作人晚上的一小段独处，输出 2 到 4 个 beat。',
      '不要写时间标记。选项写今晚还能做的小事。',
    ].join('');
  }
  const nextStart = view.end;
  const nextEnd = Math.min(DAY_END, nextStart + REST_DAY_HOURS.blockMinutes);
  const lines = [
    `【休息日 · 第 ${view.index}/${view.total} 小时】这一轮写 ${view.startLabel}–${view.endLabel} 这一整个小时里发生的事，玩家这一句是这一小时的安排或开头。`,
    present
      ? `篇幅比平时长：输出 16 到 24 个 beat（这一条优先于上面 8 到 12 个的要求）。这一小时里可以接连发生两三件小事：边走边聊、吃点东西、看到什么、一点小插曲……时间在剧情里自然往前走，不要只写一来一回。`
      : '制作人独自度过这一小时：输出 4 到 8 个 beat，写他做了什么、这一小时怎么过去的（这一条优先于上面的篇幅要求）。',
    `结尾停在 ${view.endLabel} 左右，给下一小时留个出口。不要写时间标记，前端会把时钟推进一小时。`,
  ];
  if (view.last) {
    lines.push(`这是白天的最后一小时，写到傍晚收尾的气氛${present ? `，${idol}差不多要回去了` : ''}。4 个选项写今晚可以做的小事。`);
  } else {
    lines.push(`4 个选项写成下一小时（${clockText(nextStart)}–${clockText(nextEnd)}）可以${present ? `和${idol}一起` : ''}做的安排，每个都够做一个小时，比如换个地方逛逛、一起吃饭、找个地方坐下来聊天（这一条优先于下面选项的顺序和样例）。`);
  }
  return lines.join('\n');
}
