import { chatTransport } from '../chat-transport.js?v=20261121-st-port-v4';
import { activateTavernWorldbook } from '../worldbook-scan.js?v=20261205-line-worldbook';
import { readStoredFreeChatSettings } from './sandbox-chat.js?v=20261121-st-port-v4';
import { describeGenerationFailure, shouldAutoRetry } from './sandbox-retry.js?v=20261125-retry-v1';
import { STICKER_IDOLS, cleanIdolStickers, hasStickerToken, normalizeStickerTokens, splitStickerText, stickerById, stickerPreview, stickerPromptLine, stickerTextForPrompt, stickerToken, stickersFor } from './sandbox-stickers.js?v=20261210-sticker-limit';

export const SANDBOX_PHONE_STORAGE_KEY = 'hatsuSandboxPhoneV1';
export const SANDBOX_PHONE_LIKED_KEY = 'hatsu_phone_music_liked_v1';
export const SANDBOX_PHONE_MUSIC_CDN = 'https://pub-cfdeb8f85de84d8193695eca002e7880.r2.dev';

export const SANDBOX_PHONE_IDOLS = [
  '藤田琴音', '有村麻央', '姬崎莉波', '花海咲季', '花海佑芽', '紫云清夏',
  '葛城莉莉娅', '十王星南', '秦谷美铃', '雨夜燕', '月村手毬', '仓本千奈', '筱泽广', '贺阳燐羽', '亚纱里老师',
];

export const PHONE_IDOL_PROFILES = Object.freeze({
  藤田琴音: Object.freeze({ avatar: './assets/ui/avatar/kotone.webp', color: '#f6b83b', handle: 'kotone_fujita', verified: true }),
  花海咲季: Object.freeze({ avatar: './assets/ui/avatar/hski.webp', color: '#e84b5c', handle: 'saki_hanami', verified: true }),
  月村手毬: Object.freeze({ avatar: './assets/ui/avatar/ttmr.webp', color: '#4c74c9', handle: 'temari_tsukimura', verified: true }),
  花海佑芽: Object.freeze({ avatar: './assets/ui/avatar/hume.webp', color: '#f26a4b', handle: 'ume_hanami', verified: true }),
  有村麻央: Object.freeze({ avatar: './assets/ui/avatar/mao.webp', color: '#9b6cd9', handle: 'mao_arimura', verified: true }),
  仓本千奈: Object.freeze({ avatar: './assets/ui/avatar/kcna.webp', color: '#f29a38', handle: 'china_kuramoto', verified: true }),
  葛城莉莉娅: Object.freeze({ avatar: './assets/ui/avatar/kllj.webp', color: '#78bfb4', handle: 'lilja_katsuragi', verified: true }),
  紫云清夏: Object.freeze({ avatar: './assets/ui/avatar/ssmk.webp', color: '#64c454', handle: 'sumika_shiun', verified: true }),
  筱泽广: Object.freeze({ avatar: './assets/ui/avatar/shro.webp', color: '#52b2c8', handle: 'hiro_shinosawa', verified: true }),
  姬崎莉波: Object.freeze({ avatar: './assets/ui/avatar/hrnm.webp', color: '#e57ea9', handle: 'rinami_himesaki', verified: true }),
  十王星南: Object.freeze({ avatar: './assets/ui/avatar/jsna.webp', color: '#d4a64a', handle: 'sena_juo', verified: true }),
  秦谷美铃: Object.freeze({ avatar: './assets/ui/avatar/hmsz.webp', color: '#7b93db', handle: 'misuzu_hataya', verified: true }),
  雨夜燕: Object.freeze({ avatar: './assets/ui/avatar/atbm.webp', color: '#5c6ea8', handle: 'tsubame_amaya', verified: true }),
  贺阳燐羽: Object.freeze({ avatar: '', color: '#7a5c8f', handle: 'rinha_kaya', verified: true }),
  亚纱里老师: Object.freeze({ avatar: '', color: '#6b8e78', handle: 'asari_sensei', verified: true }),
});

function phoneProfile(name) {
  const key = String(name || '').trim();
  if (PHONE_IDOL_PROFILES[key]) return PHONE_IDOL_PROFILES[key];
  let hash = 0;
  for (const ch of key) hash = ((hash * 31) + ch.codePointAt(0)) >>> 0;
  const palette = ['#64748b', '#0ea5e9', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981'];
  return {
    avatar: '',
    color: palette[hash % palette.length],
    handle: `hatsu_fan_${String((hash % 899) + 100)}`,
    verified: false,
  };
}

function renderPhoneAvatar(name, sizeClass = '') {
  const profile = phoneProfile(name);
  const cls = `sp-avatar${sizeClass ? ` ${sizeClass}` : ''}`;
  if (profile.avatar) {
    return `<span class="${cls}" style="background:${profile.color}"><img src="${profile.avatar}" alt="${escapePhoneText(name)}" loading="lazy"></span>`;
  }
  const initial = Array.from(String(name || '?').trim())[0] || '?';
  return `<span class="${cls} is-monogram" style="background:${profile.color}">${escapePhoneText(initial)}</span>`;
}

function socialMetrics(item) {
  const seedStr = `${item?.id || ''}|${item?.author || ''}|${item?.text || ''}`;
  let hash = 2166136261;
  for (const ch of seedStr) {
    hash ^= ch.codePointAt(0);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const isBuzz = item?.kind === 'commission_buzz';
  const baseLikes = isBuzz ? 18 + (hash % 46) : 34 + (hash % 88);
  const reposts = isBuzz ? 4 + ((hash >>> 5) % 14) : 6 + ((hash >>> 5) % 21);
  return {
    likes: baseLikes + (item?.liked ? 1 : 0),
    reposts,
    replies: Array.isArray(item?.replies) ? item.replies.length : 0,
  };
}

const SVG_VERIFIED = '<svg class="sp-verified" viewBox="0 0 24 24" aria-label="认证偶像"><path d="M12 2.5l2.3 2.1 3.1-.3.9 3 2.7 1.6-1 3 1 3-2.7 1.6-.9 3-3.1-.3L12 21.5l-2.3-2.1-3.1.3-.9-3-2.7-1.6 1-3-1-3 2.7-1.6.9-3 3.1.3L12 2.5z"/><path d="M8.6 12.2l2.2 2.2 4.6-4.8" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SVG_COMMENT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
const SVG_REPOST = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>';
const SVG_HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';
const SVG_BOOKMARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>';
const SVG_SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';

export const SANDBOX_PHONE_APPS = [
  { id: 'today', name: 'Hatsuboshi Today', label: 'T', theme: 'linear-gradient(135deg, #f39a3d, #e2513b)', ready: true },
  { id: 'line', name: 'LINE', label: 'L', theme: '#06c755', ready: true },
  { id: 'music', name: '音乐', label: 'M', theme: '#1db954', ready: true },
  { id: 'broadcast', name: '广播部', label: 'B', theme: '#ff8a4c', note: '广播部还连着育成页的节目稿和来访安排。' },
  { id: 'sns', name: '初星圈', label: '星', theme: 'linear-gradient(135deg, #ff6b8a, #f9c584)', ready: true },
  { id: 'world-engine', name: '初星世界引擎', label: '星', theme: 'linear-gradient(135deg, #167c80, #22324a)', note: '初星世界引擎还连着育成页的世界档案。' },
  { id: 'sandbox-console', name: '沙盒控制台', label: 'SC', theme: 'linear-gradient(135deg, #d7874f, #5c3145)', note: '沙盒控制台改的是育成页存档。这边的时间和地点仍在主界面调整。' },
];

export function defaultPhoneState(defaultIdol = '藤田琴音') {
  const idol = SANDBOX_PHONE_IDOLS.includes(String(defaultIdol || '').trim()) ? String(defaultIdol).trim() : '藤田琴音';
  return { friends: [idol], messages: { [idol]: [] } };
}

export function normalizePhoneState(raw, { defaultIdol = '藤田琴音' } = {}) {
  const primary = SANDBOX_PHONE_IDOLS.includes(String(defaultIdol || '').trim()) ? String(defaultIdol).trim() : '藤田琴音';
  const source = raw && typeof raw === 'object' ? raw : {};
  const friends = [];
  const incoming = Array.isArray(source.friends) ? source.friends : [primary];
  for (const name of incoming) {
    const idol = String(name || '').trim();
    if (SANDBOX_PHONE_IDOLS.includes(idol) && !friends.includes(idol)) friends.push(idol);
  }
  if (!friends.includes(primary)) friends.unshift(primary);
  const stored = source.messages && typeof source.messages === 'object' ? source.messages : {};
  const messages = {};
  for (const idol of friends) {
    const list = Array.isArray(stored[idol]) ? stored[idol] : [];
    messages[idol] = list.slice(-40).map((item) => ({
      role: item?.role === 'assistant' ? 'assistant' : 'user',
      text: cleanPhoneReply(item?.text).slice(0, 500),
    })).filter((item) => item.text);
  }
  return { friends, messages };
}

export function readPhoneState(storage, options = {}) {
  try {
    return normalizePhoneState(JSON.parse(storage.getItem(SANDBOX_PHONE_STORAGE_KEY) || 'null'), options);
  } catch {
    return defaultPhoneState(options.defaultIdol);
  }
}

export function writePhoneState(storage, phone, options = {}) {
  storage.setItem(SANDBOX_PHONE_STORAGE_KEY, JSON.stringify(normalizePhoneState(phone, options)));
}

export function clearPhoneState(storage) {
  try {
    storage?.removeItem?.(SANDBOX_PHONE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function addPhoneFriend(phone, name) {
  const next = normalizePhoneState(phone);
  const idol = String(name || '').trim();
  if (!SANDBOX_PHONE_IDOLS.includes(idol)) return { phone: next, added: false };
  if (next.friends.includes(idol)) return { phone: next, added: false };
  next.friends.push(idol);
  next.messages[idol] = [];
  return { phone: next, added: true };
}

/** 偶像最近几条回复里发过表情包，这条就不带（整条只有表情包时除外）。 */
export const PHONE_STICKER_COOLDOWN = 2;

export function appendPhoneMessage(phone, idol, role, text) {
  const next = normalizePhoneState(phone);
  // 表情包标记统一成完整 id。偶像只能发自己清单里的表情包，而且不会条条都发。
  const recentSticker = (next.messages[idol] || [])
    .filter((item) => item.role === 'assistant')
    .slice(-PHONE_STICKER_COOLDOWN)
    .some((item) => hasStickerToken(item.text));
  const clean = (role === 'assistant'
    ? cleanIdolStickers(cleanPhoneReply(text), idol, { allowSticker: !recentSticker })
    : normalizeStickerTokens(cleanPhoneReply(text))).slice(0, 500);
  if (!next.friends.includes(idol) || !clean) return next;
  next.messages[idol] = [...(next.messages[idol] || []), {
    role: role === 'assistant' ? 'assistant' : 'user',
    text: clean,
  }].slice(-40);
  return next;
}

export const PHONE_LINE_FORMAT = '只输出一到三句口语短信，可以带一个表情符号。不要写思考过程，不要写 think_nya，不要输出 JSON，不要调用工具。不要写旁白、环境、动作、心理、其他角色、Beat、镜头、站位、时间标记、好感标签或数值，不要代替制作人说话。';

function phoneGameBodies(source) {
  const closed = [...String(source || '').matchAll(/<game\b[^>]*>([\s\S]*?)<\/game>/gi)]
    .map((match) => String(match[1] || '').trim())
    .filter(Boolean);
  if (closed.length) return closed;
  const open = String(source || '').match(/<game\b[^>]*>([\s\S]*)$/i);
  const rest = String(open?.[1] || '').replace(/<\/game\s*>$/i, '').trim();
  return rest ? [rest] : [];
}

function stripPhoneThink(source) {
  return String(source || '')
    .replace(/<think_nya\b[^>]*>[\s\S]*?<\/think_nya>/gi, '')
    .replace(/<think_nya\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .replace(/<thinking\b[^>]*>[\s\S]*?<\/thinking>/gi, '')
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

function phoneThinkBodies(source) {
  const patterns = [
    /<think_nya\b[^>]*>([\s\S]*?)<\/think_nya>/gi,
    /<think_nya\b[^>]*>([\s\S]*?)<\/think>/gi,
    /<thinking\b[^>]*>([\s\S]*?)<\/thinking>/gi,
    /<think\b[^>]*>([\s\S]*?)<\/think>/gi,
  ];
  const bodies = [];
  for (const pattern of patterns) {
    for (const match of String(source || '').matchAll(pattern)) {
      const text = String(match[1] || '').trim();
      if (text) bodies.push(text);
    }
  }
  return bodies;
}

/** 预设工具常把思考放在 think_nya，短信放在 game。只有思考时不当成回复。 */
function phoneSpokenFromJson(source) {
  const text = String(source || '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const slice = text.slice(start, end + 1);
  if (!/think_nya|game_content|"game"|story_body/.test(slice)) return null;
  let data;
  try { data = JSON.parse(slice); } catch { return null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (typeof data.arguments === 'string' || (data.arguments && typeof data.arguments === 'object')) {
    const nested = phoneSpokenFromJson(typeof data.arguments === 'string' ? data.arguments : JSON.stringify(data.arguments));
    if (nested !== null) return nested;
  }
  const prefer = ['game', 'game_content', 'story_body', 'reply', 'message', 'content', 'text'];
  for (const key of prefer) {
    if (typeof data[key] === 'string' && data[key].trim()) return data[key].trim();
  }
  return `${text.slice(0, start)}${text.slice(end + 1)}`.trim();
}

/** 有短信正文就留下。预设的 think_nya 思考单独出现时丢掉。 */
export function extractPhoneLineBody(text) {
  const spoken = phoneSpokenFromJson(text);
  const source = spoken === null ? String(text || '') : spoken;
  if (!source) return '';
  const games = phoneGameBodies(source);
  const visible = stripPhoneThink(games.length ? games.join('\n') : source).trim();
  if (visible) return visible;
  const nestedGames = phoneThinkBodies(source).flatMap((thought) => phoneGameBodies(thought));
  if (nestedGames.length) return stripPhoneThink(nestedGames.join('\n')).trim() || nestedGames.join('\n');
  return '';
}

export function cleanPhoneReply(text) {
  return extractPhoneLineBody(text)
    .replace(/<beat\b[^>]*>[\s\S]*?<\/beat>/gi, '')
    .replace(/【初星时间标记】\s*\d+/g, '')
    .replace(/【初星任务标记】\s*[A-Za-z0-9_-]+/g, '')
    .replace(/<quest_flag\b[^>]*\/?>/gi, '')
    .replace(/<time_mark\b[^>]*\/?>/gi, '')
    .replace(/<relationship_update\b[^>]*\/?>/gi, '')
    .replace(/<scene_cast(?:_patch)?\b[^>]*>[\s\S]*?<\/scene_cast(?:_patch)?>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/^["“「『]+|["”」』]+$/g, '')
    .trim();
}

/** 按酒馆规则激活世界书。扫描缓冲把角色名和阶段标签放在最前，短消息里没出现名字也会命中该角色条目。 */
export function phoneWorldbookLore({
  idol = '',
  history = [],
  worldbookEntries = [],
  scanHint = '',
  userName = '制作人',
} = {}) {
  const entries = Array.isArray(worldbookEntries) ? worldbookEntries : [];
  if (!entries.length) return '';
  const recent = [...history]
    .reverse()
    .map((item) => String(item?.text || item?.content || '').trim())
    .filter(Boolean);
  const hint = String(scanHint || '').trim() || [`当前偶像：${idol}`, userName].filter(Boolean).join('\n');
  const activated = activateTavernWorldbook(entries, [hint, ...recent], {
    characterName: idol,
    userName,
  });
  const lore = activated.map((entry) => String(entry?.content || '').trim()).filter(Boolean).join('\n\n');
  return lore ? `【世界书】\n${lore}` : '';
}

export function buildPhoneLineMessages({
  idol,
  history = [],
  extraContext = '',
  worldbookEntries = [],
  scanHint = '',
  userName = '制作人',
} = {}) {
  const recent = history.slice(-12).map((item) => {
    const role = item.role === 'assistant' ? 'assistant' : 'user';
    return { role, content: stickerTextForPrompt(item.text, { role, idol }) };
  }).filter((item) => item.content);
  const lore = phoneWorldbookLore({
    idol,
    history: recent,
    worldbookEntries,
    scanHint,
    userName,
  });
  const ctx = String(extraContext || '').trim();
  return [
    {
      role: 'system',
      content: [
        lore,
        `你是${idol}，正在用 LINE 和制作人私聊。这是手机里的一条短消息，不是舞台演出，也不推进日程。${PHONE_LINE_FORMAT}`,
        stickerPromptLine(idol),
        ctx,
      ].filter(Boolean).join('\n\n'),
    },
    ...recent,
  ];
}

export async function requestPhoneReply({
  settings,
  idol,
  history,
  extraContext = '',
  worldbookEntries = [],
  scanHint = '',
  userName = '制作人',
  fetchImpl = fetch,
} = {}) {
  const transport = chatTransport(settings || {}, { fetchImpl });
  const { url, model } = transport;
  const keyMissing = transport.kind === 'openai' && !String(settings?.apiKey || '').trim();
  if (!transport.ready || keyMissing) {
    throw new Error('请先在设置里填写闲聊 API。');
  }
  const response = await transport.fetch(url, {
    method: 'POST',
    headers: transport.headers,
    body: JSON.stringify({
      model,
      temperature: 0.8,
      messages: buildPhoneLineMessages({
        idol,
        history,
        extraContext,
        worldbookEntries,
        scanHint,
        userName,
      }),
    }),
  });
  if (!response.ok) throw new Error(`手机聊天没有接通（${response.status}）。`);
  const data = await response.json();
  const text = cleanPhoneReply(data?.choices?.[0]?.message?.content || '');
  if (!text) throw new Error('没有收到回复。');
  return text;
}

/** 带自动重试（临时性网络/网关错误自动重试一次）的手机 LINE 回复请求。 */
export async function requestPhoneReplyWithRetry({
  settings,
  idol,
  history,
  extraContext = '',
  worldbookEntries = [],
  scanHint = '',
  userName = '制作人',
  fetchImpl = fetch,
  maxAttempts = 2,
  onRetry = null,
} = {}) {
  const attempts = Math.max(1, Math.round(Number(maxAttempts) || 2));
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await requestPhoneReply({
        settings,
        idol,
        history,
        extraContext,
        worldbookEntries,
        scanHint,
        userName,
        fetchImpl,
      });
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1 && shouldAutoRetry(error)) {
        onRetry?.({ attempt: attempt + 1, error });
        continue;
      }
      throw error;
    }
  }
  throw lastError || new Error('没有收到回复。');
}

export function phoneMusicUrl(key) {
  const file = String(key || '').trim();
  if (!file) return '';
  if (/^https?:\/\//i.test(file)) return file;
  return `${SANDBOX_PHONE_MUSIC_CDN}/${file.split('/').map(encodeURIComponent).join('/')}`;
}

export function phoneTracks() {
  const list = typeof window !== 'undefined' && Array.isArray(window.HATSU_TRACKS) ? window.HATSU_TRACKS : [];
  return list.filter((track) => track && track.file && track.title);
}

function renderPhoneSticker(sticker) {
  return `<img class="sp-line-sticker" src="${escapePhoneText(sticker.src)}" alt="${escapePhoneText(`表情包：${sticker.label}`)}" title="${escapePhoneText(sticker.label)}" loading="lazy" decoding="async">`;
}

function escapePhoneText(value) {
  return String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

export function mountSandboxPhone({
  getClockLabel = () => '',
  getDayLabel = () => '',
  getDispatchLabel = () => '当前地点',
  onDispatch = null,
  getSideFeed = null,
  onSideFeedSeen = null,
  onPostLike = null,
  getPhone = null,
  setPhone = null,
  runAi = (task) => task(),
  getExtraContext = null,
  getWorldbookEntries = null,
  getWorldbookScanHint = null,
  getSettings = null,
  requestReply = null,
  onIncomingMessage = null,
  onThreadOpen = null,
  // Optional: app ids to show (default: all). The free sandbox leaves out the apps that edit the
  // produce save (广播部 / 世界引擎 / 沙盒控制台).
  apps = null,
  // Optional: a post with `actionLabel` gets a button that calls onPostAction(post.id)
  // (the free sandbox's "记下这条线索").
  onPostAction = null,
  // Optional: apps that draw their own page, e.g. the free sandbox's 初星兼职.
  // Each is { id, name, label, theme, mount(container), title?(), back?() -> handled, refresh?() }.
  customApps = [],
} = {}) {
  const extraApps = (Array.isArray(customApps) ? customApps : []).filter((app) => app?.id && typeof app.mount === 'function');
  const phoneApps = [
    ...(Array.isArray(apps) && apps.length ? SANDBOX_PHONE_APPS.filter((app) => apps.includes(app.id)) : SANDBOX_PHONE_APPS),
    ...extraApps,
  ];
  const root = document.getElementById('sandboxPhone');
  if (!root || root.dataset.bound === '1') {
    return { open() {}, close() {}, refresh() {}, openThread() {}, isViewingThread: () => false };
  }
  root.dataset.bound = '1';
  const home = document.getElementById('sandboxPhoneHome');
  const line = document.getElementById('sandboxPhoneLine');
  const music = document.getElementById('sandboxPhoneMusic');
  const simple = document.getElementById('sandboxPhoneSimple');
  const feed = document.getElementById('sandboxPhoneFeed');
  const feedBody = document.getElementById('sandboxPhoneFeedBody');
  const feedTitle = document.getElementById('sandboxPhoneFeedTitle');
  const grid = document.getElementById('sandboxPhoneGrid');
  const dock = document.getElementById('sandboxPhoneDock');
  const lineBody = document.getElementById('sandboxPhoneLineBody');
  const lineForm = document.getElementById('sandboxPhoneLineForm');
  const lineInput = document.getElementById('sandboxPhoneLineInput');
  const lineTitle = document.getElementById('sandboxPhoneLineTitle');
  const lineStatus = document.getElementById('sandboxPhoneLineStatus');
  const lineRetry = document.getElementById('sandboxPhoneLineRetry');
  const dispatchButton = document.getElementById('sandboxPhoneDispatch');
  const musicList = document.getElementById('sandboxPhoneMusicList');
  const nowTitle = document.getElementById('sandboxPhoneNowTitle');
  const nowArtist = document.getElementById('sandboxPhoneNowArtist');
  const playButton = document.getElementById('sandboxPhonePlay');
  const audio = document.getElementById('sandboxPhoneAudio');
  // One shared page for custom apps, added next to the built-in pages.
  let custom = null;
  let customTitle = null;
  let customBody = null;
  let activeCustom = null;
  if (extraApps.length && simple?.parentElement) {
    custom = document.createElement('div');
    custom.id = 'sandboxPhoneCustom';
    custom.className = 'sandbox-phone-page sandbox-phone-custom';
    custom.hidden = true;
    custom.innerHTML = `<header class="sandbox-phone-bar">
        <button type="button" data-phone-back>返回</button>
        <h2 id="sandboxPhoneCustomTitle">应用</h2>
        <button type="button" data-phone-home>主屏幕</button>
      </header>
      <div id="sandboxPhoneCustomBody" class="sandbox-phone-body sandbox-phone-custom-body"></div>`;
    simple.after(custom);
    customTitle = custom.querySelector('#sandboxPhoneCustomTitle');
    customBody = custom.querySelector('#sandboxPhoneCustomBody');
  }
  let view = 'home';
  let activeIdol = '藤田琴音';
  let lineMode = 'list';
  let pending = false;
  let trackIndex = -1;
  const failedRetries = new Map();

  // 表情包面板：输入框左边的按钮，面板贴在输入栏上方。点一张就直接发出去。
  let stickerOpen = false;
  let stickerTab = '';
  let stickerToggle = null;
  let stickerPanel = null;
  if (lineForm && lineInput && STICKER_IDOLS.length) {
    stickerToggle = document.createElement('button');
    stickerToggle.type = 'button';
    stickerToggle.className = 'sp-sticker-toggle';
    stickerToggle.id = 'sandboxPhoneStickerToggle';
    stickerToggle.setAttribute('aria-label', '表情包');
    stickerToggle.setAttribute('aria-expanded', 'false');
    stickerToggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2"/><circle cx="9" cy="10" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1.1" fill="currentColor" stroke="none"/></svg>';
    lineInput.before(stickerToggle);
    stickerPanel = document.createElement('div');
    stickerPanel.className = 'sp-sticker-panel';
    stickerPanel.id = 'sandboxPhoneStickerPanel';
    stickerPanel.hidden = true;
    lineForm.before(stickerPanel);
  }

  function renderStickerPanel() {
    if (!stickerPanel) return;
    const visible = stickerOpen && lineMode === 'chat' && view === 'line';
    stickerPanel.hidden = !visible;
    stickerToggle.classList.toggle('is-active', visible);
    stickerToggle.setAttribute('aria-expanded', visible ? 'true' : 'false');
    if (!visible) return;
    if (!STICKER_IDOLS.includes(stickerTab)) {
      stickerTab = STICKER_IDOLS.includes(activeIdol) ? activeIdol : STICKER_IDOLS[0];
    }
    const tabs = STICKER_IDOLS.map((idol) => `<button type="button" class="sp-sticker-tab${idol === stickerTab ? ' is-active' : ''}" data-sticker-tab="${escapePhoneText(idol)}" title="${escapePhoneText(idol)}" aria-pressed="${idol === stickerTab}">${renderPhoneAvatar(idol, 'is-sm')}</button>`).join('');
    const cells = stickersFor(stickerTab).map((sticker) => `<button type="button" class="sp-sticker-cell" data-sticker-send="${escapePhoneText(sticker.id)}" ${pending ? 'disabled' : ''}>
        <img src="${escapePhoneText(sticker.src)}" alt="" loading="lazy" decoding="async"><span>${escapePhoneText(sticker.label)}</span>
      </button>`).join('');
    stickerPanel.innerHTML = `<div class="sp-sticker-tabs">${tabs}</div><div class="sp-sticker-grid">${cells}</div>`;
    stickerPanel.querySelector('.sp-sticker-tab.is-active')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  stickerToggle?.addEventListener('click', () => {
    stickerOpen = !stickerOpen;
    renderStickerPanel();
    lineBody.scrollTop = lineBody.scrollHeight;
  });

  stickerPanel?.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-sticker-tab]');
    if (tab) {
      stickerTab = tab.dataset.stickerTab;
      renderStickerPanel();
      return;
    }
    const cell = event.target.closest('[data-sticker-send]');
    const sticker = cell ? stickerById(cell.dataset.stickerSend) : null;
    if (sticker && !pending) void sendUserMessage(stickerToken(sticker));
  });

  function storagePhone() {
    if (typeof getPhone === 'function') return normalizePhoneState(getPhone());
    return readPhoneState(localStorage);
  }

  function savePhone(phone) {
    const normalized = normalizePhoneState(phone);
    if (typeof setPhone === 'function') setPhone(normalized);
    else writePhoneState(localStorage, normalized);
  }

  function show(next) {
    view = next;
    home.hidden = next !== 'home';
    line.hidden = next !== 'line';
    music.hidden = next !== 'music';
    simple.hidden = next !== 'simple';
    if (feed) feed.hidden = next !== 'feed';
    if (custom) custom.hidden = next !== 'custom';
    if (next !== 'custom') activeCustom = null;
    root.dataset.phoneView = next === 'custom' ? `custom:${extraApps.find((app) => app === activeCustom)?.id || ''}` : next;
    root.querySelector('.sandbox-phone-status').classList.toggle('is-line', next === 'line');
    root.querySelector('.sandbox-phone-status').classList.toggle('is-music', next === 'music');
  }

  function renderHome() {
    document.getElementById('sandboxPhoneDate').textContent = getDayLabel();
    document.getElementById('sandboxPhoneClock').textContent = getClockLabel();
    const icon = (app) => `
      <button type="button" class="sandbox-phone-app" data-phone-app="${app.id}">
        <span class="sandbox-phone-app-badge" style="background:${app.theme}">${escapePhoneText(app.label)}</span>
        <span>${escapePhoneText(app.name)}</span>
      </button>`;
    grid.innerHTML = `${phoneApps.map(icon).join('')}
      <div class="sandbox-phone-app is-empty" aria-hidden="true"><span class="sandbox-phone-app-badge">+</span><span>添加应用</span></div>`;
    dock.innerHTML = phoneApps.slice(0, 4).map(icon).join('');
  }

  function renderLineRetry() {
    if (!lineRetry) return;
    const failure = lineMode === 'chat' ? failedRetries.get(activeIdol) : null;
    if (!failure || pending) {
      lineRetry.hidden = true;
      lineRetry.innerHTML = '';
      return;
    }
    const label = failure.kind === 'dispatch' ? '重试邀请' : '重新生成';
    lineRetry.hidden = false;
    lineRetry.innerHTML = [
      `<span>${escapePhoneText(failure.error || '没有收到回复。')}</span>`,
      `<button type="button" class="is-primary" data-phone-retry="${escapePhoneText(failure.kind)}">${label}</button>`,
      '<button type="button" data-phone-retry-dismiss>关闭</button>',
    ].join('');
  }

  function renderLine() {
    const phone = storagePhone();
    const clock = String(getClockLabel() || '21:30');
    lineForm.hidden = lineMode !== 'chat';
    if (lineMode !== 'chat') stickerOpen = false;
    renderStickerPanel();
    line.dataset.lineMode = lineMode;
    lineBody.classList.toggle('is-line-chat', lineMode === 'chat');
    lineBody.classList.toggle('is-line-list', lineMode === 'list');
    lineBody.classList.toggle('is-line-add', lineMode === 'add');
    const addBtn = document.getElementById('sandboxPhoneAdd');
    if (addBtn) {
      addBtn.hidden = lineMode === 'chat';
      addBtn.textContent = lineMode === 'add' ? '完成' : '＋ 添加';
    }
    if (lineMode === 'add') {
      if (lineRetry) lineRetry.hidden = true;
      lineTitle.textContent = '添加好友';
      lineBody.innerHTML = `<div class="sp-line-list">${SANDBOX_PHONE_IDOLS.map((idol) => {
        const added = phone.friends.includes(idol);
        const profile = phoneProfile(idol);
        return `<button type="button" class="sandbox-phone-row sp-line-contact" data-phone-friend="${escapePhoneText(idol)}" ${added ? 'disabled' : ''}>
          ${renderPhoneAvatar(idol, 'is-md')}
          <div class="sp-line-contact-main">
            <strong>${escapePhoneText(idol)}</strong>
            <span>@${escapePhoneText(profile.handle)}</span>
          </div>
          <em class="sp-line-add-pill${added ? ' is-added' : ''}">${added ? '已添加' : '＋ 添加'}</em>
        </button>`;
      }).join('')}</div>`;
      return;
    }
    if (lineMode === 'chat') {
      lineTitle.textContent = activeIdol;
      if (dispatchButton) {
        dispatchButton.hidden = typeof onDispatch !== 'function';
        dispatchButton.textContent = `邀至${String(getDispatchLabel() || '此地')}`;
        dispatchButton.disabled = pending;
      }
      const submitBtn = lineForm?.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = pending;
      const messages = phone.messages[activeIdol] || [];
      const dayPill = `<div class="sp-line-date-pill"><span>${escapePhoneText(getDayLabel() || '今天')}</span></div>`;
      lineBody.innerHTML = messages.length
        ? `${dayPill}${messages.map((item) => {
          const isUser = item.role === 'user';
          const parts = splitStickerText(item.text, isUser ? '' : activeIdol);
          const body = parts.map((part) => (part.type === 'sticker'
            ? renderPhoneSticker(part.sticker)
            : `<p class="sandbox-phone-bubble ${isUser ? 'is-user' : 'is-assistant'}">${escapePhoneText(part.text)}</p>`)).join('');
          if (!body) return '';
          if (isUser) {
            return `<div class="sp-line-msg is-user">
              <div class="sp-line-meta"><em>已读</em><time>${escapePhoneText(clock)}</time></div>
              <div class="sp-line-msg-col is-user">${body}</div>
            </div>`;
          }
          return `<div class="sp-line-msg is-assistant">
            ${renderPhoneAvatar(activeIdol, 'is-sm')}
            <div class="sp-line-msg-col">${body}</div>
            <div class="sp-line-meta"><time>${escapePhoneText(clock)}</time></div>
          </div>`;
        }).join('')}`
        : `${dayPill}<p class="sandbox-phone-empty sp-line-chat-empty">和 ${escapePhoneText(activeIdol)} 开始聊天吧</p>`;
      lineBody.scrollTop = lineBody.scrollHeight;
      renderLineRetry();
      return;
    }
    if (lineRetry) lineRetry.hidden = true;
    lineTitle.textContent = '聊天';
    const searchBar = `<div class="sp-line-search" aria-hidden="true">${SVG_SEARCH}<span>搜索聊天或好友</span></div>`;
    const rows = phone.friends.map((idol) => {
      const list = phone.messages[idol] || [];
      const last = list.at(-1);
      const preview = last?.text ? stickerPreview(last.text) : '点击开始发消息…';
      const badge = list.length ? `<span class="sp-line-count">${Math.min(99, list.length)}</span>` : '';
      return `<button type="button" class="sandbox-phone-row sp-line-thread" data-phone-thread="${escapePhoneText(idol)}">
        ${renderPhoneAvatar(idol, 'is-md')}
        <div class="sp-line-thread-main">
          <div class="sp-line-thread-top"><strong>${escapePhoneText(idol)}</strong><time>${last ? escapePhoneText(clock) : ''}</time></div>
          <div class="sp-line-thread-sub"><span>${escapePhoneText(preview)}</span>${badge}</div>
        </div>
      </button>`;
    }).join('');
    lineBody.innerHTML = `${searchBar}<div class="sp-line-list">${rows}</div>`;
  }

  function likedSet() {
    try { return new Set(JSON.parse(localStorage.getItem(SANDBOX_PHONE_LIKED_KEY) || '[]')); }
    catch { return new Set(); }
  }

  function renderMusic() {
    const tracks = phoneTracks();
    const liked = likedSet();
    musicList.innerHTML = tracks.map((track, index) => `
      <button type="button" class="sandbox-phone-track${index === trackIndex ? ' is-current' : ''}" data-phone-track="${index}">
        <strong>${escapePhoneText(track.title)}</strong>
        <span>${escapePhoneText(track.artist || '')}</span>
        <em>${liked.has(track.file) ? '已喜欢' : '喜欢'}</em>
      </button>`).join('') || '<p class="sandbox-phone-empty">歌单还没有载入。</p>';
    const current = tracks[trackIndex];
    nowTitle.textContent = current?.title || '还没有播放';
    nowArtist.textContent = current?.artist || '';
    playButton.textContent = audio && !audio.paused && current ? '暂停' : '播放';
  }

  function renderFeed(kind, { preserveScroll = false } = {}) {
    const previousScroll = preserveScroll ? feedBody.scrollTop : 0;
    const data = typeof getSideFeed === 'function' ? getSideFeed() : { today: [], posts: [] };
    const note = (item) => (item.note ? `<span class="sp-sns-tag"># ${escapePhoneText(item.note)}</span>` : '');
    feed.dataset.feedKind = kind;
    feedBody.classList.toggle('is-sns-feed', kind !== 'today');
    feedBody.classList.toggle('is-today-feed', kind === 'today');
    if (kind === 'today') {
      feedTitle.textContent = 'Hatsuboshi Today';
      feedBody.innerHTML = data.today.map((item) => `
        <article class="sandbox-phone-news"><time>${escapePhoneText(item.time)}</time><p>${escapePhoneText(item.text)}</p>${item.note ? `<em>${escapePhoneText(item.note)}</em>` : ''}</article>
      `).join('') || '<p class="sandbox-phone-empty">今天还没有播报。</p>';
    } else {
      feedTitle.textContent = '初星圈';
      const storyNames = [];
      for (const post of data.posts || []) {
        if (post.author && PHONE_IDOL_PROFILES[post.author] && !storyNames.includes(post.author)) storyNames.push(post.author);
        for (const r of post.replies || []) {
          if (r.author && PHONE_IDOL_PROFILES[r.author] && !storyNames.includes(r.author)) storyNames.push(r.author);
        }
      }
      for (const fallbackIdol of ['秦谷美铃', '藤田琴音', '花海咲季', '月村手毬', '姬崎莉波']) {
        if (storyNames.length >= 5) break;
        if (!storyNames.includes(fallbackIdol)) storyNames.push(fallbackIdol);
      }
      const storiesHtml = `<div class="sp-stories" aria-label="近期动态头像">${storyNames.slice(0, 6).map((name, idx) => `
        <div class="sp-story${idx < 2 ? ' is-fresh' : ''}">
          <span class="sp-story-ring">${renderPhoneAvatar(name, 'is-story')}</span>
          <small>${escapePhoneText(name.slice(-2))}</small>
        </div>`).join('')}</div>`;
      const tabsHtml = '<div class="sp-sns-tabs" aria-hidden="true"><span class="is-active">为你推荐</span><span>关注动态</span></div>';
      const postsHtml = (data.posts || []).map((item) => {
        const profile = phoneProfile(item.author);
        const metrics = socialMetrics(item);
        const photoHtml = item.photoDataUrl
          ? `<div class="sp-sns-photo-wrap" data-sns-photo-zoom="${escapePhoneText(item.id || item.key || '')}"><img src="${item.photoDataUrl}" alt="${escapePhoneText(item.author)} 照片" loading="lazy"></div>`
          : '';
        const idolReactHtml = item.idolReaction
          ? `<div class="sp-sns-idol-react"><b>${escapePhoneText(item.idolName || item.author)}</b>${escapePhoneText(item.idolReaction)}</div>`
          : '';
        const repliesHtml = item.replies?.length
          ? `<ul class="sp-sns-replies">${item.replies.map((reply) => `
              <li>
                ${renderPhoneAvatar(reply.author, 'is-xs')}
                <div class="sp-sns-reply-body"><b>${escapePhoneText(reply.author)}</b><span>${escapePhoneText(reply.text)}</span></div>
              </li>`).join('')}</ul>`
          : '';
        const clueHtml = item.clueNote
          ? `<div class="sandbox-phone-clue sp-sns-clue"><span class="sp-sns-clue-badge">P 备忘</span><p>${escapePhoneText(item.clueNote.replace(/^制作人备忘[:：]\s*/, ''))}</p></div>`
          : '';
        const actionHtml = item.actionLabel && item.id && typeof onPostAction === 'function'
          ? `<button type="button" class="sp-sns-post-action" data-sns-action="${escapePhoneText(item.id)}">${escapePhoneText(item.actionLabel)}</button>`
          : '';
        const likeBtn = item.canLike && item.id
          ? `<button type="button" class="sandbox-phone-like sp-sns-action is-like${item.liked ? ' is-liked' : ''}" data-sns-like="${escapePhoneText(item.id)}" aria-pressed="${item.liked ? 'true' : 'false'}" title="${item.liked ? '取消点赞' : '点赞'}">${SVG_HEART}<span>${metrics.likes}</span></button>`
          : `<span class="sp-sns-action is-static">${SVG_HEART}<span>${metrics.likes}</span></span>`;
        return `<article class="sandbox-phone-post sp-sns-post${item.kind === 'idol_night' ? ' is-idol' : item.kind === 'commission_buzz' ? ' is-buzz' : ''}">
          <div class="sp-sns-col-avatar">${renderPhoneAvatar(item.author, 'is-md')}</div>
          <div class="sp-sns-col-main">
            <header class="sp-sns-head">
              <strong class="sp-sns-name">${escapePhoneText(item.author)}</strong>
              ${profile.verified ? SVG_VERIFIED : ''}
              <span class="sp-sns-handle">@${escapePhoneText(profile.handle)}</span>
              <time class="sp-sns-time">· ${escapePhoneText(item.time)}</time>
            </header>
            <p class="sp-sns-text">${escapePhoneText(item.text)}</p>
            ${photoHtml}
            ${note(item)}
            <footer class="sandbox-phone-post-foot sp-sns-actions">
              <span class="sp-sns-action is-static">${SVG_COMMENT}<span>${metrics.replies}</span></span>
              <span class="sp-sns-action is-static">${SVG_REPOST}<span>${metrics.reposts}</span></span>
              ${likeBtn}
              <span class="sp-sns-action is-static is-bookmark">${SVG_BOOKMARK}</span>
            </footer>
            ${idolReactHtml}
            ${repliesHtml}
            ${clueHtml}
            ${actionHtml}
          </div>
        </article>`;
      }).join('') || '<p class="sandbox-phone-empty">还没有新动态。</p>';
      feedBody.innerHTML = `${storiesHtml}${tabsHtml}<div class="sp-sns-stream">${postsHtml}</div>`;
    }
    feedBody.scrollTop = previousScroll;
    if (typeof onSideFeedSeen === 'function') onSideFeedSeen((kind === 'today' ? data.today : data.posts).map((item) => item.key));
  }

  function openApp(id) {
    const app = phoneApps.find((entry) => entry.id === id);
    if (!app) return;
    if ((id === 'today' || id === 'sns') && feed) {
      show('feed');
      renderFeed(id);
      return;
    }
    if (id === 'line') {
      lineMode = 'list';
      if (lineStatus) lineStatus.textContent = '';
      show('line');
      renderLine();
      return;
    }
    if (id === 'music') {
      show('music');
      renderMusic();
      return;
    }
    if (custom && extraApps.includes(app)) {
      activeCustom = app;
      show('custom');
      root.dataset.phoneView = `custom:${app.id}`;
      app.mount(customBody);
      customTitle.textContent = app.title?.() || app.name;
      return;
    }
    document.getElementById('sandboxPhoneSimpleTitle').textContent = app.name;
    document.getElementById('sandboxPhoneSimpleText').textContent = app.note;
    show('simple');
  }

  function playTrack(index) {
    const tracks = phoneTracks();
    if (!audio || !tracks.length) return;
    trackIndex = (index + tracks.length) % tracks.length;
    audio.src = phoneMusicUrl(tracks[trackIndex].file);
    audio.play().catch(() => {});
    renderMusic();
  }

  function open(appId = '') {
    renderHome();
    show('home');
    root.hidden = false;
    if (appId) openApp(appId);
  }

  function close() {
    root.hidden = true;
  }

  /** 手机开着并且正停在这位偶像的对话里（新消息不用再弹横幅）。 */
  function isViewingThread(idol) {
    return !root.hidden && view === 'line' && lineMode === 'chat' && activeIdol === String(idol || '').trim();
  }

  /** 打开手机并直接进入某位偶像的 LINE 对话（通知横幅点击用）。 */
  function openThread(idol) {
    const name = String(idol || '').trim();
    const phone = storagePhone();
    renderHome();
    if (!phone.friends.includes(name)) {
      show('home');
      root.hidden = false;
      return false;
    }
    activeIdol = name;
    lineMode = 'chat';
    if (lineStatus && !pending) lineStatus.textContent = '';
    show('line');
    root.hidden = false;
    renderLine();
    if (typeof onThreadOpen === 'function') onThreadOpen(name);
    return true;
  }

  function announceIncoming(idol, text) {
    if (typeof onIncomingMessage === 'function') onIncomingMessage({ idol, text });
  }

  root.addEventListener('click', (event) => {
    if (event.target === root) close();
    const appButton = event.target.closest('[data-phone-app]');
    if (appButton) openApp(appButton.dataset.phoneApp);
    const thread = event.target.closest('[data-phone-thread]');
    if (thread) {
      activeIdol = thread.dataset.phoneThread;
      lineMode = 'chat';
      renderLine();
      if (typeof onThreadOpen === 'function') onThreadOpen(activeIdol);
    }
    const friend = event.target.closest('[data-phone-friend]');
    if (friend && !friend.disabled) {
      const result = addPhoneFriend(storagePhone(), friend.dataset.phoneFriend);
      savePhone(result.phone);
      renderLine();
    }
    const track = event.target.closest('[data-phone-track]');
    if (track) {
      const like = event.target.closest('em');
      const index = Number(track.dataset.phoneTrack);
      const file = phoneTracks()[index]?.file;
      if (like && file) {
        const liked = likedSet();
        if (liked.has(file)) liked.delete(file);
        else liked.add(file);
        localStorage.setItem(SANDBOX_PHONE_LIKED_KEY, JSON.stringify([...liked]));
        renderMusic();
        return;
      }
      playTrack(index);
    }
    if (event.target.closest('[data-phone-back]')) {
      if (view === 'custom' && activeCustom?.back?.()) {
        customTitle.textContent = activeCustom.title?.() || activeCustom.name;
        return;
      }
      if (view === 'line' && lineMode !== 'list') {
        lineMode = 'list';
        renderLine();
      } else {
        show('home');
        renderHome();
      }
    }
    if (event.target.closest('[data-phone-home]')) {
      show('home');
      renderHome();
    }
    if (event.target.id === 'sandboxPhoneAdd') {
      lineMode = lineMode === 'add' ? 'list' : 'add';
      renderLine();
    }
    // Custom apps handle their own clicks; keep the bar title in step with their view.
    // (The app may have re-rendered already, so the click target can be detached.)
    if (view === 'custom' && activeCustom) {
      customTitle.textContent = activeCustom.title?.() || activeCustom.name;
    }
    const actionPost = event.target.closest('[data-sns-action]');
    if (actionPost && typeof onPostAction === 'function') {
      onPostAction(actionPost.dataset.snsAction);
      renderFeed('sns', { preserveScroll: true });
    }
    const likePost = event.target.closest('[data-sns-like]');
    if (likePost && typeof onPostLike === 'function') {
      onPostLike(likePost.dataset.snsLike);
      renderFeed('sns', { preserveScroll: true });
    }
    const zoomWrap = event.target.closest('[data-sns-photo-zoom]');
    if (zoomWrap) {
      const img = zoomWrap.querySelector('img');
      if (img?.src) {
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;z-index:220;display:grid;place-items:center;padding:20px;background:rgba(18,14,12,.85);backdrop-filter:blur(6px);cursor:zoom-out;';
        ov.innerHTML = `<img src="${img.src}" alt="照片大图" style="max-width:min(94vw,680px);max-height:92vh;border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.5);">`;
        ov.addEventListener('click', () => ov.remove());
        document.body.append(ov);
      }
    }
  });

  async function requestReplyForIdol(targetIdol) {
    if (pending) return;
    const settings = typeof getSettings === 'function' ? getSettings() : readStoredFreeChatSettings(localStorage);
    const currentPhone = storagePhone();
    const history = currentPhone.messages[targetIdol] || [];
    if (!history.length) return;
    failedRetries.delete(targetIdol);
    pending = true;
    if (lineStatus) lineStatus.textContent = '正在等待回复…';
    renderLine();
    try {
      const extraContext = typeof getExtraContext === 'function' ? String(getExtraContext(targetIdol) || '') : '';
      let worldbookEntries = typeof getWorldbookEntries === 'function' ? getWorldbookEntries(targetIdol) : [];
      if (worldbookEntries && typeof worldbookEntries.then === 'function') worldbookEntries = await worldbookEntries;
      const scanHint = typeof getWorldbookScanHint === 'function' ? String(getWorldbookScanHint(targetIdol) || '') : '';
      const reply = await runAi(() => (typeof requestReply === 'function'
        ? requestReply({ idol: targetIdol, history, extraContext, worldbookEntries, scanHint })
        : requestPhoneReplyWithRetry({
          settings,
          idol: targetIdol,
          history,
          extraContext,
          worldbookEntries,
          scanHint,
          onRetry: () => {
            if (lineStatus) lineStatus.textContent = '网络波动，正在自动重试…';
          },
        })));
      const updated = appendPhoneMessage(storagePhone(), targetIdol, 'assistant', reply);
      savePhone(updated);
      failedRetries.delete(targetIdol);
      announceIncoming(targetIdol, updated.messages[targetIdol]?.at(-1)?.text || reply);
      if (lineStatus) lineStatus.textContent = '';
    } catch (error) {
      const msg = describeGenerationFailure(error) || error?.message || '没有收到回复。';
      failedRetries.set(targetIdol, { kind: 'reply', error: msg });
      if (lineStatus) lineStatus.textContent = '';
    } finally {
      pending = false;
      renderLine();
    }
  }

  async function requestDispatchForIdol(targetIdol) {
    if (pending || typeof onDispatch !== 'function') return;
    failedRetries.delete(targetIdol);
    pending = true;
    if (lineStatus) lineStatus.textContent = `正在联系${targetIdol}…`;
    renderLine();
    try {
      const result = await onDispatch({ idolId: targetIdol });
      const message = String(result?.message || '').trim();
      if (message) {
        const phone = appendPhoneMessage(storagePhone(), targetIdol, 'assistant', message);
        savePhone(phone);
        announceIncoming(targetIdol, phone.messages[targetIdol]?.at(-1)?.text || message);
      }
      failedRetries.delete(targetIdol);
      if (lineStatus) lineStatus.textContent = '';
    } catch (error) {
      const msg = describeGenerationFailure(error) || error?.message || '联络没有接通。';
      failedRetries.set(targetIdol, { kind: 'dispatch', error: msg });
      if (lineStatus) lineStatus.textContent = '';
    } finally {
      pending = false;
      renderLine();
    }
  }

  lineRetry?.addEventListener('click', (event) => {
    if (event.target.closest('[data-phone-retry-dismiss]')) {
      failedRetries.delete(activeIdol);
      if (lineStatus) lineStatus.textContent = '';
      renderLine();
      return;
    }
    const retryBtn = event.target.closest('[data-phone-retry]');
    if (!retryBtn || pending) return;
    if (retryBtn.dataset.phoneRetry === 'dispatch') void requestDispatchForIdol(activeIdol);
    else void requestReplyForIdol(activeIdol);
  });

  async function sendUserMessage(text) {
    if (!text || pending) return;
    const phone = appendPhoneMessage(storagePhone(), activeIdol, 'user', text);
    savePhone(phone);
    await requestReplyForIdol(activeIdol);
  }

  lineForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = lineInput.value.trim();
    if (!text || pending) return;
    lineInput.value = '';
    stickerOpen = false;
    await sendUserMessage(text);
  });

  dispatchButton?.addEventListener('click', () => {
    void requestDispatchForIdol(activeIdol);
  });

  document.getElementById('sandboxPhonePrev')?.addEventListener('click', () => playTrack(trackIndex - 1));
  document.getElementById('sandboxPhoneNext')?.addEventListener('click', () => playTrack(trackIndex + 1));
  playButton?.addEventListener('click', () => {
    if (!audio) return;
    if (trackIndex < 0) {
      playTrack(0);
      return;
    }
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
    renderMusic();
  });
  audio?.addEventListener('play', renderMusic);
  audio?.addEventListener('pause', renderMusic);
  audio?.addEventListener('ended', () => playTrack(trackIndex + 1));
  document.getElementById('sandboxPhoneClose')?.addEventListener('click', close);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !root.hidden) close();
  });

  function refresh() {
    const phone = storagePhone();
    if (!phone.friends.includes(activeIdol)) activeIdol = phone.friends[0] || '藤田琴音';
    if (root.hidden) return;
    renderHome();
    if (view === 'line') renderLine();
    else if (view === 'music') renderMusic();
    else if (view === 'feed') renderFeed(feedTitle?.textContent === 'Hatsuboshi Today' ? 'today' : 'sns');
    else if (view === 'custom' && activeCustom) {
      activeCustom.refresh?.();
      customTitle.textContent = activeCustom.title?.() || activeCustom.name;
    }
  }

  return { open, close, refresh, openThread, isViewingThread };
}
