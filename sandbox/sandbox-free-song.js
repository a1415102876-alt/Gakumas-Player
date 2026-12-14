/**
 * 自由沙盒：担当的主打歌（Solo 1）。
 *
 * 一首歌走四步，每步都是一段 AI 写的剧情，而且都围绕歌词展开：
 *   1. 交歌词：制作人把歌词交给她，她第一次读，说出自己对其中几句的感受。
 *   2. Demo：制作人选编曲方向、速度、情绪重点做一版 Demo，两人一起试听。
 *   3. 练习：在课程教室和她一起练。进度到 34 / 67 / 100% 各有一段练习剧情，
 *      分别落在主歌、副歌、Bridge（或最后一段副歌）上，她对歌词的理解一步步变深；
 *      没看完那一段剧情，进度就停在那里。
 *   4. 初次公演：练到完美（看完 100% 的剧情）之后筹备公演（申请、订档期、彩排，见 sandbox-free-debut.js），
 *      当天先演登台前剧情，再播 3D Live。
 *
 * 每段剧情结尾 AI 写一句 <song_note>（她对这首歌的理解），记在存档里，
 * 之后的剧情和日常对话都会带上最近的理解。
 *
 * 歌词在本机的 lyrics/<偶像代号>.txt（不提交），格式见 parseLyrics。没有歌词文件时照样能玩，
 * 只是 AI 不会引用具体歌词。
 *
 * 存档里每位担当的 song 字段：{ stage, demo, mastery, milestonesSeen, notes }。
 * 本模块只放纯函数，不碰 DOM，也不引用 sandbox-free-core.js。
 */
import { DEBUT_LIVE_SONGS } from './sandbox-calendar.js?v=20261202-calendar-time-v1';

const text = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (value, fallback = 0) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
};

/** 练习剧情的节点：进度到这里先停住，看完这一段才能继续练。 */
export const SONG_MILESTONES = Object.freeze([34, 67, 100]);
export const SONG_DEMO_COST = Object.freeze({ coins: 300, minutes: 90 });
export const SONG_PRACTICE_COST = Object.freeze({ energy: 20, minutes: 60 });
/** 能练主打歌的地方：课程教室。 */
export const SONG_PRACTICE_LOCATIONS = Object.freeze(['vocal_room', 'dance_room', 'visual_room', 'training_room']);

export const SONG_ARRANGEMENTS = Object.freeze([
  Object.freeze({ id: 'piano', label: '钢琴弹唱', text: '只有钢琴和人声，留白很多，每个字都听得清' }),
  Object.freeze({ id: 'band', label: '乐队编制', text: '鼓、贝斯、电吉他，节奏推着人往前走' }),
  Object.freeze({ id: 'synth', label: '电子合成', text: '合成器和打击垫，明亮、密集、有舞台感' }),
  Object.freeze({ id: 'strings', label: '弦乐抒情', text: '弦乐铺底，情绪一层层往上堆' }),
]);
export const SONG_TEMPOS = Object.freeze([
  Object.freeze({ id: 'slow', label: '放慢', text: '比原定速度慢一些，给情绪留出空间' }),
  Object.freeze({ id: 'mid', label: '原速', text: '按原定速度，稳稳地走' }),
  Object.freeze({ id: 'fast', label: '加快', text: '比原定速度快一些，更有冲劲' }),
]);
export const SONG_MOODS = Object.freeze([
  Object.freeze({ id: 'resolve', label: '坚定' }),
  Object.freeze({ id: 'tender', label: '温柔' }),
  Object.freeze({ id: 'playful', label: '俏皮' }),
  Object.freeze({ id: 'lonely', label: '孤独' }),
  Object.freeze({ id: 'passion', label: '热烈' }),
]);
const pick = (list, id) => list.find((item) => item.id === id) || null;

const STAGES = new Set(['none', 'lyrics', 'demo_made', 'practice', 'debuted']);

/** 主打歌的歌名（Solo 1，3D Live 也播这首）。 */
export function signatureSongTitle(idolId) {
  return DEBUT_LIVE_SONGS[idolId]?.title || '主打歌';
}

/** 读档：整理 song 字段。 */
export function normalizeFreeSong(src = {}) {
  const raw = src && typeof src === 'object' ? src : {};
  const stage = STAGES.has(raw.stage) ? raw.stage : 'none';
  const demo = raw.demo && pick(SONG_ARRANGEMENTS, raw.demo.arrangement)
    ? {
      arrangement: raw.demo.arrangement,
      tempo: pick(SONG_TEMPOS, raw.demo.tempo) ? raw.demo.tempo : 'mid',
      mood: pick(SONG_MOODS, raw.demo.mood) ? raw.demo.mood : 'resolve',
      day: Math.max(1, int(raw.demo.day, 1)),
    }
    : null;
  const milestonesSeen = [...new Set((Array.isArray(raw.milestonesSeen) ? raw.milestonesSeen : []).map((m) => int(m, 0)))]
    .filter((m) => SONG_MILESTONES.includes(m)).sort((a, b) => a - b);
  const notes = (Array.isArray(raw.notes) ? raw.notes : [])
    .map((note) => ({ kind: text(note?.kind, 20), day: Math.max(1, int(note?.day, 1)), text: text(note?.text, 120) }))
    .filter((note) => note.text)
    .slice(-12);
  return {
    stage,
    demo: stage === 'none' || stage === 'lyrics' ? null : demo,
    mastery: stage === 'practice' || stage === 'debuted' ? Math.max(0, Math.min(100, int(raw.mastery, 0))) : 0,
    milestonesSeen: stage === 'practice' || stage === 'debuted' ? milestonesSeen : [],
    notes,
  };
}

/** 进度现在能涨到哪：第一个没看过的练习剧情节点。全部看完是 100。 */
export function songMasteryCap(song) {
  const seen = new Set(song?.milestonesSeen || []);
  return SONG_MILESTONES.find((m) => !seen.has(m)) ?? 100;
}

/** 到了节点但还没看的练习剧情（进度停在这里）。 */
export function pendingSongMilestone(song) {
  if (song?.stage !== 'practice') return null;
  const cap = songMasteryCap(song);
  return (song.mastery || 0) >= cap && !(song.milestonesSeen || []).includes(cap) ? cap : null;
}

export function songReady(song) {
  return song?.stage === 'debuted'
    || (song?.stage === 'practice' && (song.mastery || 0) >= 100 && (song.milestonesSeen || []).includes(100));
}

/**
 * 现在这首歌走到哪一步、下一步做什么。
 * step：give_lyrics / make_demo / listen_demo / practice / milestone / ready / debuted
 */
export function freeSongStatus(entry) {
  const song = normalizeFreeSong(entry?.song);
  const title = signatureSongTitle(entry?.idolId);
  const base = { song, title };
  if (!entry?.isProduced) return { ...base, step: 'none', label: '签为担当后才能做主打歌' };
  if (song.stage === 'debuted') return { ...base, step: 'debuted', label: `《${title}》已经在初次公演上唱过了` };
  if (song.stage === 'none') return { ...base, step: 'give_lyrics', label: `把《${title}》的歌词交给${entry.short || entry.name}`, needsHer: true };
  if (song.stage === 'lyrics') return { ...base, step: 'make_demo', label: `选编曲方向，做一版 Demo（${SONG_DEMO_COST.coins} 币 · ${SONG_DEMO_COST.minutes} 分钟）` };
  if (song.stage === 'demo_made') return { ...base, step: 'listen_demo', label: `和${entry.short || entry.name}一起试听 Demo`, needsHer: true };
  const milestone = pendingSongMilestone(song);
  if (milestone) return { ...base, step: 'milestone', milestone, label: `练习剧情（${milestone}%）`, needsHer: true };
  if (songReady(song)) return { ...base, step: 'ready', label: '练到完美了，可以筹备初次公演' };
  return { ...base, step: 'practice', label: `去课程教室和她一起练（${song.mastery}%）`, needsHer: true };
}

/** 一次练习最多涨多少。节点之间是 34 / 33 / 33，涨满时正好每段练两次。 */
export const SONG_PRACTICE_GAIN_MAX = 17;

/** 一次练习涨多少：基础 12，三维合计每 60 点 +1，羁绊帮助「主打歌」再加，合计不超过上限。 */
export function songPracticeGain(entry, perkBonus = 0) {
  const total = (int(entry?.stats?.Vo, 0) + int(entry?.stats?.Da, 0) + int(entry?.stats?.Vi, 0));
  return Math.min(SONG_PRACTICE_GAIN_MAX, 12 + Math.floor(total / 60) + Math.max(0, int(perkBonus, 0)));
}

/** 练一次：返回新的 song 和实际涨了多少（停在没看过的节点上）。 */
export function applySongPractice(entry, perkBonus = 0) {
  const song = normalizeFreeSong(entry?.song);
  if (song.stage !== 'practice') return { song, gain: 0, milestone: null, ok: false, reason: '还没到练习这一步' };
  if (pendingSongMilestone(song)) return { song, gain: 0, milestone: pendingSongMilestone(song), ok: false, reason: '先看完这段练习剧情再继续练' };
  if (songReady(song)) return { song, gain: 0, milestone: null, ok: false, reason: '已经练到完美了' };
  const cap = songMasteryCap(song);
  const mastery = Math.min(cap, song.mastery + songPracticeGain(entry, perkBonus));
  const next = { ...song, mastery };
  return { song: next, gain: mastery - song.mastery, milestone: pendingSongMilestone(next), ok: true };
}

/** 选好编曲，做出 Demo。 */
export function makeSongDemo(song, { arrangement, tempo, mood, day = 1 } = {}) {
  const current = normalizeFreeSong(song);
  if (current.stage !== 'lyrics') return { ok: false, reason: current.stage === 'none' ? '先把歌词交给她' : 'Demo 已经做好了', song: current };
  if (!pick(SONG_ARRANGEMENTS, arrangement) || !pick(SONG_TEMPOS, tempo) || !pick(SONG_MOODS, mood)) {
    return { ok: false, reason: '编曲方向、速度和情绪都要选', song: current };
  }
  return { ok: true, song: { ...current, stage: 'demo_made', demo: { arrangement, tempo, mood, day: Math.max(1, int(day, 1)) } } };
}

/** 一段剧情演完：推进这一步，记下她的理解。kind：lyrics / demo / milestone / debut */
export function recordSongScene(song, kind, { day = 1, note = '', milestone = null } = {}) {
  const current = normalizeFreeSong(song);
  let next = current;
  if (kind === 'lyrics' && current.stage === 'none') next = { ...current, stage: 'lyrics' };
  if (kind === 'demo' && current.stage === 'demo_made') next = { ...current, stage: 'practice', mastery: 0, milestonesSeen: [] };
  if (kind === 'milestone' && current.stage === 'practice' && SONG_MILESTONES.includes(milestone) && current.mastery >= milestone) {
    next = { ...current, milestonesSeen: [...new Set([...current.milestonesSeen, milestone])].sort((a, b) => a - b) };
  }
  if (kind === 'debut') next = { ...current, stage: 'debuted', mastery: 100, milestonesSeen: [...SONG_MILESTONES] };
  const cleanNote = text(note, 120);
  if (cleanNote) next = { ...next, notes: [...next.notes, { kind, day: Math.max(1, int(day, 1)), text: cleanNote }].slice(-12) };
  return next;
}

export function demoSummary(demo) {
  if (!demo) return '';
  const arrangement = pick(SONG_ARRANGEMENTS, demo.arrangement);
  const tempo = pick(SONG_TEMPOS, demo.tempo);
  const mood = pick(SONG_MOODS, demo.mood);
  return `${arrangement?.label || ''}·${tempo?.label || ''}·情绪重点「${mood?.label || ''}」`;
}

function demoDetail(demo) {
  if (!demo) return '';
  const arrangement = pick(SONG_ARRANGEMENTS, demo.arrangement);
  const tempo = pick(SONG_TEMPOS, demo.tempo);
  const mood = pick(SONG_MOODS, demo.mood);
  return `编曲：${arrangement?.label}（${arrangement?.text}）；速度：${tempo?.label}（${tempo?.text}）；情绪重点：${mood?.label}`;
}

/** 对话提示里的一行：歌走到哪了、她现在怎么理解这首歌。 */
export function freeSongContextLine(entry) {
  const song = normalizeFreeSong(entry?.song);
  if (!entry?.isProduced || song.stage === 'none') return '';
  const title = signatureSongTitle(entry.idolId);
  const where = {
    lyrics: '歌词已经交给她了，Demo 还没做',
    demo_made: `Demo 做好了（${demoSummary(song.demo)}），还没一起听`,
    practice: `正在练习，进度 ${song.mastery}%（Demo：${demoSummary(song.demo)}）`,
    debuted: '已经在初次公演上唱过了',
  }[song.stage];
  const note = song.notes.at(-1)?.text;
  return `  ${entry.short || entry.name}的主打歌《${title}》：${where}。${note ? `她对这首歌的理解：${note}` : ''}`;
}

// ---------- 歌词 ----------

/**
 * lyrics/<code>.txt：
 *   # 曲名
 *   # 偶像名（代号）
 *   # 段落标记：……
 *
 *   【Verse 1】
 *   歌词一行
 *   …
 * 段落之间空一行，同一段里的空行表示小节。只有标题没有歌词的段落（间奏）会被跳过。
 */
export function parseLyrics(source) {
  const sections = [];
  let title = '';
  let current = null;
  for (const raw of String(source ?? '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      if (!title) title = line.replace(/^#\s*/, '');
      continue;
    }
    const marker = line.match(/^【(.+)】$/);
    if (marker) {
      current = { label: marker[1].trim(), lines: [] };
      sections.push(current);
      continue;
    }
    if (!current) {
      current = { label: 'Verse', lines: [] };
      sections.push(current);
    }
    current.lines.push(line);
  }
  const withLines = sections.filter((section) => section.lines.length);
  return withLines.length ? { title, sections: withLines } : null;
}

const isChorus = (label) => /^chorus/i.test(label);
const isBridge = (label) => /^bridge/i.test(label);

/** 练习剧情落在哪几段：34% 主歌，67% 第一段副歌，100% Bridge（没有就用最后一段副歌）。 */
export function milestoneSections(lyrics, milestone) {
  const sections = lyrics?.sections || [];
  if (!sections.length) return [];
  const firstChorus = sections.findIndex((s) => isChorus(s.label));
  if (milestone <= 34) {
    const before = sections.slice(0, firstChorus > 0 ? firstChorus : 2).filter((s) => !/^intro/i.test(s.label));
    return before.length ? before : sections.slice(0, 1);
  }
  if (milestone <= 67) return firstChorus >= 0 ? [sections[firstChorus]] : sections.slice(1, 2);
  const bridge = sections.filter((s) => isBridge(s.label));
  if (bridge.length) return bridge;
  const choruses = sections.filter((s) => isChorus(s.label));
  return choruses.length ? [choruses.at(-1)] : sections.slice(-1);
}

/** 平时练一次落在哪一段：按进度从歌的开头往后走。 */
export function practiceSections(lyrics, mastery) {
  const sections = lyrics?.sections || [];
  if (!sections.length) return [];
  const index = Math.floor(Math.max(0, Math.min(99, int(mastery, 0))) / 100 * sections.length);
  return [sections[index]];
}

export function lyricsText(sections) {
  return (sections || []).map((s) => `【${s.label}】\n${s.lines.join('\n')}`).join('\n\n');
}

// ---------- 剧情提示词 ----------

const MILESTONE_THEMES = Object.freeze({
  34: '她已经能把这一段唱准，但发现自己只是在“念”歌词：这几句到底在说什么、跟自己有什么关系，她还没想明白。卡住的地方要具体，最后在制作人的帮助下摸到一点入口。',
  67: '副歌是整首歌最想说的话。她要第一次把副歌里的话当成自己的话唱出来：哪一句让她想起了自己的经历，为什么以前唱不出那种感觉，现在怎么唱出来了。',
  100: '最后一块拼图。她对整首歌有了自己的理解，用自己的话讲出这首歌在讲什么、她想通过它告诉看的人什么；完整地唱完一遍，两人都知道可以上台了。',
});

/**
 * 主打歌剧情的提示词。kind：lyrics（第一次读歌词）/ demo（试听）/ practice（平时练一次，短）/ milestone（练习剧情）/ rehearsal（公演前在大堂彩排）/ debut（初次公演登台前；演出本身由 3D Live 播）/ debut_after（初次公演 3D Live 结束回到后台后的演后剧情）
 */
export function buildSongScenePrompt({
  kind, entry, lyrics = null, milestone = null, background, placeLabel, clockText,
  producerName = '制作人', relationLine = '', recent = '', stageHint = '', guide = '', planLine = '', rehearsed = true, debutResult = null,
}) {
  if (!entry) return '';
  const song = normalizeFreeSong(entry.song);
  const title = signatureSongTitle(entry.idolId);
  const who = entry.name;
  const notes = song.notes.slice(-3).map((note) => `- ${note.text}`).join('\n');
  const short = kind === 'practice';
  const debut = kind === 'debut';
  const debutAfter = kind === 'debut_after';
  const focus = kind === 'milestone' ? milestoneSections(lyrics, milestone)
    : short ? practiceSections(lyrics, song.mastery)
      : (lyrics?.sections || []);
  const lyricRules = lyrics
    ? [
      `【歌词】${kind === 'milestone' || short ? '（这一段练习落在下面几段）' : ''}\n${lyricsText(focus)}`,
      `【引用歌词的写法】剧情必须落在具体的歌词上：至少引用 ${short || debut || debutAfter ? 1 : 3} 句（原文日语，用「」括起来，写在 display 里），每引用一句，都要接着写她对这句的反应、理解或联想，而且要和她自己的经历、性格、她和制作人的关系连起来，不要泛泛地说“很好听”“很感动”。只引用上面给出的歌词，不要编造歌词，也不要改动原文。`,
    ]
    : ['【歌词】本机没有这首歌的歌词文本。不要编造任何具体歌词，只谈歌名、曲风、她对这首歌想表达什么的猜想和感受。'];
  const common = [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `时间：${clockText}｜地点：${placeLabel}｜background 固定为 ${background}｜出场：${who}、制作人（两人单独相处，别的偶像不要出场）。`,
    `她的现状：好感 ${int(entry.affection, 0)}，羁绊 ${int(entry.bond, 0)}，Vo ${int(entry.stats?.Vo, 0)} / Da ${int(entry.stats?.Da, 0)} / Vi ${int(entry.stats?.Vi, 0)}。`,
    relationLine ? `【她和制作人现在的关系】${relationLine.trim()}` : '',
    notes ? `【她之前对这首歌的理解】（要接着往下走，不要原地重复）\n${notes}` : '',
    recent ? `【最近发生的事】\n${recent}` : '',
  ];
  const scene = {
    lyrics: [
      `你在写${who}的主打歌剧情：制作人把她的出道曲《${title}》的歌词交给她，她第一次读。不是日常闲聊。`,
      '她会一行行读下去：有的句子让她心里一动，有的让她别扭、不认同或者不好意思，有的让她想起自己。演出她读歌词时的真实反应，最后她说出这首歌给她的第一印象，以及她最在意的一句。',
    ],
    demo: [
      `你在写${who}的主打歌剧情：制作人做好了《${title}》的 Demo，两人第一次一起试听。不是日常闲聊。`,
      `【Demo】${demoDetail(song.demo)}`,
      '试听时她会跟着 Demo 在心里对歌词：编曲、速度和情绪重点让哪几句听起来不一样了？和她第一次读歌词时的想象一样吗？她可以喜欢，也可以提出不同意见（具体到哪一句、为什么）。最后两人决定就用这一版开始练。',
    ],
    practice: [
      `你在写${who}练主打歌《${title}》的一次普通练习（进度 ${song.mastery}%），不是日常闲聊。`,
      '只写这一次练习里的一件小事：这一段里哪一句唱不好或者唱出了新东西，怎么试、怎么改，她对那句话多明白了一点。大的突破留给后面的练习剧情，不要写成已经完全想通，也不要写告白或关系的重大转折。',
      song.demo ? `【用的 Demo】${demoSummary(song.demo)}` : '',
    ],
    milestone: [
      `你在写${who}的主打歌练习剧情（练习进度 ${milestone}%）：两人在练《${title}》。不是日常闲聊。`,
      `【这一段要演的】${MILESTONE_THEMES[milestone] || MILESTONE_THEMES[100]}`,
      song.demo ? `【用的 Demo】${demoSummary(song.demo)}` : '',
    ],
    rehearsal: [
      `你在写${who}初次公演前的彩排剧情：公演还没到，她和制作人在空无一人的学园大堂里，把出道曲《${title}》从头到尾走一遍。不是日常闲聊。`,
      planLine,
      '【这一段要演的】第一次站到真正的舞台上，和练习室不一样：空着的观众席、灯光、站位、回声，或者麦克风。挑一件具体的小事写（走位没对上、某一句唱得太急、不知道该看哪里……），两人怎么一起解决。她想到公演主题，说出那天她最想让谁听见、或者最想唱好哪一句。最后两人约好当天在候场室见。',
      '这只是彩排，台下没有观众。不要写成正式公演，不要写公演当天的事，也不要预告演出结果。',
    ],
    debut: [
      `你在写${who}初次公演登台前的剧情：她马上要第一次站上舞台，唱出道曲《${title}》。不是日常闲聊。`,
      planLine,
      planLine && !rehearsed ? '两人没来得及彩排，这是她第一次看见这个舞台，可以带出一点没走过台的不安。' : '',
      '【只写到登台前】从后台候场写起，写到她转身走向舞台的那一刻就结束，最后一个 beat 停在她迈步出去。紧接着会播放 3D Live，演出由 Live 来呈现，演完另有结算。所以绝对不要写：她站上舞台之后的画面、演唱、观众的反应、唱完之后的感想，也不要预告演出结果。',
      '内容：候场时她的紧张或兴奋要具体（手上的小动作、整理演出服、反复确认的事、平时不会说的话）；她想起练习时对歌词的理解，可以轻声念出最在意的那一句，但只是说，不是唱；和制作人最后几句话，以及她登台前想让制作人知道的一件事。',
    ],
    debut_after: [
      `你在写${who}初次公演结束、刚从舞台回到后台的演后剧情：她刚刚在 3D Live 舞台上唱完了出道曲《${title}》，此刻还带着灯光余温与微微急促的呼吸。不是日常闲聊。`,
      planLine,
      debutResult
        ? `【刚才宣布的演出结果】评价：${debutResult.rankLabel}（${debutResult.summary || '演出顺利完成'}）。这次舞台上她最亮眼的是${debutResult.bestLabel || '整体表现'}${debutResult.weakLabel && debutResult.weakLabel !== debutResult.bestLabel ? `，后续还有提升空间的是${debutResult.weakLabel}` : ''}；她穿着${debutResult.costumeName || '演出服'}登台${debutResult.rehearsed ? '，之前的彩排帮了大忙' : ''}。注意：不要说出具体分数、等级字母（S/A/B）或数值，只通过观众反响、她的情绪和细节来呈现这个结果。`
        : '【演出结果】演出顺利完成，台下响起了热烈掌声。',
      '【这一段要演的】从她刚走下舞台、在后台迎面撞见制作人的那一刻写起：演出服上还带着舞台的热度，耳边是逐渐平息的欢呼与掌声；写出她听到结果后压不住的真实情绪（兴奋、眼眶发红、松一口气、傲娇嘴硬或扑过来等，完全贴合她的性格）；回扣舞台上唱出最关键那一句歌词时的心境，以及这次公演主题有没有传达到台下；最后两人定下迈向下一个舞台的约定。',
    ],
  }[kind] || [];
  const length = debut || debutAfter ? '10 到 16' : short ? '6 到 10' : '12 到 20';
  return [
    ...scene,
    ...common,
    ...lyricRules,
    `【写法】一次写完，写 ${length} 个 <beat>。主要是${who}和制作人的对话，可以有旁白；制作人的台词也写出来（speaker="producer"，不写 tts），不要让玩家做选择。偶像台词同时写 <display lang="zh">中文</display><tts lang="ja">日语</tts>。不要写数值，不要输出 <choice>、<options>、<world_delta> 或任何别的标签。关键的一句可以用 shot="close" 加 camera-motion="push_in_slow"。`,
    `全部 beat 之后另起一行写 <song_note>一句话：经过这段，她怎么理解这首歌（或其中某一句），40 字以内</song_note>。`,
    guide,
    stageHint,
  ].filter(Boolean).join('\n');
}

/** 拆出 <song_note>，剩下的是剧本。 */
export function extractSongNote(raw) {
  const source = String(raw ?? '');
  const match = source.match(/<song_note>([\s\S]*?)<\/song_note>/i);
  const note = match ? text(match[1].replace(/<[^>]*>/g, ''), 120) : '';
  const script = source.replace(/<song_note>[\s\S]*?<\/song_note>/gi, '').trim();
  return { note, script };
}
