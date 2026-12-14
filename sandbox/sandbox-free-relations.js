/**
 * 初星学园 · 自由沙盒偶像间动态关系网引擎。
 *
 * 设计要点：
 * - 无向规范边 key = `${idA}__${idB}`（字典序），双轴建模：
 *   - affinity (-100..100)：亲密/默契度
 *   - tension  (0..100)  ：竞争/心结/醋意张力（独立于亲密度，可同时高亲密+高竞争）
 *   - tag                ：一句话当前关系标签（重大转折仅由玩家在场剧情驱动改写）
 *   - history            ：两人共同经历短句（最多保留最近 6 条）
 * - 每日跨日微事件（rollDailyRelationMicroEvents）：每天随机 1~2 条校园小插曲，
 *   只做 ±1~±2 的轻微波动、绝不改写整体关系标签，让校园生态有呼吸感而不喧宾夺主。
 */

const IDOL_SHORT_AND_NAME = Object.freeze({
  fktn: { id: 'fktn', name: '藤田琴音', short: '琴音' },
  hski: { id: 'hski', name: '花海咲季', short: '咲季' },
  ttmr: { id: 'ttmr', name: '月村手毬', short: '手毬' },
  amao: { id: 'amao', name: '有村麻央', short: '麻央' },
  kllj: { id: 'kllj', name: '葛城莉莉娅', short: '莉莉娅' },
  kcna: { id: 'kcna', name: '仓本千奈', short: '千奈' },
  ssmk: { id: 'ssmk', name: '紫云清夏', short: '清夏' },
  shro: { id: 'shro', name: '筱泽广', short: '广' },
  hrnm: { id: 'hrnm', name: '姬崎莉波', short: '莉波' },
  hume: { id: 'hume', name: '花海佑芽', short: '佑芽' },
  jsna: { id: 'jsna', name: '十王星南', short: '星南' },
  hmsz: { id: 'hmsz', name: '秦谷美铃', short: '美铃' },
  atbm: { id: 'atbm', name: '雨夜燕', short: '燕' },
});

const NAME_TO_ID = (() => {
  const map = new Map();
  for (const info of Object.values(IDOL_SHORT_AND_NAME)) {
    map.set(info.id, info.id);
    map.set(info.name, info.id);
    map.set(info.short, info.id);
  }
  return map;
})();

export function canonicalRelationIdolId(raw) {
  const key = String(raw || '').trim();
  if (!key) return '';
  return NAME_TO_ID.get(key) || '';
}

export function relationIdolLabel(id) {
  return IDOL_SHORT_AND_NAME[id]?.name || id;
}

export function relationIdolShort(id) {
  return IDOL_SHORT_AND_NAME[id]?.short || id;
}

export function relationKey(rawA, rawB) {
  const a = canonicalRelationIdolId(rawA);
  const b = canonicalRelationIdolId(rawB);
  if (!a || !b || a === b) return '';
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

export function parseRelationKey(key) {
  const parts = String(key || '').split('__');
  if (parts.length !== 2) return null;
  const a = canonicalRelationIdolId(parts[0]);
  const b = canonicalRelationIdolId(parts[1]);
  if (!a || !b || a === b) return null;
  return a < b ? [a, b] : [b, a];
}

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

/** 原作经典初始关系种子（18 条核心边） */
export const DEFAULT_CANON_RELATIONS = Object.freeze([
  // 信号灯三人（1年1班）
  { pair: ['hski', 'ttmr'], affinity: 62, tension: 46, tag: '互相较劲又彼此认可的同班劲敌', history: ['在1年1班经常围绕训练和实力互相较真'] },
  { pair: ['hski', 'fktn'], affinity: 64, tension: 18, tag: '默契互补的同班好搭档', history: ['咲季常拉着琴音特训，琴音总被她的气势推着往前走'] },
  { pair: ['ttmr', 'fktn'], affinity: 58, tension: 28, tag: '嘴硬心软的毒舌与吐槽组合', history: ['手毬嘴上不饶人，琴音总能顺着毛把她哄好'] },
  // 花海姐妹
  { pair: ['hski', 'hume'], affinity: 88, tension: 65, tag: '深爱彼此又全力冲刺的姐妹劲敌', history: ['姐妹俩约定终有一天在正式舞台上全力一战'] },
  // 旧 SyngUp
  { pair: ['ttmr', 'hmsz'], affinity: 66, tension: 72, tag: '藏着心结的旧组合搭档', history: ['曾同属中等部组合 SyngUp，解散后两人关系变得微妙而别扭'] },
  // 挚友约定
  { pair: ['kllj', 'ssmk'], affinity: 92, tension: 12, tag: '许下共同舞台约定的挚友', history: ['从瑞典赴日以来一直互相扶持、约定要一起站上大舞台'] },
  // 学生会正副会长
  { pair: ['jsna', 'atbm'], affinity: 68, tension: 70, tag: '惺惺相惜的学生会正副会长兼宿敌', history: ['燕一心要追上“一番星”星南，两人日常共事又暗中较劲'] },
  // 1年2班补习组
  { pair: ['kcna', 'shro'], affinity: 76, tension: 8, tag: '步调奇妙合拍的补习班挚友', history: ['同在1年2班补习组，一起努力追赶偶像课程'] },
  { pair: ['hume', 'kcna'], affinity: 72, tension: 14, tag: '元气满满的同班好朋友', history: ['在1年2班经常一起打气和练习基础体能'] },
  { pair: ['hume', 'shro'], affinity: 64, tension: 10, tag: '活力与淡然的奇妙同班友', history: ['佑芽常担心广的体力，广则总觉得佑芽很有趣'] },
  // 三年级前辈 & 寮友
  { pair: ['amao', 'hrnm'], affinity: 80, tension: 10, tag: '彼此信赖的三年级好搭档', history: ['同为三年级前辈，经常一起照看学妹并交流烦恼'] },
  { pair: ['amao', 'kcna'], affinity: 60, tension: 6, tag: '崇拜王子前辈的师徒般情谊', history: ['千奈很仰慕帅气的麻央前辈，麻央也乐于鼓励她'] },
  { pair: ['hrnm', 'ssmk'], affinity: 56, tension: 8, tag: '温柔照顾与撒娇的前后辈', history: ['莉波像姐姐一样关心清夏的日常起居'] },
  // 跨年级/跨班经典化学反应
  { pair: ['jsna', 'hski'], affinity: 48, tension: 55, tag: '顶尖气场碰撞的注目对手', history: ['星南很欣赏咲季的天赋与斗志，咲季视星南为必须跨越的高峰'] },
  { pair: ['jsna', 'fktn'], affinity: 58, tension: 12, tag: '被会长一眼看中的可爱后辈', history: ['星南私下很欣赏琴音的“可爱”天赋，常留意她的表现'] },
  { pair: ['jsna', 'hmsz'], affinity: 52, tension: 18, tag: '节奏迥异却意外合拍的前后辈', history: ['三年级的星南会长对悠哉的一年级学妹美铃有时哭笑不得，却认可她的独特气质'] },
  { pair: ['atbm', 'hski'], affinity: 44, tension: 50, tag: '好胜心互不相让的训练场对手', history: ['两人都对实力极其执着，在训练室常暗自较劲'] },
  { pair: ['hmsz', 'ssmk'], affinity: 46, tension: 8, tag: '慢半拍与辣妹的轻松闲聊友', history: ['两人在宿舍和校园里常随性地搭话聊八卦'] },
]);

export function createInitialRelations() {
  const map = {};
  for (const seed of DEFAULT_CANON_RELATIONS) {
    const key = relationKey(seed.pair[0], seed.pair[1]);
    if (!key) continue;
    const [idA, idB] = parseRelationKey(key);
    map[key] = {
      idA,
      idB,
      affinity: clamp(seed.affinity, -100, 100),
      tension: clamp(seed.tension, 0, 100),
      tag: String(seed.tag || '同校同学').slice(0, 36),
      history: Array.isArray(seed.history) ? seed.history.map((h) => String(h).slice(0, 72)).slice(-6) : [],
    };
  }
  return map;
}

export function normalizeRelations(raw) {
  const base = createInitialRelations();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(raw)) {
    const parsed = parseRelationKey(k);
    if (!parsed || !v || typeof v !== 'object') continue;
    const [idA, idB] = parsed;
    const key = `${idA}__${idB}`;
    const rawTag = String(v.tag || out[key]?.tag || '同校同学').trim().slice(0, 36) || '同校同学';
    const fixedTag = key === 'hmsz__jsna' && rawTag === '节奏迥异却意外合得来的同辈'
      ? '节奏迥异却意外合拍的前后辈'
      : rawTag;
    out[key] = {
      idA,
      idB,
      affinity: clamp(v.affinity ?? out[key]?.affinity ?? 10, -100, 100),
      tension: clamp(v.tension ?? out[key]?.tension ?? 0, 0, 100),
      tag: fixedTag,
      history: Array.isArray(v.history)
        ? v.history.map((h) => String(h || '').trim().slice(0, 72)).filter(Boolean).slice(-6)
        : (out[key]?.history || []),
    };
  }
  return out;
}

export function getRelation(state, rawA, rawB) {
  const key = relationKey(rawA, rawB);
  if (!key) return null;
  const [idA, idB] = parseRelationKey(key);
  const existing = state?.relations?.[key];
  if (existing) return existing;
  return {
    idA,
    idB,
    affinity: 10,
    tension: 0,
    tag: '同校同学',
    history: [],
  };
}

/**
 * Apply one relation delta to state.relations.
 * `maxStep` caps per-call change; `allowTagChange: false` guarantees ambient micro-events
 * never overwrite major relationship tags.
 */
export function applyRelationDelta(state, delta, { maxStep = 15, allowTagChange = true } = {}) {
  if (!delta || typeof delta !== 'object') return { state, changed: null };
  const pair = Array.isArray(delta.pair) ? delta.pair : [delta.a || delta.from, delta.b || delta.to];
  if (!pair || pair.length < 2) return { state, changed: null };
  const key = relationKey(pair[0], pair[1]);
  if (!key) return { state, changed: null };
  const [idA, idB] = parseRelationKey(key);
  const current = getRelation(state, idA, idB);

  const rawAff = Number(delta.affinity ?? delta.affinityDelta ?? 0);
  const rawTen = Number(delta.tension ?? delta.tensionDelta ?? 0);
  const dAff = Number.isFinite(rawAff) ? Math.max(-maxStep, Math.min(maxStep, Math.round(rawAff))) : 0;
  const dTen = Number.isFinite(rawTen) ? Math.max(-maxStep, Math.min(maxStep, Math.round(rawTen))) : 0;

  const nextAffinity = clamp(current.affinity + dAff, -100, 100);
  const nextTension = clamp(current.tension + dTen, 0, 100);
  const nextTag = allowTagChange && String(delta.tag || '').trim()
    ? String(delta.tag).trim().slice(0, 36)
    : current.tag;
  const note = String(delta.note || delta.text || '').trim().slice(0, 72);
  const nextHistory = note && !current.history.includes(note)
    ? [...current.history, note].slice(-6)
    : current.history;

  const updated = {
    idA,
    idB,
    affinity: nextAffinity,
    tension: nextTension,
    tag: nextTag,
    history: nextHistory,
  };
  const nextRelations = { ...(state.relations || createInitialRelations()), [key]: updated };
  return {
    state: { ...state, relations: nextRelations },
    changed: { key, idA, idB, dAff, dTen, edge: updated, note },
  };
}

export function applyRelationDeltas(state, list, opts = {}) {
  if (!Array.isArray(list) || !list.length) return { state, changes: [] };
  let next = state;
  const changes = [];
  for (const item of list.slice(0, 6)) {
    const res = applyRelationDelta(next, item, opts);
    if (res.changed) {
      next = res.state;
      changes.push(res.changed);
    }
  }
  return { state: next, changes };
}

/**
 * Small, gentle campus micro-event templates for daily rollover.
 * Every template nudges affinity/tension by at most ±2 and NEVER rewrites `tag`.
 */
const DAILY_MICRO_EVENTS = Object.freeze([
  { pair: ['hski', 'hume'], dAff: 1, dTen: 1, text: '咲季和佑芽在运动场比完折返跑后，互相递了运动饮料又约好下次再比。' },
  { pair: ['hski', 'ttmr'], dAff: 1, dTen: 1, text: '咲季和手毬在走廊为谁先抢到排练室拌了两句嘴，最后还是分半场一起练了。' },
  { pair: ['ttmr', 'fktn'], dAff: 2, dTen: -1, text: '琴音顺手帮饿着肚子的手毬带了小卖部面包，手毬嘴硬着道了谢。' },
  { pair: ['hski', 'fktn'], dAff: 1, dTen: 0, text: '咲季拉着琴音做了二十分钟拉伸，琴音喊着好累却还是坚持下来了。' },
  { pair: ['ttmr', 'hmsz'], dAff: 0, dTen: 1, text: '手毬和美铃在教学楼楼梯口擦肩而过，各自别开视线没多说话。' },
  { pair: ['ttmr', 'hmsz'], dAff: 1, dTen: -1, text: '美铃把落下的乐谱放回手毬桌上，手毬盯着那张纸沉默了一会儿。' },
  { pair: ['kllj', 'ssmk'], dAff: 2, dTen: 0, text: '清夏拉着莉莉娅在商店街试了新出的薄饼，两人笑着聊了半个下午。' },
  { pair: ['jsna', 'atbm'], dAff: 1, dTen: 1, text: '星南和燕在学生会就活动预算各执一词，但很快又默契地把方案敲定了。' },
  { pair: ['kcna', 'shro'], dAff: 2, dTen: 0, text: '千奈和广在食堂分享了限量布丁，顺便互相对了今天的笔记。' },
  { pair: ['hume', 'kcna'], dAff: 2, dTen: 0, text: '佑芽拉着千奈在庭院里练习深呼吸和发声，笑声传得很远。' },
  { pair: ['hume', 'shro'], dAff: 1, dTen: 0, text: '佑芽一路护送走得慢悠悠的广回教室，广还认真夸她像可靠的大狗。' },
  { pair: ['amao', 'hrnm'], dAff: 2, dTen: 0, text: '麻央和莉波在茶室泡了红茶，聊起最近照顾学妹们的心得。' },
  { pair: ['amao', 'kcna'], dAff: 1, dTen: 0, text: '千奈在走廊向麻央请教舞台转身姿势，麻央帅气地示范了一遍。' },
  { pair: ['hrnm', 'ssmk'], dAff: 1, dTen: 0, text: '莉波提醒熬夜的清夏早点休息，还塞给她一包安神花茶。' },
  { pair: ['jsna', 'hski'], dAff: 1, dTen: 1, text: '星南经过舞蹈室时驻足看了咲季一段练习，两人隔着玻璃交换了充满战意的眼神。' },
  { pair: ['jsna', 'fktn'], dAff: 1, dTen: 0, text: '星南在公告栏前顺口夸了琴音今天的发型很可爱，让琴音受宠若惊。' },
  { pair: ['atbm', 'hski'], dAff: 0, dTen: 1, text: '燕和咲季在训练室比着加练了一组核心，谁都不肯先停下来。' },
  { pair: ['hmsz', 'ssmk'], dAff: 1, dTen: 0, text: '美铃和清夏在中庭长椅晒着太阳闲聊了十几分钟，气氛格外悠闲。' },
]);

/**
 * Roll 1~2 subtle daily campus micro-events on day rollover.
 * Strict bounds: |dAff| <= 2, |dTen| <= 2, allowTagChange = false.
 */
export function rollDailyRelationMicroEvents(state, { count = 2 } = {}) {
  const day = Math.max(1, Math.round(Number(state.day) || 1));
  const total = DAILY_MICRO_EVENTS.length;
  const pickCount = Math.max(1, Math.min(2, Number(count) || 2));
  let next = state;
  const picked = [];
  const usedPairs = new Set();

  for (let offset = 0; offset < total && picked.length < pickCount; offset += 1) {
    const idx = (day * 5 + offset * 7) % total;
    const tpl = DAILY_MICRO_EVENTS[idx];
    const key = relationKey(tpl.pair[0], tpl.pair[1]);
    if (!key || usedPairs.has(key)) continue;
    usedPairs.add(key);

    const res = applyRelationDelta(next, {
      pair: tpl.pair,
      affinity: tpl.dAff,
      tension: tpl.dTen,
      note: tpl.text,
    }, { maxStep: 2, allowTagChange: false });
    next = res.state;
    if (res.changed) {
      picked.push({
        day,
        key,
        pair: [res.changed.idA, res.changed.idB],
        dAff: res.changed.dAff,
        dTen: res.changed.dTen,
        text: tpl.text,
      });
    }
  }

  const prevNews = Array.isArray(next.dailyRelationNews) ? next.dailyRelationNews : [];
  next = {
    ...next,
    dailyRelationNews: [...picked, ...prevNews].slice(0, 12),
  };
  return { state: next, events: picked };
}

/**
 * On-demand context block: injects ONLY pairwise relations among currently present idols (>= 2).
 */
export function buildPresentRelationsContext(state, presentIdolIds = []) {
  const ids = [...new Set((presentIdolIds || []).map(canonicalRelationIdolId).filter(Boolean))];
  if (ids.length < 2) return '';

  const lines = ['【在场偶像之间的关系网（请按此化学反应自然演绎）】'];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const edge = getRelation(state, ids[i], ids[j]);
      if (!edge) continue;
      const nameA = relationIdolLabel(edge.idA);
      const nameB = relationIdolLabel(edge.idB);
      const recent = edge.history?.length ? `｜近期：${edge.history.slice(-2).join('；')}` : '';
      lines.push(`- ${nameA} ↔ ${nameB}：${edge.tag}（亲密 ${edge.affinity} / 张力 ${edge.tension}${recent}）`);
    }
  }
  return lines.join('\n');
}

/** Helper for the interactive SVG Relationship Graph UI. */
export function listRelationsForGraph(state) {
  const nodes = Object.values(IDOL_SHORT_AND_NAME);
  const rels = normalizeRelations(state?.relations);
  const edges = Object.entries(rels)
    .map(([key, edge]) => ({ key, ...edge }))
    .filter((e) => Math.abs(e.affinity - 10) >= 5 || e.tension >= 10 || e.history.length > 0 || e.tag !== '同校同学')
    .sort((a, b) => (b.affinity + b.tension * 0.6) - (a.affinity + a.tension * 0.6));
  return { nodes, edges };
}
