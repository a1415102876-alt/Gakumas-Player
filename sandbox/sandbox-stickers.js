// LINE 表情包：assets/Stickers 里的 GIF。消息里用「[表情:藤田琴音-开心]」这样的标记保存，
// 渲染时换成图片，发给 AI 时换成文字说明。纯函数，方便在 node 里测试。

export const STICKER_DIR = './assets/Stickers';

// 文件名就是「偶像-标签」。浏览器不能列目录，所以这里写死清单；加新图时在这里补一行。
const STICKER_FILES = [
  '花海咲季-鬼脸', '花海咲季-起床', '花海咲季-微笑',
  '月村手毬-吃饭', '月村手毬-生气', '月村手毬-打电话',
  '藤田琴音-开心', '藤田琴音-喜欢', '藤田琴音-无语',
  '雨夜燕-得意', '雨夜燕-慌张', '雨夜燕-生气',
  '仓本千奈-开心', '仓本千奈-震惊', '仓本千奈-兴奋',
  '筱泽广-OK', '筱泽广-疲倦', '筱泽广-POWER',
  '有村麻央-拒绝', '有村麻央-哈欠', '有村麻央-你好',
  '紫云清夏-惊讶', '紫云清夏-应援', '紫云清夏-OK',
  '姬崎莉波-膝枕', '姬崎莉波-比心', '姬崎莉波-害羞',
  '葛城莉莉娅-捏脸', '葛城莉莉娅-应援', '葛城莉莉娅-问号',
  '花海佑芽-蹦跳', '花海佑芽-突然出现', '花海佑芽-得意',
  '十王星南-盘算', '十王星南-闪亮登场', '十王星南-微笑',
  '秦谷美玲-盯', '秦谷美玲-气呼呼', '秦谷美玲-哈欠',
];

// 文件名用字和手机好友名不一致的偶像。
const FILE_IDOL_ALIASES = Object.freeze({ 秦谷美玲: '秦谷美铃' });

export const PHONE_STICKERS = Object.freeze(STICKER_FILES.map((file) => {
  const cut = file.lastIndexOf('-');
  const fileIdol = file.slice(0, cut);
  const idol = FILE_IDOL_ALIASES[fileIdol] || fileIdol;
  const label = file.slice(cut + 1);
  return Object.freeze({
    id: `${idol}-${label}`,
    idol,
    label,
    src: `${STICKER_DIR}/${encodeURIComponent(file)}.gif`,
  });
}));

const BY_ID = new Map(PHONE_STICKERS.map((sticker) => [sticker.id, sticker]));

/** 有表情包的偶像，按清单顺序。 */
export const STICKER_IDOLS = Object.freeze([...new Set(PHONE_STICKERS.map((sticker) => sticker.idol))]);

export function stickersFor(idol) {
  const name = String(idol || '').trim();
  return PHONE_STICKERS.filter((sticker) => sticker.idol === name);
}

export function stickerById(id) {
  return BY_ID.get(String(id || '').trim()) || null;
}

// 接受 AI 常见的写法：[表情:开心]、【表情：开心】、[sticker: 藤田琴音-开心]。
const TOKEN_SOURCE = String.raw`[\[【]\s*(?:表情包?|贴图|sticker)\s*[:：]\s*([^\]】\n]{1,24}?)\s*[\]】]`;

function tokenRegex() {
  return new RegExp(TOKEN_SOURCE, 'gi');
}

const squash = (value) => String(value || '').replace(/[\s·・\-－—_「」『』"“”]/g, '').toLowerCase();

/**
 * 把标记里的文字解析成一张表情包。先找完整 id，再在说话的偶像自己的表情包里按标签找，
 * 最后在全部表情包里找唯一匹配的标签。找不到返回 null。
 * ownOnly：只认 idol 自己的表情包（偶像的回复用这个，免得编出别人的或不存在的）。
 */
export function resolveSticker(ref, idol = '', { ownOnly = false } = {}) {
  const raw = String(ref || '').trim();
  if (!raw) return null;
  if (ownOnly) {
    const found = resolveSticker(raw, idol);
    return found && found.idol === String(idol || '').trim() ? found : null;
  }
  const exact = stickerById(raw.replace(/[：:\s]/g, '-').replace(/-+/g, '-'));
  if (exact) return exact;
  const key = squash(raw);
  const full = PHONE_STICKERS.find((sticker) => squash(sticker.id) === key);
  if (full) return full;
  const own = stickersFor(idol).find((sticker) => squash(sticker.label) === key);
  if (own) return own;
  // 只写了名字的一部分，比如「琴音-开心」。
  const partial = PHONE_STICKERS.filter((sticker) => {
    const label = squash(sticker.label);
    const prefix = key.endsWith(label) ? key.slice(0, -label.length) : '';
    return prefix && squash(sticker.idol).includes(prefix);
  });
  if (partial.length === 1) return partial[0];
  const byLabel = PHONE_STICKERS.filter((sticker) => squash(sticker.label) === key);
  return byLabel.length === 1 ? byLabel[0] : null;
}

export function stickerToken(sticker) {
  return sticker?.id ? `[表情:${sticker.id}]` : '';
}

/**
 * 拆成文字段和表情包段。认不出的标记直接丢掉，免得把「[表情:xx]」原样显示出来。
 * @returns {{type:'text', text:string} | {type:'sticker', sticker:object}}[]
 */
export function splitStickerText(text, idol = '', { ownOnly = false } = {}) {
  const source = String(text || '');
  const parts = [];
  let last = 0;
  for (const match of source.matchAll(tokenRegex())) {
    const before = source.slice(last, match.index).trim();
    if (before) parts.push({ type: 'text', text: before });
    const sticker = resolveSticker(match[1], idol, { ownOnly });
    if (sticker) parts.push({ type: 'sticker', sticker });
    last = match.index + match[0].length;
  }
  const rest = source.slice(last).trim();
  if (rest) parts.push({ type: 'text', text: rest });
  return parts;
}

/** 存档前统一成完整 id；认不出的标记去掉；一条消息最多留 maxStickers 张。 */
export function normalizeStickerTokens(text, idol = '', { maxStickers = 1, ownOnly = false } = {}) {
  let kept = 0;
  return splitStickerText(text, idol, { ownOnly })
    .map((part) => {
      if (part.type === 'text') return part.text;
      kept += 1;
      return kept <= maxStickers ? stickerToken(part.sticker) : '';
    })
    .filter(Boolean)
    .join('\n');
}

// 模型有时会学系统给它的说明，自己写「（发了一张琴音的表情包「开心」）」。括号里提到表情包/贴图的都算。
const DESCRIPTION = /[（(][^（）()\n]{0,40}?(?:表情包|贴图|表情)[^（）()\n]{0,40}?[）)]/g;

/**
 * 偶像回复里的表情包：只认她自己的；学来的「（发了一张…表情包「…」）」能对上她自己的就换成标记，
 * 对不上（编的、别人的）就删掉。allowSticker 为 false 时去掉表情包，除非整条只有表情包。
 */
export function cleanIdolStickers(text, idol, { allowSticker = true } = {}) {
  const name = String(idol || '').trim();
  const converted = String(text || '').replace(DESCRIPTION, (whole) => {
    const label = whole.match(/[「『"“]([^」』"”]{1,16})[」』"”]/)?.[1] || '';
    const who = (whole.match(/([^（(「『"“\s]{1,12}?)的(?:表情包|贴图)/)?.[1] || '').replace(/^(?:发了|发送了?|丢了|甩了|一张|一个)+/, '');
    const mine = !who || /^(?:我|自己)/.test(who) || name.includes(who) || who.includes(name);
    const sticker = label && mine ? resolveSticker(label, name, { ownOnly: true }) : null;
    return sticker ? `\n${stickerToken(sticker)}\n` : '';
  });
  const clean = normalizeStickerTokens(converted, name, { maxStickers: 1, ownOnly: true });
  if (allowSticker || !hasStickerToken(clean)) return clean;
  const textOnly = splitStickerText(clean, name).filter((part) => part.type === 'text').map((part) => part.text).join('\n');
  return textOnly || clean;
}

export function hasStickerToken(text) {
  return tokenRegex().test(String(text || ''));
}

/** 通知横幅和聊天列表里的一行预览。 */
export function stickerPreview(text) {
  return String(text || '').replace(tokenRegex(), (whole, ref) => {
    const sticker = resolveSticker(ref);
    return sticker ? `[表情包·${sticker.label}]` : '[表情包]';
  }).replace(/\s+/g, ' ').trim();
}

/** 发给 AI 的写法：制作人发的图换成文字说明，偶像自己发过的保持标记，模型照着学。 */
export function stickerTextForPrompt(text, { role = 'user', idol = '' } = {}) {
  return splitStickerText(text, idol).map((part) => {
    if (part.type === 'text') return part.text;
    const { sticker } = part;
    if (role === 'assistant' && sticker.idol === idol) return `[表情:${sticker.label}]`;
    return `（发了一张${sticker.idol}的表情包「${sticker.label}」）`;
  }).join('\n');
}

/** 系统提示里的一句表情包用法；没有表情包的人返回空字符串。 */
export function stickerPromptLine(idol) {
  const own = stickersFor(idol);
  if (!own.length) return '';
  const labels = own.map((sticker) => sticker.label).join('、');
  return [
    `你的 LINE 表情包只有这 ${own.length} 张：${labels}。`,
    `表情包只是点缀：大多数消息不发，只有情绪特别到位时才发一张，最近发过就先别发。发的时候单独一行写 [表情:标签]，标签必须是上面列出的原词，例如 [表情:${own[0].label}]。`,
    '不要编造清单外的表情包，也不要发别人的表情包。',
    '制作人发来的表情包，系统会写成「（发了一张…的表情包「…」）」告诉你。这只是给你看的说明，你的回复里不要写这种句子。',
  ].join('');
}
