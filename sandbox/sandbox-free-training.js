/**
 * 自由沙盒：特训（声乐 / 舞蹈 / 表现力）的训练剧情。
 *
 * 点一次特训，能力先照常结算，再接一段 6–10 个 beat 的短剧情，演这 45 分钟里发生的事。
 * 每次从 TRAINING_FOCUS 里换一个切入点，避免每次都是“练得很辛苦、制作人夸她”。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
const text = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (value, fallback = 0) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
};

export const TRAINING_STATS = Object.freeze({
  Vo: Object.freeze({ label: '声乐', detail: '气息、音准、咬字、长音、高音转换、把情绪放进声音里' }),
  Da: Object.freeze({ label: '舞蹈', detail: '重心、节拍、发力、转身、走位、体力分配、动作的收放' }),
  Vi: Object.freeze({ label: '表现力', detail: '表情、眼神、站姿、镜头感、台风、怎么让台下的人移不开视线' }),
});

export const TRAINING_FOCUS = Object.freeze([
  '卡在一个很小的细节上，怎么都过不去。制作人看出了她自己没发现的原因，最后过没过都可以。',
  '今天状态出奇地好，她自己也有点意外，忍不住想多试一遍更难的。',
  '她对制作人的一个建议不服气，两人各试一遍，用结果说话。',
  '练到后半段累了，她不肯承认。要不要停下来，两人的想法不一样。',
  '她偷偷自己练过上次没做好的地方，这次想让制作人发现。',
  '出了个好笑的失误，气氛松下来，反而找到了感觉。',
  '休息喝水的几分钟里，她说起为什么要练这个，或者小时候的一件小事。',
  '她让制作人也来试一下，制作人做得一塌糊涂，她教着教着自己想通了一点。',
  '她拿自己和别人比，有点急。制作人让她看见自己比之前进步在哪里。',
]);

/** 换一个切入点，不和上一次重复。 */
export function pickTrainingFocus(last = -1, random = Math.random) {
  const size = TRAINING_FOCUS.length;
  if (last < 0 || last >= size) return Math.min(size - 1, Math.floor(random() * size));
  return (last + 1 + Math.min(size - 2, Math.floor(random() * (size - 1)))) % size;
}

/** 特训剧情的提示词。entries 是参加特训的担当（已经结算过能力）。 */
export function buildTrainingScenePrompt({
  entries = [], statKey, focus = 0, background, placeLabel, clockText,
  producerName = '制作人', relationLines = '', recent = '', stageHint = '', guide = '',
}) {
  const stat = TRAINING_STATS[statKey];
  if (!stat || !entries.length) return '';
  const names = entries.map((entry) => entry.name).join('、');
  const group = entries.length > 1;
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写${names}的一次${stat.label}特训（45 分钟），不是日常闲聊。`,
    `时间：${clockText}｜地点：${placeLabel}｜background 固定为 ${background}｜出场：${names}、${producerName}（制作人），别的偶像不要出场。`,
    ...entries.map((entry) => `${entry.name}的现状：好感 ${int(entry.affection)}，Vo ${int(entry.stats?.Vo)} / Da ${int(entry.stats?.Da)} / Vi ${int(entry.stats?.Vi)}（练习生刚起步大约每项 30，到初次公演大约每项 80；演出来的水平要和数值相称）。`),
    relationLines ? `【和制作人现在的关系】\n${relationLines}` : '',
    recent ? `【最近发生的事】（可以接上，不要重演，也不要和上一次训练写得差不多）\n${recent}` : '',
    `【这次练什么】${stat.label}。从这些里挑一个具体的点来写：${stat.detail}。`,
    `【这次的切入点】${TRAINING_FOCUS[focus] || TRAINING_FOCUS[0]}`,
    group ? '每个人都要有台词，写出她们练法和性格的不同，以及彼此之间的互动。' : '',
    '要看得见训练本身：在练哪个动作或哪一句、哪里不对、怎么改、改完有什么不同。不要只写“加油”“辛苦了”。',
    '这是一次普通的训练：不要写告白、关系的重大转折，也不要提前演她的羁绊剧情。',
    `【写法】一次写完，写 6 到 10 个 <beat>。制作人的台词也写出来（speaker="producer"，不写 tts），不要让玩家做选择。偶像台词同时写 <display lang="zh">中文</display><tts lang="ja">日语</tts>。不要写数值，不要输出 <choice>、<options>、<world_delta> 或任何别的标签。`,
    guide,
    stageHint,
  ].filter(Boolean).join('\n');
}

export const trainingTurnTitle = (entries, statKey) => `【特训】和${entries.map((entry) => text(entry.short || entry.name, 12)).join('、')}练${TRAINING_STATS[statKey]?.label || ''}`;
