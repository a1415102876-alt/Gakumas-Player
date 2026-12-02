/**
 * 一天分成四个行动时段和一个夜晚。
 *
 * 每个时段选一个行动：自由探索、训练或委托。行动前玩家在家教室（主页）选择，
 * 选完才前往别的地方；行动结束后回到家教室，进入下一个时段。夜晚不再行动，
 * 只看小手机、结束这一天。
 *
 * 底层仍是分钟时钟：每个时段开始时，时钟固定在该时段的起点。在场偶像、
 * 故事指导、支线窗口都按时钟所在的时段判断，所以不用重写这些系统。
 * 本模块只放纯函数，不碰 DOM。
 */

export const SANDBOX_SLOTS = Object.freeze([
  Object.freeze({ id: 'morning', label: '上午', start: 8 * 60, end: 12 * 60, actions: Object.freeze(['explore', 'training', 'commission']) }),
  Object.freeze({ id: 'midday', label: '午休', start: 12 * 60, end: 14 * 60, actions: Object.freeze(['explore']) }),
  Object.freeze({ id: 'afternoon', label: '放学后', start: 14 * 60, end: 18 * 60, actions: Object.freeze(['explore', 'training', 'commission']) }),
  Object.freeze({ id: 'evening', label: '傍晚', start: 18 * 60, end: 21 * 60, actions: Object.freeze(['explore', 'training', 'commission']) }),
]);
export const NIGHT_SLOT = Object.freeze({ id: 'night', label: '夜晚', start: 21 * 60, end: 24 * 60, actions: Object.freeze([]) });
export const NIGHT_INDEX = SANDBOX_SLOTS.length;

export const SLOT_ACTIONS = Object.freeze({
  explore: Object.freeze({ id: 'explore', label: '自由探索', hint: '在地图上选一个地方，看看谁在那里' }),
  training: Object.freeze({ id: 'training', label: '训练', hint: '和担当一起上课或训练' }),
  commission: Object.freeze({ id: 'commission', label: '委托', hint: '去完成一份外部委托' }),
  // 日历上的固定日程（期中考试、初次公演）。只在那个时段出现，那个时段也只能选它。
  milestone: Object.freeze({ id: 'milestone', label: '日程', hint: '育成日历上的固定日程', scheduled: true }),
});

export const COMPANION_MODES = Object.freeze({
  together: Object.freeze({ id: 'together', label: '一起行动', hint: '担当整天跟着你，可以一起训练' }),
  solo: Object.freeze({ id: 'solo', label: '让她自行活动', hint: '她按自己的安排活动、自己练习，会出现在地图上' }),
});

export const HUB_LOCATION_ID = 'home_classroom';

/** 训练卡片 → 去哪里练。每个地点都能承接对应的行动。 */
export const TRAINING_SPOTS = Object.freeze({
  lesson: Object.freeze({ Vo: 'vocal_room', Da: 'gymnasium', Vi: 'idol_classroom' }),
  training: Object.freeze({ Vo: 'vocal_room', Da: 'dance_room', Vi: 'visual_room' }),
});

/** 担当自行活动、又查不到她的日程时，各时段的默认去处。 */
export const SOLO_FALLBACK_SPOTS = Object.freeze(['idol_classroom', 'idol_rooftop', 'dance_room', 'dorm_terrace']);
/** 担当自行活动时，每个时段自己练出来的能力。 */
export const SOLO_GROWTH = 2;

const STAT_BY_LOCATION = Object.freeze({
  dance_room: 'Da', gymnasium: 'Da', school_ground: 'Da', outing_sports: 'Da',
  vocal_room: 'Vo', broadcast_room: 'Vo', outing_karaoke: 'Vo', outing_radio: 'Vo', outing_festival: 'Vo',
  training_room: 'Da', school_pool: 'Da', visual_room: 'Vi',
});

const PHASES = new Set(['choose', 'acting', 'done']);
const LOG_LIMIT = 8;

function int(value, fallback, min, max) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

function text(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function slotAt(index) {
  const value = int(index, 0, 0, NIGHT_INDEX);
  return value >= NIGHT_INDEX ? NIGHT_SLOT : SANDBOX_SLOTS[value];
}

/** 时钟落在哪个时段。08:00 前算上午，21:00 起算夜晚。 */
export function slotIndexAtMinutes(minutes) {
  const value = Number(minutes) || 0;
  if (value >= NIGHT_SLOT.start) return NIGHT_INDEX;
  const index = SANDBOX_SLOTS.findIndex((slot) => value < slot.end);
  return index < 0 ? NIGHT_INDEX : index;
}

export function slotWindow(index) {
  const slot = slotAt(index);
  return { start: slot.start, end: slot.end };
}

export function emptySlotDay(day = 1, slotIndex = 0) {
  return {
    day: Math.max(1, Math.round(Number(day) || 1)),
    companion: '',
    slotIndex: int(slotIndex, 0, 0, NIGHT_INDEX),
    phase: 'choose',
    action: '',
    visitedLocationId: '',
    log: [],
  };
}

/** 旧存档没有 slotDay 时，按当前时钟落在的时段开始。 */
export function normalizeSlotDay(raw, day = 1, clockMinutes = SANDBOX_SLOTS[0].start) {
  const currentDay = Math.max(1, Math.round(Number(day) || 1));
  if (!raw || typeof raw !== 'object' || Math.round(Number(raw.day)) !== currentDay) {
    return emptySlotDay(currentDay, slotIndexAtMinutes(clockMinutes));
  }
  const action = SLOT_ACTIONS[raw.action] ? raw.action : '';
  const phase = PHASES.has(raw.phase) && (raw.phase === 'choose' || action) ? raw.phase : 'choose';
  const log = Array.isArray(raw.log) ? raw.log
    .filter((item) => item && typeof item === 'object' && SLOT_ACTIONS[item.action])
    .map((item) => ({
      slotIndex: int(item.slotIndex, 0, 0, NIGHT_INDEX - 1),
      action: item.action,
      locationId: text(item.locationId, 60),
      label: text(item.label, 60),
    }))
    .slice(-LOG_LIMIT) : [];
  return {
    day: currentDay,
    companion: COMPANION_MODES[raw.companion] ? raw.companion : '',
    slotIndex: int(raw.slotIndex, 0, 0, NIGHT_INDEX),
    phase: phase === 'choose' ? 'choose' : phase,
    action: phase === 'choose' ? '' : action,
    visitedLocationId: phase === 'choose' ? '' : text(raw.visitedLocationId, 60),
    log,
  };
}

export function chooseCompanion(slotDay, mode) {
  if (!COMPANION_MODES[mode]) return { ok: false, reason: 'unknown_mode', slotDay };
  return { ok: true, slotDay: { ...slotDay, companion: mode } };
}

/**
 * 这个时段能不能选这个行动。原因写成给玩家看的话。
 * milestone：这个时段的固定日程（{ label }），没有就不传。
 */
export function slotActionAvailability(slotDay, action, { milestone = null } = {}) {
  const slot = slotAt(slotDay?.slotIndex);
  const definition = SLOT_ACTIONS[action];
  if (!definition) return { ok: false, reason: '没有这个行动。' };
  if (!slotDay?.companion) return { ok: false, reason: '先决定今天和担当一起行动，还是让她自行活动。' };
  if (slotDay.slotIndex >= NIGHT_INDEX) return { ok: false, reason: '夜晚不再行动。可以看看小手机，然后结束今天。' };
  if (slotDay.phase !== 'choose') return { ok: false, reason: '这个时段已经安排好了。' };
  if (milestone && action !== 'milestone') return { ok: false, reason: `这个时段是${milestone.label}，不能安排别的。` };
  if (action === 'milestone') return milestone ? { ok: true, reason: '' } : { ok: false, reason: '这个时段没有日程。' };
  if (!slot.actions.includes(action)) return { ok: false, reason: `${slot.label}时间太短，只能${slot.actions.map((id) => SLOT_ACTIONS[id].label).join('、')}。` };
  if (action === 'training' && slotDay.companion === 'solo') return { ok: false, reason: '今天担当自行活动，她会自己练习。' };
  return { ok: true, reason: '' };
}

export function startSlotAction(slotDay, action, options = {}) {
  const availability = slotActionAvailability(slotDay, action, options);
  if (!availability.ok) return { ok: false, reason: availability.reason, slotDay };
  return { ok: true, slotDay: { ...slotDay, phase: 'acting', action, visitedLocationId: '' } };
}

/** 自由探索一个时段只去一处；同一处可以再进（比如从店内回到门口）。 */
export function canTravelInSlot(slotDay, locationId) {
  if (slotDay?.phase !== 'acting' || slotDay.action !== 'explore') return false;
  return !slotDay.visitedLocationId || slotDay.visitedLocationId === String(locationId || '');
}

export function recordSlotVisit(slotDay, locationId) {
  if (slotDay?.phase !== 'acting' || slotDay.action !== 'explore') return slotDay;
  return { ...slotDay, visitedLocationId: String(locationId || '') };
}

/** 选了行动但还没真正开始（没出门、没练、没开委托现场）时，可以换一个。 */
export function cancelSlotAction(slotDay) {
  if (slotDay?.phase !== 'acting' || slotDay.visitedLocationId) return { ok: false, slotDay };
  return { ok: true, slotDay: { ...slotDay, phase: 'choose', action: '', visitedLocationId: '' } };
}

export function finishSlotAction(slotDay, { label = '', locationId = '' } = {}) {
  if (slotDay?.phase !== 'acting') return slotDay;
  const entry = {
    slotIndex: Math.min(slotDay.slotIndex, NIGHT_INDEX - 1),
    action: slotDay.action,
    locationId: text(locationId || slotDay.visitedLocationId, 60),
    label: text(label || SLOT_ACTIONS[slotDay.action]?.label, 60),
  };
  return { ...slotDay, phase: 'done', log: [...slotDay.log, entry].slice(-LOG_LIMIT) };
}

/** 能否回到家教室进入下一个时段：这个时段的行动做完才行（自由探索要把外出事件走完）。 */
export function slotCanEnd(slotDay) {
  return slotDay?.phase === 'done';
}

export function nextSlotDay(slotDay) {
  const closed = slotDay?.phase === 'acting' ? finishSlotAction(slotDay) : slotDay;
  return {
    ...closed,
    slotIndex: Math.min(NIGHT_INDEX, (Number(closed?.slotIndex) || 0) + 1),
    phase: 'choose',
    action: '',
    visitedLocationId: '',
  };
}

export function slotClockMinutes(slotDay) {
  return slotAt(slotDay?.slotIndex).start;
}

export function statForLocation(locationId) {
  return STAT_BY_LOCATION[String(locationId || '')] || 'Vi';
}

/** 担当自行活动的一个时段：按她所在地点长一点能力。 */
export function soloGrowthFor(locationId) {
  return { [statForLocation(locationId)]: SOLO_GROWTH };
}

export function soloFallbackSpot(slotIndex) {
  return SOLO_FALLBACK_SPOTS[int(slotIndex, 0, 0, SOLO_FALLBACK_SPOTS.length - 1)];
}

/** 顶栏里的时段条：每个时段的名字和状态。 */
export function slotPips(slotDay) {
  const current = int(slotDay?.slotIndex, 0, 0, NIGHT_INDEX);
  return [...SANDBOX_SLOTS, NIGHT_SLOT].map((slot, index) => ({
    id: slot.id,
    label: slot.label,
    state: index < current ? 'past' : index === current ? 'current' : 'future',
  }));
}

/** 写进 AI 上下文的一句话：现在是哪个时段，担当在不在身边。 */
export function describeSlotForPrompt(slotDay) {
  const slot = slotAt(slotDay?.slotIndex);
  const companion = slotDay?.companion === 'solo' ? '今天担当自行活动，不跟着制作人。' : '今天担当和制作人一起行动。';
  return `现在是${slot.label}。${companion}`;
}
