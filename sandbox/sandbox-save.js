import { createSandboxState, normalizeSandboxState } from './sandbox-core.js?v=20261202-save-export-v1';
import {
  SANDBOX_PHONE_LIKED_KEY,
  SANDBOX_PHONE_STORAGE_KEY,
  clearPhoneState,
  defaultPhoneState,
  normalizePhoneState,
  readPhoneState,
  writePhoneState,
} from './sandbox-phone.js?v=20261202-save-export-v1';

export const SANDBOX_STORAGE_KEY = 'hatsuFreeSandboxStateV1';
export const SANDBOX_SAVE_EXPORT_FORMAT = 'hatsu-sandbox-save';
export const SANDBOX_SAVE_EXPORT_VERSION = 2;

const SLOT_LABELS = Object.freeze(['上午', '午休', '放学后', '傍晚', '夜晚']);
const VISIBILITY_LABELS = Object.freeze({ sns: '初星圈', line: '私信', secret: '私下秘密', quiet: '早睡休息' });

function resolveStorage(storage) {
  if (storage && typeof storage.getItem === 'function') return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function cleanText(value, max = 400) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function formatClock(minutes) {
  const value = Math.max(0, Math.round(Number(minutes) || 0));
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  const period = hour < 12 ? '上午' : hour < 18 ? '下午' : '晚上';
  return `${period} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function readPhoneMusicLiked(storage) {
  const adapter = resolveStorage(storage);
  if (!adapter) return [];
  try {
    const parsed = JSON.parse(adapter.getItem(SANDBOX_PHONE_LIKED_KEY) || '[]');
    return Array.isArray(parsed) ? [...new Set(parsed.map((item) => String(item || '').trim()).filter(Boolean))] : [];
  } catch {
    return [];
  }
}

export function writePhoneMusicLiked(storage, liked) {
  const adapter = resolveStorage(storage);
  if (!adapter) return [];
  const clean = Array.isArray(liked) ? [...new Set(liked.map((item) => String(item || '').trim()).filter(Boolean))] : [];
  try {
    adapter.setItem(SANDBOX_PHONE_LIKED_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors.
  }
  return clean;
}

export function readSandboxSave(storage) {
  const adapter = resolveStorage(storage);
  if (!adapter) return createSandboxState();
  try {
    const rawText = adapter.getItem(SANDBOX_STORAGE_KEY);
    if (!rawText) return createSandboxState();
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') return createSandboxState();
    // 兼容旧存档：旧版把手机聊天单独存在 SANDBOX_PHONE_STORAGE_KEY 里，首次读档时自动迁入存档。
    if (!parsed.phone && adapter.getItem(SANDBOX_PHONE_STORAGE_KEY)) {
      parsed.phone = readPhoneState(adapter, { defaultIdol: parsed.idolId });
    }
    return normalizeSandboxState(parsed);
  } catch {
    return createSandboxState();
  }
}

export function writeSandboxSave(state, storage) {
  const normalized = normalizeSandboxState(state);
  const adapter = resolveStorage(storage);
  if (!adapter) return normalized;
  try {
    adapter.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(normalized));
    writePhoneState(adapter, normalized.phone, { defaultIdol: normalized.idolId });
  } catch {
    // Storage may be unavailable in private or quota-limited contexts.
  }
  return normalized;
}

export function clearSandboxSave(storage) {
  const adapter = resolveStorage(storage);
  if (!adapter) return false;
  try {
    adapter.removeItem(SANDBOX_STORAGE_KEY);
    clearPhoneState(adapter);
    return true;
  } catch {
    return false;
  }
}

function countPhoneMessages(phone) {
  return Object.values(phone?.messages || {}).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
}

function buildCalendarSummary(state) {
  const records = state?.calendar?.records && typeof state.calendar.records === 'object' ? state.calendar.records : {};
  const list = [];
  for (const [id, rec] of Object.entries(records)) {
    if (!rec || typeof rec !== 'object') continue;
    const label = id === 'exam' ? '期中考试' : id === 'debut' ? '初次公演' : id;
    list.push({
      id,
      day: Number(rec.day) || 0,
      label,
      rank: rec.rank || '',
      rankLabel: rec.missed ? '缺席' : (rec.rankLabel || rec.rank || ''),
      score: Number(rec.score) || 0,
      gain: Number(rec.gain) || 0,
    });
  }
  return list;
}

function buildIssuesSummary(state) {
  const items = state?.issues?.items && typeof state.issues.items === 'object' ? state.issues.items : {};
  return Object.entries(items)
    .filter(([, item]) => item && item.status && item.status !== 'locked')
    .map(([id, item]) => ({
      id,
      status: item.status,
      progress: Number(item.progress) || 0,
      revealedDay: Number(item.revealedDay) || 0,
      resolvedDay: Number(item.resolvedDay) || 0,
      notes: Array.isArray(item.notes) ? item.notes.map((n) => cleanText(n?.text, 120)).filter(Boolean) : [],
    }));
}

function buildBondSummary(state) {
  const bond = state?.bond && typeof state.bond === 'object' ? state.bond : {};
  const memories = Array.isArray(bond.memories)
    ? bond.memories.map((m) => ({
      level: Number(m?.level) || 0,
      day: Number(m?.day) || 0,
      title: cleanText(m?.title, 60),
      text: cleanText(m?.text, 240),
    })).filter((m) => m.title || m.text)
    : [];
  return {
    level: Number(bond.level) || 1,
    seen: Array.isArray(bond.seen) ? [...bond.seen] : [],
    memories,
  };
}

function buildGrowthSummary(state) {
  const log = Array.isArray(state?.growth?.log) ? state.growth.log : [];
  return log.map((entry) => ({
    day: Number(entry?.day) || 0,
    kind: entry?.kind === 'lesson' ? '公开课' : '训练',
    attribute: entry?.attribute || '',
    step: entry?.step || '',
    title: cleanText(entry?.title, 60),
    note: cleanText(entry?.note, 140),
    gains: cleanText(entry?.gains, 60),
  }));
}

function buildShopSummary(state) {
  const shop = state?.shop && typeof state.shop === 'object' ? state.shop : {};
  return {
    wearing: shop.wearing && typeof shop.wearing === 'object' ? { ...shop.wearing } : {},
    giftLog: Array.isArray(shop.giftLog) ? shop.giftLog.slice(-15) : [],
    games: Array.isArray(shop.games) ? shop.games.slice(-15) : [],
  };
}

function buildSnsSummary(state) {
  const sns = state?.sns && typeof state.sns === 'object' ? state.sns : {};
  const posts = Array.isArray(sns.posts)
    ? sns.posts.map((post) => ({
      day: Number(post?.day) || 0,
      time: cleanText(post?.time, 30),
      author: cleanText(post?.author, 30),
      channel: post?.channel || 'sns',
      kind: post?.kind || '',
      text: cleanText(post?.text, 240),
      liked: Boolean(post?.liked),
      seen: Boolean(post?.seen),
    }))
    : [];
  const nightLog = Array.isArray(sns.nightLog)
    ? sns.nightLog.map((entry) => ({
      day: Number(entry?.day) || 0,
      visibility: entry?.visibility || 'quiet',
      activity: cleanText(entry?.activity, 200),
      nextDayHint: cleanText(entry?.nextDayHint, 80),
      nextDayEffect: entry?.nextDayEffect || {},
    }))
    : [];
  return { posts, nightLog };
}

function buildPhoneLineSummary(phone) {
  const normalized = normalizePhoneState(phone);
  return normalized.friends
    .map((idol) => ({
      idol,
      messages: (normalized.messages[idol] || []).map((msg) => ({
        role: msg.role,
        speaker: msg.role === 'user' ? '制作人' : idol,
        text: msg.text,
      })),
    }))
    .filter((thread) => thread.messages.length > 0);
}

function buildChatSummary(state) {
  const turns = Array.isArray(state?.chatHistory) ? state.chatHistory : [];
  return turns.map((turn) => ({
    day: Number(turn?.day) || 0,
    idolId: turn?.idolId || '',
    role: turn?.role || 'user',
    speaker: turn?.label || (turn?.role === 'user' ? '制作人' : (turn?.idolId || '偶像')),
    text: cleanText(turn?.text || turn?.content, 300),
  })).filter((turn) => turn.text);
}

/** 生成人类与 AI 均可直接阅读的完整上下文摘要与 Markdown 文档。 */
export function buildReadableSaveContext(state, {
  locationLabel = '',
  aiContext = '',
  phone = null,
  phoneMusicLiked = [],
} = {}) {
  const normalized = normalizeSandboxState(state);
  const resolvedPhone = normalizePhoneState(phone ?? normalized.phone, { defaultIdol: normalized.idolId });
  const slotIndex = Number(normalized.slotDay?.slotIndex);
  const slotLabel = Number.isInteger(slotIndex) && SLOT_LABELS[slotIndex] ? SLOT_LABELS[slotIndex] : '';
  const clockLabel = formatClock(normalized.time?.clockMinutes);
  const place = cleanText(locationLabel, 60) || normalized.currentLocationId;
  const calendar = buildCalendarSummary(normalized);
  const issues = buildIssuesSummary(normalized);
  const bond = buildBondSummary(normalized);
  const growthLog = buildGrowthSummary(normalized);
  const shop = buildShopSummary(normalized);
  const sns = buildSnsSummary(normalized);
  const phoneLine = buildPhoneLineSummary(resolvedPhone);
  const chatTurns = buildChatSummary(normalized);
  const dayMemories = Array.isArray(normalized.dayMemories) ? normalized.dayMemories : [];
  const todayActions = Array.isArray(normalized.slotDay?.log) && normalized.slotDay.log.length
    ? normalized.slotDay.log.map((row) => cleanText(row?.label, 40)).filter(Boolean)
    : (normalized.dailyTimeline || []).filter((item) => item.day === normalized.day).map((item) => cleanText(item?.label || item?.kind, 40)).filter(Boolean);

  const md = [
    `# 初星日常沙盒存档上下文`,
    '',
    `## 基本档案`,
    `- 担当偶像：${normalized.idolId}`,
    `- 当前进度：第 ${normalized.day} 日${slotLabel ? ` · ${slotLabel}` : ''}（${clockLabel}）`,
    `- 当前地点：${place}（${normalized.currentLocationId}）`,
    `- 状态数值：活动力 ${normalized.stats.stamina}/100 · 压力 ${normalized.stats.stress}/100 · 好感 ${normalized.stats.trust}/100（羁绊 Lv.${bond.level}）`,
    `- 三项能力：Vo ${normalized.stats.Vo} · Da ${normalized.stats.Da} · Vi ${normalized.stats.Vi}`,
    `- 资源：初星币 ${normalized.wallet.coins} · 知名度 ${normalized.wallet.fame}`,
    todayActions.length ? `- 今日已完成行动：${todayActions.join('、')}` : '',
    normalized.bookends?.farewellText ? `- 最近一次道别（第 ${normalized.bookends.farewellDay || normalized.day} 日）：${normalized.bookends.farewellText}` : '',
    normalized.bookends?.greetingText ? `- 最近一次早安问候（第 ${normalized.bookends.greetDay || normalized.day} 日）：${normalized.bookends.greetingText}` : '',
  ].filter((line) => line !== '');

  if (calendar.length) {
    md.push('', '## 育成日程记录');
    for (const item of calendar) {
      md.push(`- 第 ${item.day} 日 ${item.label}：${item.rankLabel}${item.rank ? `（${item.rank}）` : ''}`);
    }
  }

  if (dayMemories.length) {
    md.push('', '## 往日记忆');
    for (const mem of dayMemories) {
      md.push(`- 第 ${mem.day} 日：${mem.text}`);
    }
  }

  if (bond.memories.length) {
    md.push('', '## 羁绊剧情回忆');
    for (const mem of bond.memories) {
      md.push(`- Lv.${mem.level}（第 ${mem.day} 日）${mem.title ? `《${mem.title}》` : ''}：${mem.text}`);
    }
  }

  if (issues.length) {
    md.push('', '## 偶像课题');
    for (const issue of issues) {
      md.push(`- ${issue.id} [${issue.status}] 进展 ${issue.progress}${issue.notes.length ? ` · 记录：${issue.notes.join('；')}` : ''}`);
    }
  }

  if (growthLog.length) {
    md.push('', '## 训练成长记录');
    for (const entry of growthLog.slice(-15)) {
      md.push(`- 第 ${entry.day} 日 ${entry.attribute}${entry.kind}「${entry.title}」：${entry.note}${entry.gains ? `（${entry.gains}）` : ''}`);
    }
  }

  if (sns.nightLog.length || sns.posts.length) {
    md.push('', '## 初星圈与夜间自由活动');
    for (const night of sns.nightLog) {
      md.push(`- [夜间/${VISIBILITY_LABELS[night.visibility] || night.visibility}] 第 ${night.day} 日：${night.activity}${night.nextDayHint ? `（次日气色：${night.nextDayHint}）` : ''}`);
    }
    for (const post of sns.posts.slice(-15)) {
      md.push(`- [${post.channel === 'line' ? '私信' : '初星圈'}] 第 ${post.day} 日 ${post.author}：${post.text}${post.liked ? ' ♥' : ''}`);
    }
  }

  if (phoneLine.length) {
    md.push('', '## 手机 LINE 聊天记录');
    for (const thread of phoneLine) {
      md.push(`### ${thread.idol}`);
      for (const msg of thread.messages) {
        md.push(`- ${msg.speaker}：${msg.text}`);
      }
    }
  }

  if (chatTurns.length) {
    md.push('', '## 对话上下文记录');
    for (const turn of chatTurns) {
      md.push(`- [第 ${turn.day} 日] ${turn.speaker}：${turn.text}`);
    }
  }

  if (cleanText(aiContext, 10)) {
    md.push('', '## 当前 AI 系统上下文快照', '```text', String(aiContext).trim(), '```');
  }

  return {
    summary: `${normalized.idolId} · 第 ${normalized.day} 日${slotLabel ? ` ${slotLabel}` : ''}（${clockLabel}）· ${place} · 好感 ${normalized.stats.trust} · Vo ${normalized.stats.Vo} / Da ${normalized.stats.Da} / Vi ${normalized.stats.Vi}`,
    profile: {
      idolId: normalized.idolId,
      day: normalized.day,
      slotLabel,
      clockLabel,
      locationId: normalized.currentLocationId,
      locationLabel: place,
      stats: { ...normalized.stats },
      wallet: { ...normalized.wallet },
      bondLevel: bond.level,
      todayActions,
    },
    calendar,
    dayMemories,
    bond,
    issues,
    growthLog,
    shop,
    sns,
    phoneLine,
    phoneMusicLiked: Array.isArray(phoneMusicLiked) ? [...phoneMusicLiked] : [],
    chatHistory: chatTurns,
    aiContext: String(aiContext || ''),
    markdown: md.join('\n'),
  };
}

/** 导出包含全部存档状态、手机聊天记录、音乐收藏与可读上下文的完整存档包。 */
export function exportSandboxSaveBundle(state, {
  storage = null,
  locationLabel = '',
  aiContext = '',
  phone = null,
  phoneMusicLiked = null,
  exportedAt = new Date().toISOString(),
} = {}) {
  const normalizedState = normalizeSandboxState(state);
  const resolvedPhone = normalizePhoneState(phone ?? normalizedState.phone, { defaultIdol: normalizedState.idolId });
  const stateWithPhone = { ...normalizedState, phone: resolvedPhone };
  const liked = Array.isArray(phoneMusicLiked) ? [...phoneMusicLiked] : readPhoneMusicLiked(storage);
  const readableContext = buildReadableSaveContext(stateWithPhone, {
    locationLabel,
    aiContext,
    phone: resolvedPhone,
    phoneMusicLiked: liked,
  });
  return {
    format: SANDBOX_SAVE_EXPORT_FORMAT,
    version: SANDBOX_SAVE_EXPORT_VERSION,
    exportedAt: String(exportedAt || new Date().toISOString()),
    meta: {
      idolId: stateWithPhone.idolId,
      day: stateWithPhone.day,
      clockMinutes: stateWithPhone.time.clockMinutes,
      locationId: stateWithPhone.currentLocationId,
      locationLabel: readableContext.profile.locationLabel,
      summary: readableContext.summary,
      counts: {
        chatTurns: stateWithPhone.chatHistory.length,
        dayMemories: stateWithPhone.dayMemories.length,
        phoneMessages: countPhoneMessages(resolvedPhone),
        snsPosts: Array.isArray(stateWithPhone.sns?.posts) ? stateWithPhone.sns.posts.length : 0,
        nightLogs: Array.isArray(stateWithPhone.sns?.nightLog) ? stateWithPhone.sns.nightLog.length : 0,
        growthEntries: Array.isArray(stateWithPhone.growth?.log) ? stateWithPhone.growth.log.length : 0,
      },
    },
    readableContext,
    state: stateWithPhone,
    phone: resolvedPhone,
    phoneMusicLiked: liked,
  };
}

function looksLikeSandboxState(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  return Boolean(
    typeof obj.idolId === 'string'
    || typeof obj.day === 'number'
    || (obj.stats && typeof obj.stats === 'object')
    || (obj.slotDay && typeof obj.slotDay === 'object')
    || (obj.time && typeof obj.time === 'object'),
  );
}

/** 解析并校验导出的存档包（兼容 v2 完整包、{ state } 包装格式与旧版纯 state JSON）。 */
export function parseSandboxSaveImport(input) {
  let parsed = input;
  if (typeof input === 'string') {
    const raw = input.trim().replace(/^\uFEFF/, '');
    if (!raw) return { ok: false, error: '存档文件为空。' };
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: '存档文件不是有效的 JSON 格式。' };
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '存档数据结构无效。' };
  }

  let rawState = null;
  let rawPhone = null;
  let rawMusicLiked = null;
  if (parsed.format === SANDBOX_SAVE_EXPORT_FORMAT || looksLikeSandboxState(parsed.state)) {
    rawState = parsed.state;
    rawPhone = parsed.phone ?? rawState?.phone ?? null;
    rawMusicLiked = Array.isArray(parsed.phoneMusicLiked) ? parsed.phoneMusicLiked : null;
  } else if (looksLikeSandboxState(parsed)) {
    rawState = parsed;
    rawPhone = parsed.phone ?? null;
  }
  if (!looksLikeSandboxState(rawState)) {
    return { ok: false, error: '未识别到有效的初星沙盒存档内容。' };
  }

  const defaultIdol = String(rawState.idolId || '藤田琴音');
  const phone = rawPhone
    ? normalizePhoneState(rawPhone, { defaultIdol })
    : defaultPhoneState(defaultIdol);
  const state = normalizeSandboxState({ ...rawState, phone });
  const phoneMusicLiked = rawMusicLiked
    ? [...new Set(rawMusicLiked.map((item) => String(item || '').trim()).filter(Boolean))]
    : null;

  return {
    ok: true,
    state,
    phone: state.phone,
    phoneMusicLiked,
    readableContext: parsed.readableContext || null,
    meta: {
      idolId: state.idolId,
      day: state.day,
      clockMinutes: state.time.clockMinutes,
      locationId: state.currentLocationId,
      counts: {
        chatTurns: state.chatHistory.length,
        dayMemories: state.dayMemories.length,
        phoneMessages: countPhoneMessages(state.phone),
        snsPosts: Array.isArray(state.sns?.posts) ? state.sns.posts.length : 0,
        nightLogs: Array.isArray(state.sns?.nightLog) ? state.sns.nightLog.length : 0,
        growthEntries: Array.isArray(state.growth?.log) ? state.growth.log.length : 0,
      },
    },
  };
}

/** 校验并将完整存档写入存储（同时写入主存档、手机聊天记录与音乐收藏）。 */
export function applySandboxSaveImport(input, storage) {
  const parsed = parseSandboxSaveImport(input);
  if (!parsed.ok) return parsed;
  const savedState = writeSandboxSave(parsed.state, storage);
  const musicLiked = parsed.phoneMusicLiked !== null
    ? writePhoneMusicLiked(storage, parsed.phoneMusicLiked)
    : readPhoneMusicLiked(storage);
  return {
    ...parsed,
    state: savedState,
    phone: savedState.phone,
    phoneMusicLiked: musicLiked,
  };
}

export function formatSaveFilename(state, ext = 'json', date = new Date()) {
  const idol = String(state?.idolId || 'sandbox').replace(/[\\/:*?"<>|\s]+/g, '');
  const day = Math.max(1, Math.round(Number(state?.day) || 1));
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `hatsu-sandbox-${idol}-day${day}-${stamp}.${ext}`;
}
