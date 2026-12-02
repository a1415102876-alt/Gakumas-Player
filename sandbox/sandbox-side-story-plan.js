/**
 * 支线的每日规划、AI 文案、演出提示词和手机动态。
 *
 * 最小可玩版只做"直接赴约"：每天从故事指导的偶像小事里挑 2 件，升级成支线。
 * 地点、时间窗口和奖励全部由前端从故事指导里取，AI 只负责改写线索文案和写现场演出。
 * 没有配置 API 时，模板文案和兜底演出也能完整跑通。
 */
import { getSandboxLocation } from './sandbox-world.js?v=20261125-scenes-v2';
import { canonicalStoryIdol, normalizeStoryGuide } from './sandbox-story-guide.js?v=20261125-calendar-v1';
import { normalizeSideStory, normalizeSideStoryBoard, visibleClues } from './sandbox-side-story.js?v=20261125-calendar-v1';
import { slotAt, slotIndexAtMinutes, slotWindow } from './sandbox-slots.js?v=20261125-calendar-v1';

export const SIDE_STORIES_PER_DAY = 2;
/** 旧版按分钟留出的赶路时间。现在按时段：只要支线的时段还没过去就能赶上。 */
export const SIDE_STORY_LEAD_MINUTES = 0;
/** 担当跟着一起去时，按地点给担当的能力加成。 */
export const SIDE_STORY_COMPANION_BONUS = 6;
/** 支线里每名出场偶像的基础好感。 */
export const SIDE_STORY_BOND = 3;

const DAY_START = 8 * 60;
const GRID = 15;

const STAT_BY_LOCATION = Object.freeze({
  dance_room: 'Da', gymnasium: 'Da', school_ground: 'Da', outing_sports: 'Da',
  vocal_room: 'Vo', broadcast_room: 'Vo', outing_karaoke: 'Vo', outing_radio: 'Vo', outing_festival: 'Vo',
});

function text(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function hash(source) {
  let value = 2166136261;
  for (const char of String(source)) {
    value ^= char.codePointAt(0);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

export function clockLabel(minutes) {
  const value = Math.max(0, Math.round(Number(minutes) || 0));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

/** Hatsuboshi Today 只给粗略时间，例如"下午 3 点前后"。 */
export function roughTimeLabel(minutes) {
  const hour = Math.floor(Math.max(0, Number(minutes) || 0) / 60);
  const period = hour < 12 ? '上午' : hour < 18 ? '下午' : '晚上';
  const shown = hour > 12 ? hour - 12 : hour;
  return `${period} ${shown} 点前后`;
}

function extractJson(raw) {
  const source = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  try { return JSON.parse(source); } catch { /* 尝试截取花括号 */ }
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(source.slice(start, end + 1)); } catch { return null; }
}

function escapeBeat(value) {
  return String(value ?? '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
}

// ---------- 规划 ----------

/**
 * 从故事指导里挑出今天的支线种子：时段还没过去、不含担当、地点不重复、一个时段最多一条。
 * 同一天、同一份故事指导总是挑出同样的结果。
 */
export function pickSideStorySeeds(guide, { day = 1, now = DAY_START, count = SIDE_STORIES_PER_DAY, producedIdolId = '' } = {}) {
  const normalized = normalizeStoryGuide(guide, day);
  if (normalized.day !== day) return [];
  const produced = canonicalStoryIdol(producedIdolId);
  const candidates = normalized.stories
    .map((story, index) => ({ story, index }))
    .filter(({ story }) => slotIndexAtMinutes(story.start) >= slotIndexAtMinutes(now) && !story.idols.includes(produced))
    .sort((a, b) => hash(`${day}:${a.index}:${a.story.locationId}`) - hash(`${day}:${b.index}:${b.story.locationId}`));
  const picked = [];
  for (const candidate of candidates) {
    const clash = picked.some(({ story }) => story.locationId === candidate.story.locationId
      || slotIndexAtMinutes(story.start) === slotIndexAtMinutes(candidate.story.start));
    if (clash) continue;
    picked.push(candidate);
    if (picked.length >= count) break;
  }
  return picked.sort((a, b) => a.story.start - b.story.start);
}

/** 一件偶像小事 → 一条"直接赴约"支线，带模板文案。 */
export function seedToSideStory({ story, index }, { day = 1, slot = 0 } = {}) {
  const location = getSandboxLocation(story.locationId);
  const [host, guest] = story.idols;
  const slotIndex = slotIndexAtMinutes(story.start);
  const slotLabel = slotAt(slotIndex).label;
  return normalizeSideStory({
    id: `ss-${day}-${slot + 1}`,
    day,
    kind: 'meetup',
    origin: { source: 'story_guide', ref: String(index) },
    title: `${location.label}的约定`,
    cast: story.idols,
    premise: story.premise,
    clues: [
      { id: 'today', channel: 'today', text: `${slotLabel}，${location.label}附近可能会遇到${story.idols.join('、')}。`, revealAt: DAY_START },
      {
        id: 'feed', channel: 'feed', author: host,
        text: `${slotLabel}会在${location.label}。路过的话可以来看看。`,
        revealAt: DAY_START,
        replies: guest ? [{ author: guest, text: '我也会在！' }] : [],
      },
    ],
    // 窗口就是整个时段：这个时段去自由探索、到这个地点就能遇上。
    trigger: { type: 'arrive', locationId: story.locationId, window: slotWindow(slotIndex), producedPresence: 'any' },
    rewards: { bond: Object.fromEntries(story.idols.map((name) => [name, SIDE_STORY_BOND])) },
    missedBrief: story.brief,
  }, { day, index: slot });
}

export function planSideStoryBoard(guide, options = {}) {
  const day = Math.max(1, Math.round(Number(options.day) || 1));
  const items = pickSideStorySeeds(guide, { ...options, day })
    .map((seed, slot) => seedToSideStory(seed, { day, slot }))
    .filter(Boolean);
  return normalizeSideStoryBoard({ day, items }, day);
}

/** 担当跟着去时的额外奖励。 */
export function sideStoryCompanionBonus(story) {
  const stat = STAT_BY_LOCATION[story?.trigger?.locationId] || 'Vi';
  return { produced: { [stat]: SIDE_STORY_COMPANION_BONUS } };
}

// ---------- AI 文案 ----------

export function buildSideStoryCluePrompt(board, { producedIdolId = '' } = {}) {
  const items = normalizeSideStoryBoard(board, board?.day).items;
  const rows = items.map((story) => {
    const location = getSandboxLocation(story.trigger.locationId);
    return `- id=${story.id}｜${story.cast.join('、')}｜${location.label}｜${clockLabel(story.trigger.window.start)}–${clockLabel(story.trigger.window.end)}｜${story.premise}`;
  });
  return [
    '下面是今天初星学园里会发生的几件偶像之间的小事。请为每件写手机上的线索文案，让制作人愿意去看看。',
    `制作人的担当是${producedIdolId || '担当偶像'}。担当不在这些小事里，不要写她。`,
    ...rows,
    '每件写：',
    '- title：不超过 12 字，像一条话题标题。',
    '- today：Hatsuboshi Today 的一句播报，只给粗略时间、地点和人物，不要剧透要发生什么，不超过 50 字。',
    '- post：一位出场偶像发在初星朋友圈的动态，第一人称，口语，带出时间和地点，像在邀请别人来，不超过 60 字。author 必须是这件事的出场偶像。',
    '- reply：另一位出场偶像在评论区的一句回应，不超过 30 字。只有一位出场偶像时省略。',
    '- missed：制作人没去的话，当晚这位偶像发的一条余波动态，不超过 60 字。',
    '不要改 id、时间和地点，不要写成色情或暴力，不要复述原作活动剧情。',
    '只输出 JSON：{"items":[{"id":"ss-3-1","title":"…","today":"…","post":{"author":"花海咲季","text":"…"},"reply":{"author":"仓本千奈","text":"…"},"missed":"…"}]}',
  ].join('\n');
}

/**
 * 把 AI 写的文案合并进支线板。只改文字，不碰机制字段；已经触发的支线不再改。
 * 改完不合法的那条保持原样。
 */
export function applySideStoryClueText(board, raw) {
  const current = normalizeSideStoryBoard(board, board?.day);
  const parsed = typeof raw === 'string' ? extractJson(raw) : raw;
  const rows = Array.isArray(parsed?.items) ? parsed.items : [];
  let changed = 0;
  const items = current.items.map((story) => {
    const row = rows.find((item) => text(item?.id, 32) === story.id);
    if (!row || (story.status !== 'hidden' && story.status !== 'hinted')) return story;
    const draft = JSON.parse(JSON.stringify(story));
    const title = text(row.title, 16);
    if (title) draft.title = title;
    const today = draft.clues.find((clue) => clue.channel === 'today');
    if (today && text(row.today, 120)) today.text = text(row.today, 120);
    const feed = draft.clues.find((clue) => clue.channel === 'feed');
    const author = canonicalStoryIdol(row.post?.author);
    if (feed && text(row.post?.text, 120) && story.cast.includes(author)) {
      feed.author = author;
      feed.text = text(row.post.text, 120);
      const replyAuthor = canonicalStoryIdol(row.reply?.author);
      feed.replies = replyAuthor && replyAuthor !== author && story.cast.includes(replyAuthor) && text(row.reply?.text, 60)
        ? [{ author: replyAuthor, text: text(row.reply.text, 60) }]
        : feed.replies.filter((reply) => reply.author !== author);
    }
    if (text(row.missed, 120)) draft.missedBrief = text(row.missed, 120);
    const normalized = normalizeSideStory(draft, { day: current.day });
    if (!normalized) return story;
    changed += 1;
    return normalized;
  });
  return { board: { day: current.day, items }, changed };
}

// ---------- 现场演出 ----------

export function buildSideStoryScenePrompt({ story, background = '', placeLabel = '', clockText = '', producedIdolId = '', producedPresent = false } = {}) {
  const people = [...story.cast, ...(producedPresent && producedIdolId ? [producedIdolId] : [])];
  const scene = text(background, 80);
  const host = story.cast[0];
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `制作人${producedPresent ? `带着${producedIdolId}` : '一个人'}在 ${clockText} 来到${placeLabel}，正好碰上这件事：${story.premise}`,
    `background 固定为 ${scene}。在场的人：${people.join('、')}、制作人。只让这些人开口。`,
    producedPresent ? `${producedIdolId}跟着制作人，可以插一两句话，但主角是${story.cast.join('、')}。` : `${producedIdolId || '担当'}不在场，不要让她出现。`,
    '输出 4 到 6 个 <beat>。把这件事演成眼前的动作和对话，让制作人自然地加入进来，最后有一个小小的收尾。不要写成选项，不要总结主题。',
    '每个偶像 Beat 同时写 <display lang="zh">中文</display><tts lang="ja">日语</tts>。制作人的 Beat 不要写 tts。',
    `样例：<beat speaker="${host}" cue="说话" face="高兴" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">啊，制作人也来了？</display><tts lang="ja">あ、プロデューサーも来たの？</tts></beat>`,
    '在全部 beat 之后另起一行只写一次【初星时间标记】分钟数，只能写 30、45 或 60。',
  ].join('\n');
}

export function buildSideStorySceneFallback({ story, background = '', placeLabel = '' } = {}) {
  const scene = escapeBeat(background);
  const [host, guest] = story.cast;
  const beat = (speaker, line, tts = '') => `<beat speaker="${escapeBeat(speaker)}" cue="说话" face="高兴" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line)}</display>${tts ? `<tts lang="ja">${escapeBeat(tts)}</tts>` : ''}</beat>`;
  return [
    beat(host, `制作人？你也来${placeLabel || '这里'}了啊。`, 'プロデューサー？来てくれたんだ。'),
    guest ? beat(guest, '正好，一起待一会儿吧。', 'ちょうどいいね、一緒にいよう。') : '',
    beat('制作人', '路过看到你们，就过来了。'),
  ].filter(Boolean).join('\n');
}

// ---------- 手机 ----------

const STATUS_NOTE = Object.freeze({ triggered: '正在进行', settled: '去过了', missed: '已经结束', expired: '已经结束' });

/** 手机上 Hatsuboshi Today 和初星朋友圈要显示的内容。朋友圈也会列出昨天支线的余波。 */
export function sideStoryPhoneFeed(state = {}) {
  const day = Math.max(1, Math.round(Number(state.day) || 1));
  const minutes = Math.max(0, Number(state.time?.clockMinutes) || DAY_START);
  const board = normalizeSideStoryBoard(state.sideStories, day);
  const clues = board.day === day ? visibleClues(board, minutes) : { today: [], feed: [] };
  const today = clues.today.map((clue) => ({
    key: `${clue.sideStoryId}:${clue.id}`,
    time: clockLabel(clue.revealAt),
    text: clue.text,
    note: STATUS_NOTE[clue.status] || '',
  }));
  const posts = clues.feed.map((clue) => ({
    key: `${clue.sideStoryId}:${clue.id}`,
    author: clue.author,
    time: `今天 ${clockLabel(clue.revealAt)}`,
    text: clue.text,
    replies: clue.replies,
    note: STATUS_NOTE[clue.status] || '',
  }));
  const archive = Array.isArray(state.sideStoryArchive) ? state.sideStoryArchive : [];
  for (const entry of archive.filter((item) => item.day === day - 1 && item.outcome).reverse()) {
    posts.push({
      key: `${entry.id}:after`,
      author: entry.cast?.[0] || '',
      time: '昨天',
      text: entry.outcome,
      replies: [],
      note: entry.status === 'settled' ? '你去过' : '你没去',
    });
  }
  return { today, posts };
}

export function sideStoryFeedKeys(state = {}) {
  const feed = sideStoryPhoneFeed(state);
  return [...feed.today, ...feed.posts].map((item) => item.key);
}

export function formatSideStoryReward(rewards = {}) {
  const parts = [];
  for (const [key, value] of Object.entries(rewards.produced || {})) parts.push(`担当 ${key} +${value}`);
  for (const [name, value] of Object.entries(rewards.bond || {})) parts.push(`${name}好感 ${value > 0 ? '+' : ''}${value}`);
  if (rewards.coins) parts.push(`初星币 +${rewards.coins}`);
  if (rewards.fame) parts.push(`名声 +${rewards.fame}`);
  return parts.join(' · ');
}
