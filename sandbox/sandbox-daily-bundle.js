/**
 * 每日打包 AI 请求：把原本会同时/接连发出的多个后台规划提示词合并成「同一次请求」。
 *
 * - 开局 / 读档 / 调时间：1 次请求同时拿到「今日故事指导（含支线手机线索）+ 今日 3 条对外商业委托」。
 * - 跨日结算：1 次请求同时拿到「昨日记忆 +（若未道别）补发晚安 LINE + 今日故事指导（含支线手机线索）+ 今日 3 条委托」。
 *   全部落盘后再串行生成早安问候，彻底避免多个提示词同时发出或在队列里连环阻塞。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
import { buildDayMemoryPrompt, sanitizeDayMemory } from './sandbox-journal.js?v=20261202-calendar-time-v1';
import { buildStoryGuidePrompt, canonicalStoryIdol, parseStoryGuide } from './sandbox-story-guide.js?v=20261125-calendar-v1';
import { buildCommissionPlanPrompt, commissionBoardFromPool, parseCommissionBoard } from './sandbox-commissions.js?v=20261125-calendar-v1';
import { buildFarewellLinePrompt, cleanLineText } from './sandbox-day-bookends.js?v=20261202-calendar-time-v1';
import { applySideStoryClueText, planSideStoryBoard } from './sandbox-side-story-plan.js?v=20261125-calendar-v1';

function text(value, max = 200) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function extractJson(raw) {
  const source = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  if (!source) return null;
  try {
    const parsed = JSON.parse(source);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch { /* fall through to outer braces */ }
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(source.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * 组装单次打包提示词，按需包含：
 * - memory：昨日记忆（跨日）
 * - missedFarewell：前一天未道别时的晚安 LINE（跨日且未道别）
 * - stories：今日故事指导（每条自带 title/today/post/reply/missed 手机线索文案，免去二次请求）
 * - quests：今日 3 条对外商业委托
 */
export function buildDailyBundlePrompt({
  state = {},
  endingState = null,
  includeMemory = false,
  includeMissedFarewell = false,
  includeStories = true,
  includeCommissions = true,
  restDayLine = '',
} = {}) {
  const day = Math.max(1, Math.round(Number(state.day) || 1));
  const idolName = text(state.idolId, 24) || '藤田琴音';
  const fame = Math.max(0, Math.round(Number(state.wallet?.fame) || 0));
  const sections = [
    `[初星学园沙盒 · 第 ${day} 日合并规划（单次请求）]`,
    '请在一个 JSON 对象里同时完成下面列出的所有字段，不要拆成多段输出，不要写 Markdown 解释。',
  ];
  const schemaFields = [];

  if (includeMemory && endingState) {
    sections.push(
      '',
      '=== 字段 1：memory（昨日记忆正文，字符串） ===',
      buildDayMemoryPrompt(endingState),
    );
    schemaFields.push('"memory": "一段 80~180 字的昨日记忆正文（无标题、无标签）"');
  }

  if (includeMissedFarewell && endingState) {
    sections.push(
      '',
      '=== 字段 2：missedFarewell（补发晚安 LINE 正文，字符串） ===',
      buildFarewellLinePrompt(endingState, endingState.day, { includeNightActivity: false }),
    );
    schemaFields.push('"missedFarewell": "一到两句口语晚安 LINE（不要引号或名字）"');
  }

  if (includeStories) {
    sections.push(
      '',
      `=== 字段 ${schemaFields.length + 1}：stories（今日故事指导 + 手机线索文案，数组） ===`,
      buildStoryGuidePrompt(state, ''),
      restDayLine || '',
      '补充要求：每条 story 对象除了 idols / locationId / start / end / premise / brief 外，请同时附带以下手机线索字段（免去二次改写）：',
      '- title：不超过 12 字的话题标题',
      '- today：Hatsuboshi Today 一句播报（只给粗略时间、地点和人物，不剧透，不超过 50 字）',
      '- post：{"author":"出场偶像之一","text":"初星圈第一人称口语动态，带出时间地点，不超过 60 字"}',
      '- reply：{"author":"另一位出场偶像","text":"评论区一句回应，不超过 30 字"}',
      '- missed：制作人没去的话，当晚这位偶像发的余波动态，不超过 60 字',
    );
    schemaFields.push('"stories": [{"idols":["花海咲季","仓本千奈"],"locationId":"dance_room","start":"10:00","end":"10:45","premise":"…","brief":"…","title":"…","today":"…","post":{"author":"花海咲季","text":"…"},"reply":{"author":"仓本千奈","text":"…"},"missed":"…"}]');
  }

  if (includeCommissions) {
    sections.push(
      '',
      `=== 字段 ${schemaFields.length + 1}：quests（今日 3 条对外商业委托，数组） ===`,
      buildCommissionPlanPrompt({ idolName, day, fame })
        .replace(/输出格式（严格遵守）：[\s\S]*$/i, '请把 3 条委托直接放在总 JSON 的 "quests" 数组中，不要输出【初星支线开始】标记。'),
    );
    schemaFields.push('"quests": [{"title":"标题","desc":"描述","tag":"stage","locationId":"shopping_mall"}]');
  }

  sections.push(
    '',
    '=== 最终输出格式（严格只输出这一个 JSON 对象） ===',
    `{${schemaFields.join(', ')}}`,
  );
  return sections.filter((line) => line !== undefined && line !== null).join('\n');
}

/**
 * 解析单次打包回复，拆出 memory、missedFarewell、storyGuide、带 AI 线索的 sideStories 和 commissions。
 * 任一子块缺失或格式异常时优雅兜底，不影响其他子块。
 */
export function parseDailyBundle(raw, {
  day = 1,
  now = 8 * 60,
  producedIdolId = '藤田琴音',
  fame = 0,
  includeMemory = false,
  includeMissedFarewell = false,
  includeStories = true,
  includeCommissions = true,
  fallbackMemory = '',
  fallbackFarewell = '',
} = {}) {
  const targetDay = Math.max(1, Math.round(Number(day) || 1));
  const parsed = extractJson(raw);

  const memory = includeMemory
    ? (sanitizeDayMemory(parsed?.memory || '') || fallbackMemory)
    : '';

  const missedFarewell = includeMissedFarewell
    ? cleanLineText(parsed?.missedFarewell || '', fallbackFarewell)
    : '';

  let storyGuide = null;
  let sideStories = null;
  let cluesApplied = false;
  if (includeStories) {
    const rawStories = Array.isArray(parsed?.stories) ? parsed.stories : [];
    storyGuide = parseStoryGuide(JSON.stringify({ stories: rawStories }), {
      day: targetDay,
      producedIdolId,
    });
    const board = planSideStoryBoard(storyGuide, {
      day: targetDay,
      now,
      producedIdolId,
    });
    if (board.items.length && rawStories.length) {
      const produced = canonicalStoryIdol(producedIdolId) || '藤田琴音';
      const clueItems = [];
      for (const item of board.items) {
        const matched = rawStories.find((row) => {
          if (!row || typeof row !== 'object') return false;
          const rowIdols = (Array.isArray(row.idols) ? row.idols : (Array.isArray(row.names) ? row.names : []))
            .map((name) => canonicalStoryIdol(name))
            .filter((name) => name && name !== produced);
          return item.cast.every((name) => rowIdols.includes(name))
            && text(row.premise || row.what, 80) === item.premise;
        });
        if (!matched) continue;
        clueItems.push({
          id: item.id,
          title: matched.title,
          today: matched.today,
          post: matched.post,
          reply: matched.reply,
          missed: matched.missed,
        });
      }
      if (clueItems.length) {
        const dressed = applySideStoryClueText(board, { items: clueItems });
        sideStories = dressed.board;
        cluesApplied = dressed.changed > 0;
      } else {
        sideStories = board;
      }
    } else {
      sideStories = board;
    }
  }

  let commissions = null;
  if (includeCommissions) {
    const rawQuests = Array.isArray(parsed?.quests) ? parsed.quests : [];
    commissions = rawQuests.length
      ? parseCommissionBoard(JSON.stringify({ quests: rawQuests }), { day: targetDay, idolName: producedIdolId, fame })
      : null;
    if (!commissions) {
      commissions = commissionBoardFromPool({ day: targetDay, idolName: producedIdolId, fame });
    }
  }

  return {
    ok: Boolean(parsed),
    memory,
    missedFarewell,
    storyGuide,
    sideStories,
    cluesApplied,
    commissions,
  };
}
