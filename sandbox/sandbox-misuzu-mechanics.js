/**
 * 秦谷美铃专属角色机制（纯函数模块，不碰 DOM）：
 * 1. 天气系统（晴 / 多云 / 雨）与非雨天翘课打盹机制：
 *    - 雨天乖乖待在室内上课训练（0% 翘课）；
 *    - 晴天 / 多云可能溜去茶室 / 中庭 / 天台打盹，随着「用适可而止当盾牌」课题推进概率递减；
 *    - 找到她后提供二选一互动（陪她小睡片刻再浅努力 vs 守住职业底线带回练习室），绝不白白浪费时段。
 * 2. 高好感闯入制作人公寓机制（trust >= 60）：
 *    - 夜晚回到制作人公寓时，发现“门没锁”，美铃已经在屋里做好热饭、泡好茶、放好洗澡水等制作人回来；
 *    - 首次达到好感 60 的当晚必触发，此后每 2 天最多触发一次。
 */
import { stableHash } from './sandbox-incidents.js?v=20261202-calendar-time-v1';
import { issueStage, normalizeIssues } from './sandbox-issues.js?v=20261202-calendar-time-v1';
import { beatRules } from './sandbox-outing.js?v=20261125-calendar-v1';

export const MISUZU_ID = '秦谷美铃';
export const MISUZU_INTRUSION_TRUST = 60;
export const MISUZU_INTRUSION_COOLDOWN_DAYS = 2;

export function isMisuzu(idolId) {
  return String(idolId || '').trim() === MISUZU_ID;
}

function int(value, fallback = 0) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, int(value, 0)));
}

function escapeBeat(value) {
  return String(value ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
}

// ---------- 天气系统 ----------

export const MISUZU_WEATHERS = Object.freeze({
  sunny: Object.freeze({
    id: 'sunny',
    label: '晴天',
    icon: '☀️',
    skipChanceBase: 0.5,
    hudHint: '晴天 · 容易翘课打盹',
    promptLine: '今天是晴天，午后阳光暖洋洋的，秦谷美铃很容易产生“这么好的天气就该找地方小睡一会儿”的念头。',
  }),
  cloudy: Object.freeze({
    id: 'cloudy',
    label: '多云',
    icon: '⛅',
    skipChanceBase: 0.25,
    hudHint: '多云 · 偶尔会犯懒',
    promptLine: '今天多云微风、气温舒适，秦谷美铃略微有些犯懒，偶尔会想顺路溜去喝杯茶。',
  }),
  rainy: Object.freeze({
    id: 'rainy',
    label: '雨天',
    icon: '🌧️',
    skipChanceBase: 0,
    hudHint: '雨天 · 乖乖在室内练习',
    promptLine: '今天下着雨，不方便出门乱晃，秦谷美铃难得会乖乖待在室内上课和训练，不会翘课。',
  }),
});

/**
 * 10 天育成期内确定性的天气表：4 晴 / 3 多云 / 3 雨，按存档种子确定性分布。
 * Day 1 固定为晴天或阴天（非雨天），便于玩家尽早感受到她看天色行事的性格；
 * Day 2~10 保证包含晴/多云/雨的均衡交替。
 */
const WEATHER_DECK_10 = ['sunny', 'rainy', 'sunny', 'cloudy', 'rainy', 'sunny', 'cloudy', 'rainy', 'sunny', 'cloudy'];

export function misuzuWeatherOnDay(day, seed = '') {
  const d = Math.max(1, int(day, 1));
  const seedKey = String(seed || 'default');
  if (d <= 10) {
    // 用 seed 对 10 天牌组做确定性洗牌，并确保第 1 天不是雨天
    const deck = [...WEATHER_DECK_10];
    for (let i = deck.length - 1; i > 0; i -= 1) {
      const j = stableHash(`msz-weather-deck|${seedKey}|${i}`) % (i + 1);
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    if (deck[0] === 'rainy') {
      const swapIdx = deck.findIndex((item) => item !== 'rainy');
      if (swapIdx > 0) [deck[0], deck[swapIdx]] = [deck[swapIdx], deck[0]];
    }
    return MISUZU_WEATHERS[deck[d - 1]];
  }
  const pool = ['sunny', 'sunny', 'cloudy', 'rainy'];
  const picked = pool[stableHash(`msz-weather|${seedKey}|${d}`) % pool.length];
  return MISUZU_WEATHERS[picked];
}

/** 注入给 AI 的天气上下文（非美铃返回空字符串）。 */
export function misuzuWeatherPromptLine(state) {
  if (!isMisuzu(state?.idolId)) return '';
  const weather = misuzuWeatherOnDay(state?.day, state?.incidents?.seed || '');
  return `【今日天气 · ${weather.label}】${weather.promptLine}`;
}

// ---------- 非雨天翘课打盹机制 ----------

export const MISUZU_SKIP_SPOTS = Object.freeze([
  Object.freeze({
    id: 'school_tearoom',
    label: '学园茶室',
    desc: '午后斜阳洒在榻榻米上，茶香袅袅，她正蜷在靠窗的坐垫上眯着眼小憩',
  }),
  Object.freeze({
    id: 'inner_garden',
    label: '中庭长椅',
    desc: '中庭树荫下的木长椅上，微风吹动发梢，她正抱着外套慢悠悠打盹',
  }),
  Object.freeze({
    id: 'idol_rooftop',
    label: '偶像科天台',
    desc: '天台背风的角落里阳光正好，她靠着护栏闭目养神，看起来完全没打算去练习室',
  }),
]);

export const MISUZU_SKIP_CHOICES = Object.freeze([
  Object.freeze({
    id: 'indulge',
    label: '顺着步调，陪她小睡片刻再浅努力',
    desc: '压力 -6 · 好感 +3 · 本次训练收益 70% · 推进心结',
    stressDelta: -6,
    trustDelta: 3,
    growthScale: 0.7,
  }),
  Object.freeze({
    id: 'drag_back',
    label: '守住底线，提醒不能无故失踪并带回练习室',
    desc: '压力 +4 · 本次训练收益 100% · 推进心结',
    stressDelta: 4,
    trustDelta: 0,
    growthScale: 1.0,
  }),
]);

export function skipChoiceById(choiceId) {
  return MISUZU_SKIP_CHOICES.find((item) => item.id === choiceId) || MISUZU_SKIP_CHOICES[0];
}

/**
 * 判定本次上课/训练美铃是否翘课溜去打盹。
 * - 非美铃：永不触发。
 * - 雨天：0% 触发（乖乖待在室内）。
 * - 晴天基础 50%，多云基础 25%，随「用适可而止当盾牌」(slacking) 课题阶段递减。
 * - 按 (seed, day, slotIndex, kind, attribute) 确定性判定，读档不反复摇号。
 */
export function rollMisuzuSkipClass(state, { kind = 'training', attribute = 'Vo', slotIndex = 0, seed = '' } = {}) {
  const weather = misuzuWeatherOnDay(state?.day, seed || state?.incidents?.seed || '');
  if (!isMisuzu(state?.idolId)) {
    return { skipped: false, weather, chance: 0, reason: 'not_misuzu' };
  }
  if (weather.id === 'rainy') {
    return { skipped: false, weather, chance: 0, reason: 'rainy' };
  }
  const day = Math.max(1, int(state?.day, 1));
  const issues = normalizeIssues(state?.issues, MISUZU_ID);
  const slackingItem = issues.items?.slacking;
  const stage = slackingItem ? issueStage(slackingItem, day) : 'hidden';

  let chance = weather.skipChanceBase;
  if (stage === 'improving') {
    chance *= 0.5;
  } else if (stage === 'resolved' || stage === 'settled') {
    chance = weather.id === 'sunny' ? 0.1 : 0;
  }

  const seedKey = String(seed || state?.incidents?.seed || 'default');
  const rollValue = stableHash(`misuzu-skip|${seedKey}|${day}|${slotIndex}|${kind}|${attribute}`) / 4294967296;
  if (rollValue >= chance) {
    return { skipped: false, weather, chance, reason: 'attended' };
  }

  const spot = MISUZU_SKIP_SPOTS[stableHash(`misuzu-skip-spot|${seedKey}|${day}|${slotIndex}`) % MISUZU_SKIP_SPOTS.length];
  return {
    skipped: true,
    weather,
    chance,
    stage,
    spotId: spot.id,
    spotLabel: spot.label,
    spotDesc: spot.desc,
    kind: kind === 'lesson' ? 'lesson' : 'training',
    attribute,
    slotIndex,
  };
}

/** 抓到美铃翘课打盹的开场提示词。 */
export function buildMisuzuSkipFoundPrompt(state, skipInfo, { background = '', scenes = [], memory = '' } = {}) {
  const kindText = skipInfo?.kind === 'lesson' ? `${skipInfo.attribute} 公开课` : `${skipInfo?.attribute || 'Vo'} 个人训练`;
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒里的秦谷美铃专属突发事件：翘课打盹被制作人抓包。`,
    `【情况】今天是${skipInfo?.weather?.label || '晴天'}，原定要进行「${kindText}」，但到了时间教室/练习室里不见美铃人影。制作人一路找过来，在「${skipInfo?.spotLabel || '学园茶室'}」找到了她（${skipInfo?.spotDesc || ''}）。`,
    `【人设注意】美铃并不是身体虚弱才偷懒，而是觉得好天气就该慢悠悠享受午睡、习惯用“适可而止”当盾牌。被抓包时她不会慌乱道歉，而是睡眼惺忪、笑吟吟地撒娇敷衍，甚至反过来劝制作人一起歇会儿。`,
    memory ? `【近期记忆】${memory}` : '',
    `【在场人物】秦谷美铃（担当）、制作人。`,
    `【这一段】写 3 到 5 个 <beat>：旁白交代在${skipInfo?.spotLabel || '茶室'}找到睡眼惺忪的美铃；美铃慢悠悠睁眼、用温柔又赖皮的语气试图把制作人也拉下水；停在制作人需要做决定的瞬间（顺着她小睡片刻再练，还是守住底线把她带回练习室）。不要输出 <choice> 或数值。`,
    beatRules(background, MISUZU_ID, scenes),
  ].filter(Boolean).join('\n');
}

export function buildMisuzuSkipFoundFallback(state, skipInfo, { background = '' } = {}) {
  const bg = escapeBeat(background);
  const spotLabel = skipInfo?.spotLabel || '学园茶室';
  const kindText = skipInfo?.kind === 'lesson' ? `${skipInfo.attribute} 公开课` : `${skipInfo?.attribute || 'Vo'} 训练`;
  return [
    `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">${escapeBeat(`到了「${kindText}」的时间，练习室里却空无一人。找了一圈后，终于在${spotLabel}发现了晒着太阳打盹的秦谷美铃。`)}</display></beat>`,
    `<beat speaker="${MISUZU_ID}" cue="说话" face="平静" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">唔……哎呀，被制作人找到了呢。今天天气这么好，稍微小睡一会儿也没关系的吧？</display><tts lang="ja">ん……あら、プロデューサーに見つかってしまいましたね。こんなにいいお天気なんですから、少しだけお昼寝してもいいですよね？</tts></beat>`,
    `<beat speaker="${MISUZU_ID}" cue="说话" face="高兴" look="camera" position="center" background="${bg}" shot="close"><display lang="zh">制作人看起来也累了呢……要不要也坐下来，陪我歇十分钟再说？</display><tts lang="ja">プロデューサーもお疲れみたいですし……隣に座って、十分だけ一緒に休みませんか？</tts></beat>`,
  ].join('\n');
}

/** 玩家二选一后的收尾提示词。 */
export function buildMisuzuSkipChoicePrompt(state, skipInfo, choiceId, { background = '', scenes = [], memory = '', gainsText = '' } = {}) {
  const kindText = skipInfo?.kind === 'lesson' ? `${skipInfo.attribute} 公开课` : `${skipInfo?.attribute || 'Vo'} 个人训练`;
  const indulge = choiceId === 'indulge';
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写秦谷美铃翘课打盹被抓包后的后续发展。`,
    `【地点】${skipInfo?.spotLabel || '学园茶室'} → 回到练习节奏。`,
    indulge
      ? `【制作人的选择】制作人没有硬拉她走，而是顺着她的步调陪她小憩了片刻，再温柔地约定“只稍微练一会儿就结束”。美铃因为被理解而心情变好，反而比平时更主动地完成了「${kindText}」的核心要点（浅努力也有不错收获）。`
      : `【制作人的选择】制作人温柔但坚定地守住职业底线，提醒她作为偶像不能无故失踪、放老师和制作人鸽子，把她带回练习室完成了「${kindText}」。美铃嘴上撒娇抱怨“制作人真严格呢”，但眼神里隐约认可了制作人的认真，练完后还露出一丝藏不住的在意。`,
    gainsText ? `【本次成长】${gainsText}（不用念出具体数字，只需体现练出了成果）。` : '',
    memory ? `【近期记忆】${memory}` : '',
    `【这一段】写 3 到 5 个 <beat> 收尾，体现美铃柔软又带点小心思的性格变化。不要输出 <choice> 或数值。`,
    beatRules(background, MISUZU_ID, scenes),
  ].filter(Boolean).join('\n');
}

export function buildMisuzuSkipChoiceFallback(state, skipInfo, choiceId, { background = '' } = {}) {
  const bg = escapeBeat(background);
  if (choiceId === 'indulge') {
    return [
      `<beat speaker="${MISUZU_ID}" cue="说话" face="高兴" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">呵呵……我就知道制作人最懂分寸了。那说好了哦，只再眯五分钟，之后我乖乖去练一会儿。</display><tts lang="ja">ふふ……プロデューサーはわかってくれると思っていました。約束ですよ、あと五分だけ休んだら、ちゃんと少し練習しますから。</tts></beat>`,
      `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">短暂停歇后，她果然没有食言，按着自己的步调把今天的要点稳稳过了一遍。</display></beat>`,
    ].join('\n');
  }
  return [
    `<beat speaker="${MISUZU_ID}" cue="说话" face="惊讶" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">哎呀……被制作人用这么认真的眼神盯着，好像确实没办法继续赖着了呢。</display><tts lang="ja">あら……プロデューサーにそんな真剣な目で見られたら、さすがに逃げられませんね。</tts></beat>`,
    `<beat speaker="${MISUZU_ID}" cue="说话" face="平静" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">好吧好吧，我跟你回去就是了。不过作为补偿，练完之后要好好夸夸我“很努力”哦？</display><tts lang="ja">わかりました、戻りますよ。その代わり、終わったらちゃんと「よく頑張ったね」って褒めてくださいね？</tts></beat>`,
    `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">虽然嘴上抱怨着麻烦，回到练习室后她还是认真完成了今天的全部训练。</display></beat>`,
  ].join('\n');
}

// ---------- 高好感闯入制作人公寓机制 ----------

/**
 * 判定今晚回到制作人公寓时是否触发「美铃已经在家等你」事件。
 * - 仅限秦谷美铃且 trust >= 60。
 * - 当天未触发过。
 * - 首次达标当晚必触发；之后至少间隔 2 天冷却。
 */
export function shouldTriggerMisuzuIntrusion(state) {
  if (!isMisuzu(state?.idolId)) return false;
  const trust = Number(state?.stats?.trust) || 0;
  if (trust < MISUZU_INTRUSION_TRUST) return false;
  const day = Math.max(1, int(state?.day, 1));
  const days = Array.isArray(state?.flags?.misuzuIntrusionDays)
    ? state.flags.misuzuIntrusionDays.map((d) => int(d, 0)).filter((d) => d > 0)
    : [];
  if (days.includes(day)) return false;
  if (!days.length) return true;
  const lastDay = Math.max(...days);
  return day - lastDay >= MISUZU_INTRUSION_COOLDOWN_DAYS;
}

/** 闯入制作人公寓的 AI 提示词。 */
export function buildMisuzuIntrusionPrompt(state, { background = '', scenes = [], memory = '' } = {}) {
  const days = Array.isArray(state?.flags?.misuzuIntrusionDays) ? state.flags.misuzuIntrusionDays : [];
  const firstTime = days.length === 0;
  const trust = clamp(state?.stats?.trust, 0, 100);
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒里的秦谷美铃高好感专属夜间事件：制作人晚上推开自己公寓门，发现美铃已经在屋里等着了。`,
    `【核心情境】地点是制作人公寓（夜晚）。屋里亮着暖黄色的灯，空气里飘着热汤和红茶的香气。`,
    firstTime
      ? `【首次触发】制作人惊讶地问她怎么进来的，美铃歪着头、带着理所当然的温柔笑意回答“门……没锁哦？”（其实是她细心记下了制作人的作息，趁制作人疏忽或提前来等）。她已经顺手热好了晚饭、泡好安神茶、甚至放好了洗澡水，像照顾重要的人一样自然地迎接制作人回家。`
      : `【再次触发（当前好感 ${trust}）】美铃已经像回自己家一样熟门熟路地在公寓里等制作人，端出刚温好的宵夜和热茶，语气里带着温柔又不容拒绝的独占欲——“制作人最近太拼了，不亲自看着你吃饭休息，我可不放心呢”。`,
    `【基调】温暖、亲昵、带着美铃特有的“用无微不至的照顾把制作人留在身边”的柔和占有欲与试探，自然收束在制作人被安顿好、准备休息的夜晚氛围里。不要写越界露骨内容，不要输出 <choice> 或数值。`,
    memory ? `【近期记忆】${memory}` : '',
    `【这一段】写 4 到 6 个 <beat>，完整呈现开门发现她在、对话互动、以及她微笑着道晚安离开/安顿好制作人的过程。`,
    beatRules(background, MISUZU_ID, scenes),
  ].filter(Boolean).join('\n');
}

export function buildMisuzuIntrusionFallback(state, { background = '' } = {}) {
  const bg = escapeBeat(background);
  const days = Array.isArray(state?.flags?.misuzuIntrusionDays) ? state.flags.misuzuIntrusionDays : [];
  const firstTime = days.length === 0;
  if (firstTime) {
    return [
      `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">夜深了，推开公寓房门时，屋里却亮着温暖的灯光，空气里飘着淡淡的红茶与热汤香气。</display></beat>`,
      `<beat speaker="${MISUZU_ID}" cue="说话" face="高兴" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">欢迎回来，制作人。……哎呀，别露出这么惊讶的表情嘛，只是“门正好没锁”而已哦。</display><tts lang="ja">おかえりなさい、プロデューサー。……あら、そんなに驚かないでください。鍵が開いていただけですよ？</tts></beat>`,
      `<beat speaker="${MISUZU_ID}" cue="说话" face="平静" look="camera" position="center" background="${bg}" shot="close"><display lang="zh">晚饭已经温好了，洗澡水也刚放好。制作人总是不好好照顾自己……今天就乖乖交给我吧？</display><tts lang="ja">夕飯は温めてありますし、お風呂も沸いています。ご自分のことは後回しにしがちですから……今夜は素直に任せてくださいね？</tts></beat>`,
      `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">在她的温柔注视下吃完热腾腾的夜宵，一整天的疲惫悄然散去。</display></beat>`,
    ].join('\n');
  }
  return [
    `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">回到公寓推开门，熟悉的茶香再次迎面而来——秦谷美铃正坐在桌边，笑吟吟地看着门口。</display></beat>`,
    `<beat speaker="${MISUZU_ID}" cue="说话" face="高兴" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">欢迎回来，制作人。猜到你今晚又会忙到这么晚，我就顺路过来等你了。先喝口热茶吧？</display><tts lang="ja">おかえりなさい、プロデューサー。今夜も遅くなると思って、待っていましたよ。まずは温かいお茶をどうぞ。</tts></beat>`,
    `<beat speaker="${MISUZU_ID}" cue="说话" face="高兴" look="camera" position="center" background="${bg}" shot="close"><display lang="zh">如果制作人总是这么让人操心……下次我就真的要光明正大讨一把备用钥匙了哦。晚安。</display><tts lang="ja">そんなに心配をかけてばかりいると……次は本当に合鍵をいただいてしまいますよ？ おやすみなさい。</tts></beat>`,
  ].join('\n');
}

/** 应用闯入公寓的夜间恢复奖励并记录触发日。 */
export function applyMisuzuIntrusionRewards(state) {
  const day = Math.max(1, int(state?.day, 1));
  const prevDays = Array.isArray(state?.flags?.misuzuIntrusionDays)
    ? state.flags.misuzuIntrusionDays.map((d) => int(d, 0)).filter((d) => d > 0)
    : [];
  const firstTime = prevDays.length === 0;
  const nextDays = prevDays.includes(day) ? prevDays : [...prevDays, day];

  const stats = state?.stats || {};
  const prevStamina = clamp(stats.stamina, 0, 100);
  const prevStress = clamp(stats.stress, 0, 100);
  const prevTrust = clamp(stats.trust, 0, 100);

  const nextStamina = clamp(prevStamina + 12, 0, 100);
  const nextStress = clamp(prevStress - 10, 0, 100);
  const nextTrust = clamp(prevTrust + 3, 0, 100);

  const nextState = {
    ...state,
    stats: {
      ...stats,
      stamina: nextStamina,
      stress: nextStress,
      trust: nextTrust,
    },
    flags: {
      ...(state?.flags || {}),
      misuzuIntrusionDays: nextDays,
    },
  };
  return {
    state: nextState,
    firstTime,
    staminaDelta: nextStamina - prevStamina,
    stressDelta: nextStress - prevStress,
    trustDelta: nextTrust - prevTrust,
  };
}
