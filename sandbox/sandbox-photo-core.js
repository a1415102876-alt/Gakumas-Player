/**
 * 自由沙盒「3D 摄影模式 & 初星圈发图」纯数据与 Prompt / 解析模块（无 DOM 依赖）。
 */

export const PHOTO_POSES = Object.freeze([
  Object.freeze({ id: 'piece', label: '比耶', cue: 'piece', desc: '单手比耶' }),
  Object.freeze({ id: 'kiss', label: '飞吻', cue: 'kiss', desc: '俏皮地送出一个飞吻' }),
  Object.freeze({ id: 'happy', label: '开心挥手', cue: 'happy', desc: '开心地挥手微笑' }),
  Object.freeze({ id: 'shy', label: '害羞', cue: 'shy', desc: '有些害羞地微低头' }),
  Object.freeze({ id: 'doya', label: '得意叉腰', cue: 'doya', desc: '得意地叉腰挺胸' }),
  Object.freeze({ id: 'talk-proud', label: '双手抱胸', cue: 'talk-proud', desc: '双手抱胸' }),
  Object.freeze({ id: 'kime', label: '偶像定格', cue: 'kime', desc: '闪耀的偶像定格姿势' }),
  Object.freeze({ id: 'think', label: '托腮思考', cue: 'think', desc: '若有所思地托腮' }),
  Object.freeze({ id: 'greet', label: '优雅鞠躬', cue: 'greet', desc: '优雅地致意' }),
  Object.freeze({ id: 'surprised', label: '吃惊抓拍', cue: 'surprised', desc: '略带惊讶的抓拍瞬间' }),
  Object.freeze({ id: 'talk', label: '自然站姿', cue: 'talk', desc: '自然放松的站姿' }),
]);

export const PHOTO_FACES = Object.freeze([
  Object.freeze({ id: 'happy', label: '微笑', desc: '温柔微笑' }),
  Object.freeze({ id: 'very-happy', label: '灿烂大笑', desc: '元气灿烂大笑' }),
  Object.freeze({ id: 'shy', label: '害羞脸红', desc: '害羞脸红' }),
  Object.freeze({ id: 'neutral', label: '淡定自然', desc: '平静自然' }),
  Object.freeze({ id: 'angry', label: '鼓嘴傲娇', desc: '鼓嘴傲娇' }),
  Object.freeze({ id: 'surprised', label: '惊讶瞪眼', desc: '惊讶眨眼' }),
  Object.freeze({ id: 'sad', label: '委屈巴巴', desc: '略带委屈' }),
  Object.freeze({ id: 'speechless', label: '无语凝噎', desc: '面无表情略显无语' }),
]);

export const PHOTO_LOOKS = Object.freeze([
  Object.freeze({ id: 'camera', label: '看镜头', desc: '直视镜头' }),
  Object.freeze({ id: 'left', label: '撇头看左', desc: '别扭地撇过头看左侧' }),
  Object.freeze({ id: 'right', label: '撇头看右', desc: '轻轻侧头看右侧' }),
]);

export const PHOTO_EFFECTS = Object.freeze([
  Object.freeze({ id: '', label: '无特效', desc: '' }),
  Object.freeze({ id: 'star-eyes', label: '星星眼', desc: '星星眼' }),
  Object.freeze({ id: 'black-lines', label: '无语黑线', desc: '额头挂着黑线' }),
  Object.freeze({ id: 'unequal-eyes', label: '半眯俏皮', desc: '半眯着眼' }),
]);

export const PHOTO_SHOTS = Object.freeze([
  Object.freeze({ id: 'medium', label: '半身人像', shot: 'medium', camera: 'medium_bust' }),
  Object.freeze({ id: 'close', label: '近景特写', shot: 'close', camera: 'telephoto_closeup' }),
  Object.freeze({ id: 'wide', label: '全身取景', shot: 'wide', camera: 'wide' }),
  Object.freeze({ id: 'oblique', label: '斜角氛围', shot: 'medium', camera: 'oblique_medium' }),
  Object.freeze({ id: 'low', label: '仰拍气场', shot: 'medium', camera: 'slight_low_angle' }),
]);

export const PHOTO_FRAMES = Object.freeze([
  Object.freeze({ id: 'polaroid', label: '复古拍立得', desc: '经典白边拍立得相纸' }),
  Object.freeze({ id: 'ins', label: 'Ins 卡片', desc: '极简白框 Ins 风格' }),
  Object.freeze({ id: 'magazine', label: '初星杂志', desc: '初星学园橙白杂志封面' }),
  Object.freeze({ id: 'none', label: '无相框', desc: '无边框原图' }),
]);

export const PHOTO_FILTERS = Object.freeze([
  Object.freeze({ id: 'none', label: '原图直出', css: 'none', tint: null, vignette: 0 }),
  Object.freeze({ id: 'polaroid', label: '复古拍立得', css: 'contrast(1.06) saturate(0.88) sepia(0.18) brightness(1.03)', tint: 'rgba(255, 224, 178, 0.14)', vignette: 0.24 }),
  Object.freeze({ id: 'film', label: '日系胶片', css: 'contrast(0.96) saturate(1.12) brightness(1.06) hue-rotate(-4deg)', tint: 'rgba(186, 230, 253, 0.12)', vignette: 0.14 }),
  Object.freeze({ id: 'sunset', label: '暖阳午后', css: 'contrast(1.05) saturate(1.18) sepia(0.14) brightness(1.04)', tint: 'rgba(255, 168, 92, 0.18)', vignette: 0.18 }),
  Object.freeze({ id: 'dreamy', label: '梦幻柔光', css: 'brightness(1.1) contrast(0.92) saturate(1.15)', tint: 'rgba(255, 192, 222, 0.16)', vignette: 0.1 }),
  Object.freeze({ id: 'mono', label: '黑白纪实', css: 'grayscale(1) contrast(1.16) brightness(1.02)', tint: null, vignette: 0.3 }),
]);

export const PHOTO_STICKER_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'head', label: '头饰 / 脸部' }),
  Object.freeze({ id: 'heart', label: '爱心 / 花环' }),
  Object.freeze({ id: 'deco', label: '线稿 / 装饰' }),
  Object.freeze({ id: 'text', label: '大头贴手写字' }),
]);

export const PHOTO_STICKERS = Object.freeze([
  // 头饰 / 脸部 (11)
  Object.freeze({ id: 'head_bunny_dark', cat: 'head', label: '黑粉蝴蝶结兔耳', src: './assets/photo_stickers/head_bunny_dark.png', w: 142, h: 102 }),
  Object.freeze({ id: 'head_bunny_white', cat: 'head', label: '白粉爱心兔耳', src: './assets/photo_stickers/head_bunny_white.png', w: 133, h: 102 }),
  Object.freeze({ id: 'head_cat_ears', cat: 'head', label: '蝴蝶结猫耳', src: './assets/photo_stickers/head_cat_ears.png', w: 141, h: 90 }),
  Object.freeze({ id: 'head_bear', cat: 'head', label: '小熊头饰', src: './assets/photo_stickers/head_bear.png', w: 130, h: 92 }),
  Object.freeze({ id: 'head_cat_whiskers', cat: 'head', label: '猫咪胡须', src: './assets/photo_stickers/head_cat_whiskers.png', w: 135, h: 52 }),
  Object.freeze({ id: 'face_blush', cat: 'head', label: '双侧腮红', src: './assets/photo_stickers/face_blush.png', w: 128, h: 42 }),
  Object.freeze({ id: 'face_heart_sketch', cat: 'head', label: '手绘粉心', src: './assets/photo_stickers/face_heart_sketch.png', w: 48, h: 46 }),
  Object.freeze({ id: 'face_sparkle_sketch', cat: 'head', label: '手绘双星', src: './assets/photo_stickers/face_sparkle_sketch.png', w: 47, h: 47 }),
  Object.freeze({ id: 'head_heart_crown', cat: 'head', label: '手绘爱心花环', src: './assets/photo_stickers/head_heart_crown.png', w: 144, h: 72 }),
  Object.freeze({ id: 'head_angel_devil', cat: 'head', label: '天使光环恶魔角', src: './assets/photo_stickers/head_angel_devil.png', w: 128, h: 91 }),
  Object.freeze({ id: 'face_bandaid', cat: 'head', label: '爱心创可贴', src: './assets/photo_stickers/face_bandaid.png', w: 108, h: 74 }),
  // 爱心 / 花环 (14)
  Object.freeze({ id: 'heart_sparkle', cat: 'heart', label: '闪光桃心', src: './assets/photo_stickers/heart_sparkle.png', w: 77, h: 73 }),
  Object.freeze({ id: 'heart_layered', cat: 'heart', label: '层叠粉心', src: './assets/photo_stickers/heart_layered.png', w: 76, h: 73 }),
  Object.freeze({ id: 'heart_purple', cat: 'heart', label: '紫色爱心', src: './assets/photo_stickers/heart_purple.png', w: 75, h: 73 }),
  Object.freeze({ id: 'heart_lavender', cat: 'heart', label: '浅紫爱心', src: './assets/photo_stickers/heart_lavender.png', w: 76, h: 73 }),
  Object.freeze({ id: 'heart_magenta', cat: 'heart', label: '玫红爱心', src: './assets/photo_stickers/heart_magenta.png', w: 75, h: 73 }),
  Object.freeze({ id: 'heart_blue', cat: 'heart', label: '冰蓝爱心', src: './assets/photo_stickers/heart_blue.png', w: 75, h: 73 }),
  Object.freeze({ id: 'heart_yellow', cat: 'heart', label: '嫩黄爱心', src: './assets/photo_stickers/heart_yellow.png', w: 76, h: 73 }),
  Object.freeze({ id: 'heart_red', cat: 'heart', label: '鲜红爱心', src: './assets/photo_stickers/heart_red.png', w: 75, h: 73 }),
  Object.freeze({ id: 'heart_orbit', cat: 'heart', label: '环绕双心', src: './assets/photo_stickers/heart_orbit.png', w: 74, h: 76 }),
  Object.freeze({ id: 'heart_duo_purple', cat: 'heart', label: '紫粉双心', src: './assets/photo_stickers/heart_duo_purple.png', w: 77, h: 76 }),
  Object.freeze({ id: 'heart_shine', cat: 'heart', label: '闪耀粉心', src: './assets/photo_stickers/heart_shine.png', w: 78, h: 76 }),
  Object.freeze({ id: 'deco_gold_stars', cat: 'heart', label: '金色三连星', src: './assets/photo_stickers/deco_gold_stars.png', w: 76, h: 76 }),
  Object.freeze({ id: 'head_heart_arch1', cat: 'heart', label: '粉紫爱心花环', src: './assets/photo_stickers/head_heart_arch1.png', w: 159, h: 74 }),
  Object.freeze({ id: 'head_heart_arch2', cat: 'heart', label: '双层爱心花环', src: './assets/photo_stickers/head_heart_arch2.png', w: 178, h: 74 }),
  // 线稿 / 装饰 (17)
  Object.freeze({ id: 'deco_three_hearts', cat: 'deco', label: '线稿三粉心', src: './assets/photo_stickers/deco_three_hearts.png', w: 86, h: 92 }),
  Object.freeze({ id: 'deco_black_hearts', cat: 'deco', label: '黑线双心', src: './assets/photo_stickers/deco_black_hearts.png', w: 91, h: 86 }),
  Object.freeze({ id: 'deco_cupid', cat: 'deco', label: '丘比特箭心', src: './assets/photo_stickers/deco_cupid.png', w: 93, h: 82 }),
  Object.freeze({ id: 'deco_dashed_heart', cat: 'deco', label: '虚线飞心', src: './assets/photo_stickers/deco_dashed_heart.png', w: 94, h: 66 }),
  Object.freeze({ id: 'deco_sparkle_hearts', cat: 'deco', label: '星芒粉双心', src: './assets/photo_stickers/deco_sparkle_hearts.png', w: 94, h: 84 }),
  Object.freeze({ id: 'deco_pastel_hearts', cat: 'deco', label: '梦幻彩虹三心', src: './assets/photo_stickers/deco_pastel_hearts.png', w: 90, h: 86 }),
  Object.freeze({ id: 'deco_pastel_star', cat: 'deco', label: '梦幻星芒', src: './assets/photo_stickers/deco_pastel_star.png', w: 80, h: 86 }),
  Object.freeze({ id: 'deco_ribbon_pink', cat: 'deco', label: '粉色蝴蝶结', src: './assets/photo_stickers/deco_ribbon_pink.png', w: 69, h: 52 }),
  Object.freeze({ id: 'deco_ribbon_purple', cat: 'deco', label: '紫色蝴蝶结', src: './assets/photo_stickers/deco_ribbon_purple.png', w: 68, h: 52 }),
  Object.freeze({ id: 'deco_twinkle_gold', cat: 'deco', label: '金色双闪', src: './assets/photo_stickers/deco_twinkle_gold.png', w: 56, h: 52 }),
  Object.freeze({ id: 'deco_twinkle_fine', cat: 'deco', label: '精致星闪', src: './assets/photo_stickers/deco_twinkle_fine.png', w: 60, h: 54 }),
  Object.freeze({ id: 'deco_spark_dots', cat: 'deco', label: '星点装饰', src: './assets/photo_stickers/deco_spark_dots.png', w: 85, h: 54 }),
  Object.freeze({ id: 'deco_tears', cat: 'deco', label: '瀑布泪流', src: './assets/photo_stickers/deco_tears.png', w: 68, h: 54 }),
  Object.freeze({ id: 'deco_love_arrow', cat: 'deco', label: 'love箭头', src: './assets/photo_stickers/deco_love_arrow.png', w: 102, h: 54 }),
  Object.freeze({ id: 'deco_love_bubble', cat: 'deco', label: 'love气泡', src: './assets/photo_stickers/deco_love_bubble.png', w: 73, h: 54 }),
  Object.freeze({ id: 'deco_kyun', cat: 'deco', label: 'きゅん♡', src: './assets/photo_stickers/deco_kyun.png', w: 70, h: 54 }),
  Object.freeze({ id: 'deco_bubbles', cat: 'deco', label: '梦幻泡泡链', src: './assets/photo_stickers/deco_bubbles.png', w: 281, h: 46 }),
  // 大头贴手写字 (18)
  Object.freeze({ id: 'txt_cansta', cat: 'text', label: 'キャンスタ♡', src: './assets/photo_stickers/txt_cansta.png', w: 237, h: 74 }),
  Object.freeze({ id: 'txt_okaeri', cat: 'text', label: 'おかえり〜♡', src: './assets/photo_stickers/txt_okaeri.png', w: 213, h: 58 }),
  Object.freeze({ id: 'txt_sjk_last', cat: 'text', label: 'Sjkラスト1日', src: './assets/photo_stickers/txt_sjk_last.png', w: 231, h: 82 }),
  Object.freeze({ id: 'txt_munimuni', cat: 'text', label: 'むにむに〜♡', src: './assets/photo_stickers/txt_munimuni.png', w: 227, h: 60 }),
  Object.freeze({ id: 'txt_suki', cat: 'text', label: 'すき〜！', src: './assets/photo_stickers/txt_suki.png', w: 134, h: 56 }),
  Object.freeze({ id: 'txt_sukipi', cat: 'text', label: 'すきぴ♡', src: './assets/photo_stickers/txt_sukipi.png', w: 136, h: 56 }),
  Object.freeze({ id: 'txt_gekikawa', cat: 'text', label: '激カワ💗💜', src: './assets/photo_stickers/txt_gekikawa.png', w: 181, h: 56 }),
  Object.freeze({ id: 'txt_owaranaide', cat: 'text', label: 'おわらないでーっ！', src: './assets/photo_stickers/txt_owaranaide.png', w: 290, h: 52 }),
  Object.freeze({ id: 'txt_houkago', cat: 'text', label: '放課後', src: './assets/photo_stickers/txt_houkago.png', w: 115, h: 50 }),
  Object.freeze({ id: 'txt_houkago_date', cat: 'text', label: '放課後デート', src: './assets/photo_stickers/txt_houkago_date.png', w: 175, h: 50 }),
  Object.freeze({ id: 'txt_uchira', cat: 'text', label: 'うちら最強♡', src: './assets/photo_stickers/txt_uchira.png', w: 205, h: 54 }),
  Object.freeze({ id: 'txt_moreta', cat: 'text', label: '盛れた！', src: './assets/photo_stickers/txt_moreta.png', w: 134, h: 54 }),
  Object.freeze({ id: 'txt_omoide', cat: 'text', label: '✨思い出✨', src: './assets/photo_stickers/txt_omoide.png', w: 146, h: 54 }),
  Object.freeze({ id: 'txt_majimuri', cat: 'text', label: 'まじむりㅠㅠ', src: './assets/photo_stickers/txt_majimuri.png', w: 168, h: 52 }),
  Object.freeze({ id: 'txt_chu', cat: 'text', label: 'chu♡', src: './assets/photo_stickers/txt_chu.png', w: 102, h: 50 }),
  Object.freeze({ id: 'txt_love', cat: 'text', label: 'love〜', src: './assets/photo_stickers/txt_love.png', w: 125, h: 50 }),
  Object.freeze({ id: 'txt_nakayoshi', cat: 'text', label: 'なかよし', src: './assets/photo_stickers/txt_nakayoshi.png', w: 127, h: 50 }),
  Object.freeze({ id: 'txt_date_stamp', cat: 'text', label: '日期印章', src: './assets/photo_stickers/txt_date_stamp.png', w: 187, h: 46 }),
]);

export const MAX_PHOTO_POSTS = 15;

export function normalizePhotoPosts(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object' && item.id)
    .slice(0, MAX_PHOTO_POSTS)
    .map((item) => ({
      id: String(item.id),
      idolId: String(item.idolId || ''),
      idolName: String(item.idolName || ''),
      locationLabel: String(item.locationLabel || ''),
      timeLabel: String(item.timeLabel || ''),
      day: Math.max(1, Math.round(Number(item.day) || 1)),
      caption: String(item.caption || '').slice(0, 200),
      photoDataUrl: typeof item.photoDataUrl === 'string' && item.photoDataUrl.startsWith('data:image/')
        ? item.photoDataUrl
        : '',
      metaSummary: String(item.metaSummary || '').slice(0, 300),
      idolReaction: String(item.idolReaction || '').slice(0, 300),
      comments: Array.isArray(item.comments)
        ? item.comments
          .filter((c) => c && c.text)
          .slice(0, 6)
          .map((c) => ({
            author: String(c.author || '初星路人').slice(0, 24),
            text: String(c.text || '').slice(0, 180),
          }))
        : [],
      likes: Math.max(0, Math.round(Number(item.likes) || 0)),
      liked: Boolean(item.liked),
    }));
}

/**
 * 将前端拍摄 + 修图元数据组装为结构化纯文本提示词（免图片 Token，精准驱动纯文本 AI）。
 */
export function buildPhotoSnsPrompt({
  idolName = '偶像',
  idolPersonalityHint = '',
  locationLabel = '初星学园',
  timeLabel = '白天',
  costumeLabel = '日常校服',
  poseLabel = '自然站姿',
  faceLabel = '微笑',
  lookLabel = '直视镜头',
  effectLabel = '',
  shotLabel = '半身人像',
  frameLabel = '复古拍立得',
  filterLabel = '原图直出',
  stickerLabels = [],
  doodleTexts = [],
  hasFreehandDoodle = false,
  caption = '',
} = {}) {
  const poseParts = [poseLabel, faceLabel];
  if (lookLabel && lookLabel !== '直视镜头') poseParts.push(lookLabel);
  if (effectLabel) poseParts.push(effectLabel);

  const editParts = [];
  if (frameLabel && frameLabel !== '无相框') editParts.push(`${frameLabel}相框`);
  if (filterLabel && filterLabel !== '原图直出') editParts.push(`${filterLabel}滤镜`);
  if (stickerLabels.length) editParts.push(...stickerLabels);
  for (const t of doodleTexts) {
    const clean = String(t || '').trim();
    if (clean) editParts.push(`手写涂鸦“${clean}”`);
  }
  if (hasFreehandDoodle) editParts.push('玩家手绘涂鸦线条');

  const lines = [
    '[系统：玩家在游戏内SNS「初星圈」发布了偶像的新照片]',
    `- 拍摄对象：${idolName}`,
    idolPersonalityHint ? `- 偶像简介与关系：${idolPersonalityHint}` : '',
    `- 场景与时间：${timeLabel}的${locationLabel}`,
    `- 服装：${costumeLabel || '日常服装'}`,
    `- 动作与表情：${poseParts.filter(Boolean).join(' + ')}`,
    `- 机位构图：${shotLabel}`,
    `- 玩家添加的修图特效：${editParts.length ? editParts.join('、') : '未添加额外修图，自然原图直出'}`,
    `- 玩家配文：${caption ? caption : '（无配文，仅晒图）'}`,
    '',
    '请根据以上照片内容，严格输出一个 JSON 对象（不要输出任何 Markdown 代码块以外的闲话）：',
    '{',
    `  "reaction": "${idolName}看到这张成图与修图特效后的第一人称吐槽或反应（1~2句中文，紧密贴合她的性格，可精准吐槽贴纸、手写涂鸦或构图）",`,
    '  "comments": [',
    '    { "author": "初星圈网友网名1", "text": "评论1（如死忠粉激动夸夸）" },',
    '    { "author": "初星圈网友网名2", "text": "评论2（如细节党注意到贴纸/涂鸦/场景）" },',
    '    { "author": "初星圈网友网名3", "text": "评论3（如路人被颜值或氛围圈粉）" },',
    '    { "author": "初星圈网友网名4", "text": "评论4（如调侃制作人拍照技术或互动氛围）" }',
    '  ]',
    '}',
  ];
  return lines.filter(Boolean).join('\n');
}

/** 容错解析 AI 返回的 JSON（即使外面包了 ```json 或前后有说明也能提取）。 */
export function parsePhotoSnsResponse(rawText, { idolName = '偶像', stickerLabels = [], doodleTexts = [] } = {}) {
  const text = String(rawText || '').trim();
  const tryParse = (str) => {
    try {
      const obj = JSON.parse(str);
      if (obj && typeof obj === 'object') return obj;
    } catch {
      // ignore
    }
    return null;
  };

  let parsed = tryParse(text);
  if (!parsed) {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) parsed = tryParse(fenced[1].trim());
  }
  if (!parsed) {
    const first = text.indexOf('{');
    const last = text.lastIndexOf('}');
    if (first !== -1 && last > first) parsed = tryParse(text.slice(first, last + 1));
  }

  if (parsed && (parsed.reaction || Array.isArray(parsed.comments))) {
    const reaction = String(parsed.reaction || '').trim().slice(0, 260);
    const comments = Array.isArray(parsed.comments)
      ? parsed.comments
        .filter((c) => c && String(c.text || '').trim())
        .slice(0, 4)
        .map((c, idx) => ({
          author: String(c.author || `初星粉丝${idx + 1}`).trim().slice(0, 24),
          text: String(c.text || '').trim().slice(0, 160),
        }))
      : [];
    if (reaction || comments.length) {
      return { ok: true, reaction, comments };
    }
  }

  // Fallback when API unavailable or unparseable
  const decoHint = stickerLabels[0] || (doodleTexts[0] ? `“${doodleTexts[0]}”` : '');
  return {
    ok: false,
    reaction: decoHint
      ? `「诶……制作人，你怎么连${decoHint}都给我加上去了！？不过……拍得还算不错啦。」`
      : `「这张抓拍还挺自然的嘛……制作人拍照技术进步了哦。」`,
    comments: [
      { author: '初星前排打Call团', text: `${idolName}今天也太好看了吧！！已存图当壁纸！` },
      { author: '胶片构图观察员', text: decoHint ? `笑死，制作人偷偷加的${decoHint}也太可爱了吧！` : '这个光线和构图绝了，简直像官方写真！' },
      { author: '路过的学园生', text: '刷到这张直接停下来看了十秒，这是哪位新生代王牌？' },
      { author: '担当P日常围观', text: '能拍出这么放松的表情，看来和制作人关系很好呀～' },
    ],
  };
}
