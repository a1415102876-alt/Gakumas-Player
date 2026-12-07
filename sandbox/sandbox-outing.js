/**
 * 外出事件：自由探索去一个地方 = 一个小事件。
 *
 * 开头 → 第一次选择 → 发展 → 第二次选择 → 结局。三段剧情由 AI 写，选项也由 AI 写，
 * 但每组选项固定是三种做法：体贴、认真、随性。结果和奖励由前端按这两次做法结算，
 * AI 只负责把结局演出来。没有 API 时用模板剧情，也能完整走完。
 *
 * 普通外出写平淡的日常；碰上支线时写成有冲突、有回扣的小故事。
 * 本模块只放纯函数，不碰 DOM。
 */

export const OUTING_TONES = Object.freeze([
  Object.freeze({ id: 'care', label: '体贴', hint: '顾及对方的心情' }),
  Object.freeze({ id: 'focus', label: '认真', hint: '把眼前的事做好' }),
  Object.freeze({ id: 'play', label: '随性', hint: '换个轻松的做法' }),
]);

/** opening：等开头；choice1/choice2：等玩家选；turn：等发展；ending：奖励已结算、等结局；done：结束。 */
export const OUTING_STAGES = Object.freeze(['opening', 'choice1', 'turn', 'choice2', 'ending', 'done']);

const MODES = new Set(['daily', 'side']);
const LOCATION_STAT = Object.freeze({
  dance_room: 'Da', gymnasium: 'Da', school_ground: 'Da', outing_sports: 'Da',
  vocal_room: 'Vo', broadcast_room: 'Vo', outing_karaoke: 'Vo', outing_radio: 'Vo', outing_festival: 'Vo',
  training_room: 'Da', school_pool: 'Da', visual_room: 'Vi',
});

/** 每次选择的奖励。支线翻倍。 */
const TONE_REWARD = Object.freeze({
  care: Object.freeze({ bond: 2, stress: -2 }),
  focus: Object.freeze({ stat: 4, fame: 1 }),
  play: Object.freeze({ coins: 40, stress: -1 }),
});

/**
 * 叙事指导。沿用之前每日主线事件的写法：人物性格是起因、机制只选一两个、
 * 不复述原作，另外写清楚什么是好的剧情、什么是不好的剧情。
 */
export const OUTING_MECHANISMS = Object.freeze(['性格碰撞', '多层反差', '性格共振', '关系互补', '认知错位', '关系留白', '铺垫回扣', '生活式展示']);

export const OUTING_GUIDE = Object.freeze([
  '【怎么写】',
  '- 人物性格是起因。先想清楚在场每个人此刻想要什么、在意什么、怕什么，让她们的话和动作从性格里长出来。',
  '- 写眼前的动作、对话和小细节，不总结主题，不讲道理。',
  '- 只让名单里的人开口。制作人的做法由玩家选，不要替制作人做决定或说出关键的话。',
  '- 写成新的校园日常，不复述原作活动或支援卡的情节与原句。',
  '【好的剧情】',
  '- 一个具体的小目标，被一个具体的小阻碍挡住。',
  '- 人物用符合自己性格的方式应对；制作人的选择真的改变了某人的做法或心情。',
  '- 结尾落在一个能被记住的细节上，比如一句话、一个动作、一样东西。',
  '【不好的剧情】',
  '- 一上来就讲道理，或者人物直接说出自己的性格标签（"我就是这么好胜"）。',
  '- 所有人都很配合，没有任何阻力；或者全靠巧合、突发事故推进。',
  '- 结尾大团圆、互相道谢、总结成长，或者把结局写成说教。',
  '- 为了热闹把不在场的人写进来。',
].join('\n'));

const DAILY_TONE = [
  '【这次是普通外出】聚焦平淡的日常：一件小事、一个小发现、一点小别扭就够了。',
  '不要制造危机、误会大戏、受伤、告白或者重大决定。节奏轻，可以留白。',
  '可用机制：生活式展示、性格共振、关系留白、认知错位，选一个就好。',
].join('\n');

const SIDE_TONE = [
  '【这次是支线】写得精彩一点：开头抛出一个清楚的小冲突或悬念，两次选择推动它，结尾落地并回扣开头的某个细节。',
  `可用机制：${OUTING_MECHANISMS.join('、')}，选 1 到 2 个。高潮要落在人物的选择上，而不是巧合。`,
  '仍然是校园日常的尺度，不要写成生死攸关。',
].join('\n');

function text(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function int(value, fallback, min, max) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

function escapeBeat(value) {
  return String(value ?? '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
}

export function outingStatForLocation(locationId) {
  return LOCATION_STAT[String(locationId || '')] || 'Vi';
}

export function createOuting({
  day = 1, slotIndex = 0, locationId = '', placeLabel = '', mode = 'daily', sideStoryId = '', title = '', premise = '',
  people = [], producedIdolId = '', producedPresent = false,
} = {}) {
  return normalizeOuting({
    day, slotIndex, locationId, placeLabel, mode, sideStoryId, title, premise, people, producedIdolId, producedPresent,
    stage: 'opening', options: [], picks: [], scenes: [], summary: '', rewards: null,
  }, day);
}

export function normalizeOuting(raw, day = 1) {
  if (!raw || typeof raw !== 'object') return null;
  const currentDay = Math.max(1, Math.round(Number(day) || 1));
  if (Math.round(Number(raw.day)) !== currentDay) return null;
  const locationId = text(raw.locationId, 60);
  if (!locationId) return null;
  const stage = OUTING_STAGES.includes(raw.stage) ? raw.stage : 'opening';
  const options = Array.isArray(raw.options) ? raw.options.map((item) => text(item, 60)).filter(Boolean).slice(0, 3) : [];
  return {
    day: currentDay,
    slotIndex: int(raw.slotIndex, 0, 0, 4),
    locationId,
    placeLabel: text(raw.placeLabel, 24),
    mode: MODES.has(raw.mode) ? raw.mode : 'daily',
    sideStoryId: text(raw.sideStoryId, 40),
    title: text(raw.title, 24),
    premise: text(raw.premise, 160),
    people: Array.isArray(raw.people) ? raw.people.map((name) => text(name, 16)).filter(Boolean).slice(0, 4) : [],
    producedIdolId: text(raw.producedIdolId, 16),
    producedPresent: Boolean(raw.producedPresent),
    stage: (stage === 'choice1' || stage === 'choice2') && options.length !== 3 ? 'opening' : stage,
    options: options.length === 3 ? options : [],
    picks: Array.isArray(raw.picks) ? raw.picks
      .filter((pick) => pick && OUTING_TONES.some((tone) => tone.id === pick.tone))
      .map((pick) => ({ tone: pick.tone, text: text(pick.text, 60) }))
      .slice(0, 2) : [],
    scenes: Array.isArray(raw.scenes) ? raw.scenes.map((scene) => text(scene, 700)).filter(Boolean).slice(0, 3) : [],
    summary: text(raw.summary, 80),
    rewards: raw.rewards && typeof raw.rewards === 'object' ? raw.rewards : null,
  };
}

/** AI 回复里的 <choice>：正好三个 <option>，按体贴、认真、随性的顺序。 */
export function parseOutingChoices(raw) {
  const match = String(raw || '').match(/<choice\b[^>]*>([\s\S]*?)<\/choice>/i);
  if (!match) return [];
  const options = [...match[1].matchAll(/<option\b[^>]*>([\s\S]*?)<\/option>/gi)]
    .map((item) => item[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 60))
    .filter(Boolean);
  return options.length >= 3 ? options.slice(0, 3) : [];
}

export function parseOutingSummary(raw) {
  const match = String(raw || '').match(/<outing_summary>([\s\S]*?)<\/outing_summary>/i);
  return match ? text(match[1].replace(/<[^>]+>/g, ''), 80) : '';
}

/** 把一段演出压成几行"谁：说了什么"，给下一段当前情提要。 */
export function summarizeBeats(beats = []) {
  return beats
    .map((beat) => `${text(beat.speaker, 16) || '旁白'}：${text(beat.text, 80)}`)
    .filter((line) => !line.endsWith('：'))
    .join('\n')
    .slice(0, 700);
}

export const OUTING_FALLBACK_OPTIONS = Object.freeze([
  Object.freeze(['先问问她现在是什么心情。', '把眼前这件事认真做完。', '换个轻松点的做法试试。']),
  Object.freeze(['陪她把话说完再走。', '帮她把剩下的部分理清楚。', '提议先去附近转一圈。']),
]);

/** 记下这一段演出和新的选项，进入下一阶段。 */
export function recordOutingScene(outing, { summary = '', options = [] } = {}) {
  if (!outing) return outing;
  const scenes = [...outing.scenes, text(summary, 700)].filter(Boolean).slice(0, 3);
  if (outing.stage === 'opening' || outing.stage === 'turn') {
    const fallback = OUTING_FALLBACK_OPTIONS[outing.stage === 'opening' ? 0 : 1];
    const nextOptions = options.length === 3 ? options.map((item) => text(item, 60)) : [...fallback];
    return { ...outing, scenes, options: nextOptions, stage: outing.stage === 'opening' ? 'choice1' : 'choice2' };
  }
  return { ...outing, scenes };
}

/** 玩家在 choice1 / choice2 选了第几个。返回新的 outing，以及接下来要写哪一段。 */
export function pickOutingChoice(outing, index) {
  if (!outing || (outing.stage !== 'choice1' && outing.stage !== 'choice2')) return { ok: false, outing };
  const position = int(index, -1, -1, 2);
  if (position < 0 || !outing.options[position]) return { ok: false, outing };
  const picks = [...outing.picks, { tone: OUTING_TONES[position].id, text: outing.options[position] }].slice(0, 2);
  const next = outing.stage === 'choice1' ? 'turn' : 'ending';
  return {
    ok: true,
    next,
    outing: { ...outing, picks, options: [], stage: next },
  };
}

/** 玩家在三选一剧情时通过下方输入框自定义行动，按体贴/均衡档结算奖励并继续推进剧情。 */
export function pickOutingCustomChoice(outing, customText) {
  if (!outing || (outing.stage !== 'choice1' && outing.stage !== 'choice2')) return { ok: false, outing };
  const text = String(customText || '').trim().slice(0, 160);
  if (!text) return { ok: false, outing };
  const picks = [...outing.picks, { tone: OUTING_TONES[0].id, text }].slice(0, 2);
  const next = outing.stage === 'choice1' ? 'turn' : 'ending';
  return {
    ok: true,
    next,
    outing: { ...outing, picks, options: [], stage: next },
  };
}

/**
 * 按两次做法结算。格式和支线奖励一样（produced/bond/coins/fame），另带 stress。
 * 担当不在场时，"认真"换成知名度；没人在场时，"体贴"只减压力。
 */
export function computeOutingRewards(outing) {
  const scale = outing?.mode === 'side' ? 2 : 1;
  const stat = outingStatForLocation(outing?.locationId);
  const others = (outing?.people || []).filter((name) => name !== outing?.producedIdolId);
  const reward = { produced: {}, bond: {}, coins: 0, fame: 0, stress: 0 };
  for (const pick of outing?.picks || []) {
    const base = TONE_REWARD[pick.tone];
    if (!base) continue;
    if (base.bond) {
      const targets = [...others, ...(outing.producedPresent && outing.producedIdolId ? [outing.producedIdolId] : [])];
      for (const name of targets) reward.bond[name] = (reward.bond[name] || 0) + base.bond * scale;
    }
    if (base.stat) {
      if (outing.producedPresent) reward.produced[stat] = (reward.produced[stat] || 0) + base.stat * scale;
      else reward.fame += base.fame * scale;
    }
    reward.coins += (base.coins || 0) * scale;
    reward.stress += base.stress || 0;
  }
  return reward;
}

/** 普通外出直接把奖励加进存档。支线走 settleSideStory，只有 stress 在这里加。 */
export function applyOutingRewards(state, reward, { includeSideParts = true } = {}) {
  const next = JSON.parse(JSON.stringify(state || {}));
  next.stats = next.stats || {};
  next.wallet = next.wallet || { coins: 0, fame: 0 };
  next.idolAffinity = next.idolAffinity && typeof next.idolAffinity === 'object' ? next.idolAffinity : {};
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  next.stats.stress = clamp((Number(next.stats.stress) || 0) + (Number(reward?.stress) || 0), 0, 100);
  if (!includeSideParts) return next;
  for (const [key, value] of Object.entries(reward?.produced || {})) {
    next.stats[key] = Math.max(0, (Number(next.stats[key]) || 0) + Number(value || 0));
  }
  for (const [name, value] of Object.entries(reward?.bond || {})) {
    if (name === next.idolId) next.stats.trust = clamp((Number(next.stats.trust) || 0) + Number(value || 0), 0, 100);
    else next.idolAffinity[name] = clamp((Number(next.idolAffinity[name]) || 0) + Number(value || 0), -100, 100);
  }
  next.wallet.coins = Math.max(0, (Number(next.wallet.coins) || 0) + (Number(reward?.coins) || 0));
  next.wallet.fame = Math.max(0, (Number(next.wallet.fame) || 0) + (Number(reward?.fame) || 0));
  return next;
}

export function formatOutingReward(reward, producedIdolId = '') {
  const parts = [];
  for (const [key, value] of Object.entries(reward?.produced || {})) if (value) parts.push(`${key} +${value}`);
  for (const [name, value] of Object.entries(reward?.bond || {})) {
    if (value) parts.push(`${name === producedIdolId ? '担当' : name}好感 +${value}`);
  }
  if (reward?.coins) parts.push(`初星币 +${reward.coins}`);
  if (reward?.fame) parts.push(`知名度 +${reward.fame}`);
  if (reward?.stress) parts.push(`压力 ${reward.stress > 0 ? '+' : ''}${reward.stress}`);
  return parts.join(' · ');
}

// ---------- 提示词 ----------

function castLines(outing, whereabouts = '') {
  const produced = outing.producedIdolId;
  const lines = outing.people.map((name) => `- ${name}${name === produced ? '（担当，和制作人一起来的）' : ''}`);
  if (!lines.length) return '这里现在没有偶像，只有制作人和路人。不要让任何偶像出场或开口，写制作人在这个地方的见闻。';
  return [
    `在场的偶像（只有这些人能开口）：\n${lines.join('\n')}\n制作人也在场。`,
    whereabouts ? `她们现在各自在哪：${whereabouts}。剧情可以从其中一处开始，也可以让人走到别的场景去。` : '',
  ].filter(Boolean).join('\n');
}

/**
 * scenes：这次可用的场景（sceneChoices 的结果）。只有一个场景时 background 固定；
 * 有几个时让 AI 挑开场的场景，需要时可以换一次。
 */
export function beatRules(background, speaker, scenes = []) {
  const list = scenes.filter((scene) => scene?.value);
  const current = list.find((scene) => scene.current)?.value || background;
  const sceneRule = list.length > 1
    ? [
      '【场景】这次可以在下面几个场景里安排剧情。background 只能写其中一个值（冒号后面那串）：',
      ...list.map((scene) => `- ${scene.label}：${scene.value}${scene.description ? `（${scene.description}）` : ''}${scene.current ? ' ← 制作人现在在这里' : ''}`),
      '挑最适合这段剧情的场景；剧情需要时可以换到另一个场景（比如一起走去隔壁练习室），换之前用一句台词或旁白交代移动。一段里最多换一次，不要来回跳。同一个场景的 beat 写同一个 background。',
    ].join('\n')
    : `background 固定为 ${current}。`;
  return [
    sceneRule,
    '每个 <beat> 都有 speaker、display；偶像的 beat 再写日语 tts。制作人的 beat 不写 tts。<tts lang="ja"> 里只写角色真正开口说出的口语台词，不要把括号内的动作、神态、心理或旁白描写写进 tts。',
    `样例：<beat speaker="${speaker}" cue="说话" face="高兴" look="camera" position="center" background="${current}" shot="medium"><display lang="zh">中文台词</display><tts lang="ja">日本語の台詞</tts></beat>`,
  ].join('\n');
}

function choiceRule() {
  return [
    '在全部 beat 之后另起一行写一个 <choice>，正好 3 个 <option>，都是制作人接下来的做法，第一人称短句，贴合眼前的情况。',
    '顺序固定：第一个体贴（顾及对方的心情），第二个认真（把眼前的事做好），第三个随性（换个轻松或出人意料的做法）。不要在选项里写"体贴/认真/随性"这些字。',
    '<choice><option>……</option><option>……</option><option>……</option></choice>',
  ].join('\n');
}

function header(outing, { slotLabel = '', memory = '', whereabouts = '', goal = '' } = {}) {
  const place = outing.placeLabel || '这里';
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒里的一次外出事件。时间：${slotLabel || '今天'}。地点：${place}。`,
    outing.mode === 'side' ? SIDE_TONE : DAILY_TONE,
    OUTING_GUIDE,
    castLines(outing, whereabouts),
    outing.mode === 'side' && outing.premise ? `支线起因（前端已定，照这个展开）：${outing.premise}` : '',
    memory ? `之前的日子留下的记忆，别和它矛盾：${text(memory, 300)}` : '',
    goal,
  ].filter(Boolean).join('\n');
}

function storySoFar(outing) {
  const parts = outing.scenes.map((scene, index) => `第 ${index + 1} 段：\n${scene}`);
  outing.picks.forEach((pick, index) => parts.splice(index * 2 + 1, 0, `制作人选择：${pick.text}`));
  return parts.length ? `【前情】\n${parts.join('\n')}` : '';
}

function referenceBlock(references = []) {
  if (!references.length) return '';
  return `【参考剧本】下面只用来学这些人怎么说话、怎么相处，不要复述情节：\n${references.map((item) => item.text).join('\n\n')}`;
}

function mainSpeaker(outing) {
  return outing.people[0] || '制作人';
}

export function buildOutingOpeningPrompt(outing, { background = '', slotLabel = '', memory = '', references = [], scenes = [], whereabouts = '', goal = '' } = {}) {
  return [
    header(outing, { slotLabel, memory, whereabouts, goal }),
    referenceBlock(references),
    '【这一段】写开头：4 到 6 个 <beat>。制作人刚到这里，看见了什么、谁在做什么、遇到了什么小事。停在一个需要制作人做决定的地方，不要写出结果。',
    beatRules(background, mainSpeaker(outing), scenes),
    choiceRule(),
  ].filter(Boolean).join('\n');
}

export function buildOutingTurnPrompt(outing, { background = '', slotLabel = '', memory = '', scenes = [], whereabouts = '', goal = '' } = {}) {
  const pick = outing.picks[outing.picks.length - 1];
  return [
    header(outing, { slotLabel, memory, whereabouts, goal }),
    storySoFar(outing),
    `【这一段】制作人刚才选择：${pick?.text || '继续看下去'}。写发展：3 到 5 个 <beat>。先让在场的人对这个做法作出符合性格的反应，然后事情往前走一步，${outing.mode === 'side' ? '冲突或悬念变得更具体' : '出现一个新的小细节'}，再停在第二个需要制作人决定的地方。`,
    beatRules(background, mainSpeaker(outing), scenes),
    choiceRule(),
  ].filter(Boolean).join('\n');
}

export function buildOutingEndingPrompt(outing, { background = '', slotLabel = '', memory = '', resultText = '', scenes = [], whereabouts = '', goal = '' } = {}) {
  const pick = outing.picks[outing.picks.length - 1];
  return [
    header(outing, { slotLabel, memory, whereabouts, goal }),
    storySoFar(outing),
    `【这一段】制作人最后选择：${pick?.text || '顺其自然'}。写结局：3 到 5 个 <beat>。让这个选择带来结果，${outing.mode === 'side' ? '解开开头的冲突或悬念，并回扣前面出现过的一个细节' : '平平淡淡地收尾'}，结尾停在一个能被记住的细节上。`,
    resultText ? `前端已经结算的结果（不要写数值，只用剧情表现）：${resultText}` : '',
    '不要再输出 <choice>。在全部 beat 之后另起一行写 <outing_summary>一句话，30 字以内，写这次外出发生了什么，给日志用</outing_summary>。',
    beatRules(background, mainSpeaker(outing), scenes),
  ].filter(Boolean).join('\n');
}

/** 没有 API 或回复没法用时的模板演出。 */
export function buildOutingFallbackScene(outing, { background = '', stage = 'opening' } = {}) {
  const scene = escapeBeat(background);
  const place = escapeBeat(outing?.placeLabel || '这里');
  const speaker = outing?.people?.[0] || '';
  const narrator = (line) => `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line)}</display></beat>`;
  const idol = (line, tts) => (speaker
    ? `<beat speaker="${escapeBeat(speaker)}" cue="说话" face="高兴" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">${escapeBeat(line)}</display><tts lang="ja">${escapeBeat(tts)}</tts></beat>`
    : narrator(line));
  if (stage === 'opening') {
    return [
      narrator(`制作人来到${outing?.placeLabel || '这里'}。${outing?.mode === 'side' && outing?.premise ? outing.premise : '四周比想象中安静。'}`),
      idol(speaker ? '啊，制作人。你来得正好。' : '没有人注意到制作人，空气里有一点点甜甜的味道。', 'あ、プロデューサー。ちょうどよかった。'),
    ].join('\n');
  }
  if (stage === 'turn') {
    return [
      idol(speaker ? '……嗯，那就这样试试看吧。' : '事情往意料之外的方向走了一点。', 'じゃあ、そうしてみよっか。'),
      narrator(`${place}里的气氛慢慢变了。`),
    ].join('\n');
  }
  return [
    idol(speaker ? '今天能遇到你，真好。' : '回去的路上，制作人还记得刚才那一幕。', '今日会えてよかった。'),
    narrator('这段时间就这样过去了。'),
  ].join('\n');
}
