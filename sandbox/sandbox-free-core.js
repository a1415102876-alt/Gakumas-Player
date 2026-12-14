/**
 * 初星学园 · 自由沙盒模式核心逻辑模块（纯函数，无 DOM 依赖）。
 *
 * 严格遵循 docs/free-sandbox-design.md (v1.0 定稿)：
 * - 独立存档键，与育成模式 100% 隔离；
 * - 全校偶像档案册 state.roster（支持自由偶遇/指定开局、多担当、6 档关系阶梯）；
 * - L1（程序作息）+ L2（剧情粘性停留 & 时段预告覆写）双层角色位置解析；
 * - 分钟级时钟、星期/天气、轻量体力与金钱循环；
 * - <world_delta> 容错解析与按需上下文裁剪。
 */
import {
  SANDBOX_LOCATIONS,
  canonicalSandboxLocationId,
  getSandboxLocation,
  locationAreaFor,
  locationAreaPlaces,
  sandboxLocationBackground,
} from './sandbox-world.js?v=20261213-debut-v2';
import {
  applyRelationDeltas,
  buildPresentRelationsContext,
  createInitialRelations,
  normalizeRelations,
  rollDailyRelationMicroEvents,
} from './sandbox-free-relations.js?v=20261208-free-relations-v2';
import { freeBondContextLine, freeBondPerkValue, freeBondStatus, normalizeFreeBond } from './sandbox-free-bond.js?v=20261210-free-bond-v1';
import {
  SONG_DEMO_COST, SONG_PRACTICE_COST, SONG_PRACTICE_LOCATIONS,
  applySongPractice, freeSongContextLine, makeSongDemo, normalizeFreeSong, recordSongScene, signatureSongTitle, songReady,
} from './sandbox-free-song.js?v=20261213-debut-v2';
import {
  DEBUT_APPLY_LOCATION, DEBUT_HALL_LOCATIONS, DEBUT_LATE_MINUTES, DEBUT_REBOOK_FEE, DEBUT_REHEARSAL_COST, DEBUT_REHEARSAL_LOCATIONS, DEBUT_VENUE_FEE,
  debutBookingDays, debutContextLine, debutDateLabel, debutSlot, debutStatus, debutTheme, debutWaitingStay, evaluateFirstLiveResult, normalizeDebutPlan,
} from './sandbox-free-debut.js?v=20261213-debut-v2';
import {
  DAILY_GIFT_LIMIT_PER_IDOL, GIFT_TIER_META,
  activePerfumeBuff, giftPreferenceTier, normalizeShopState, shopItemById, trainingBonusFromShop,
} from './sandbox-shop-items.js?v=20261212-shop-items-v1';
import {
  TCG_COMMANDERS, TCG_DECK_SIZE, TCG_DUEL_REWARDS, TCG_GWENT_OPENERS, TCG_PACK_PRICE,
  normalizeTcgState, rollTcgPack, tcgCardById, tcgCardsForCommander, tcgCopyLimit,
  tcgOpponentProfile, tcgReadyCommander,
} from './sandbox-tcg-shop.js?v=20261213-cardduel-v1';
import { MAX_PHOTO_POSTS, normalizePhotoPosts } from './sandbox-photo-core.js?v=20261213-photo-layers-v5';

export {
  DAILY_GIFT_LIMIT_PER_IDOL, GIFT_TIER_META, activePerfumeBuff, shopItemById, trainingBonusFromShop,
  TCG_DECK_SIZE, TCG_GWENT_OPENERS, tcgOpponentProfile, tcgReadyCommander,
};

export const FREE_SANDBOX_STORAGE_KEY = 'hatsuTrueFreeSandboxStateV1';
export const FREE_SANDBOX_VERSION = 1;
export const APARTMENT_LOCATION_ID = 'outing_producer_home';
export const DEFAULT_START_LOCATION_ID = 'toschool';
export const MAX_COMPANIONS = 2;

export const FREE_SANDBOX_CAST = Object.freeze([
  { id: 'fktn', name: '藤田琴音', short: '琴音', grade: 1, classLabel: '高一·1年1组' },
  { id: 'hski', name: '花海咲季', short: '咲季', grade: 1, classLabel: '高一·1年1组' },
  { id: 'ttmr', name: '月村手毬', short: '手毬', grade: 1, classLabel: '高一·1年1组' },
  { id: 'amao', name: '有村麻央', short: '麻央', grade: 3, classLabel: '高三' },
  { id: 'kllj', name: '葛城莉莉娅', short: '莉莉娅', grade: 1, classLabel: '高一·1年1组' },
  { id: 'kcna', name: '仓本千奈', short: '千奈', grade: 1, classLabel: '高一·1年2组' },
  { id: 'ssmk', name: '紫云清夏', short: '清夏', grade: 1, classLabel: '高一·1年1组' },
  { id: 'shro', name: '筱泽广', short: '广', grade: 1, classLabel: '高一·1年2组' },
  { id: 'hrnm', name: '姬崎莉波', short: '莉波', grade: 3, classLabel: '高三' },
  { id: 'hume', name: '花海佑芽', short: '佑芽', grade: 1, classLabel: '高一·1年2组' },
  { id: 'hmsz', name: '秦谷美铃', short: '美铃', grade: 1, classLabel: '高一·1年2组' },
  { id: 'jsna', name: '十王星南', short: '星南', grade: 3, classLabel: '高三' },
  { id: 'atbm', name: '雨夜燕', short: '燕', grade: 3, classLabel: '高三' },
]);

const IDOL_BY_ID = new Map(FREE_SANDBOX_CAST.map((item) => [item.id, item]));
const IDOL_BY_ALIAS = new Map();
for (const item of FREE_SANDBOX_CAST) {
  IDOL_BY_ALIAS.set(item.id, item.id);
  IDOL_BY_ALIAS.set(item.name, item.id);
  IDOL_BY_ALIAS.set(item.short, item.id);
}
IDOL_BY_ALIAS.set('kotone', 'fktn');
IDOL_BY_ALIAS.set('mao', 'amao');
IDOL_BY_ALIAS.set('rinami', 'hrnm');
IDOL_BY_ALIAS.set('篠泽广', 'shro');
IDOL_BY_ALIAS.set('篠澤広', 'shro');
IDOL_BY_ALIAS.set('紫雲清夏', 'ssmk');
IDOL_BY_ALIAS.set('秦谷美鈴', 'hmsz');
IDOL_BY_ALIAS.set('倉本千奈', 'kcna');
IDOL_BY_ALIAS.set('姫崎莉波', 'hrnm');

export const RELATION_TIERS = Object.freeze({
  stranger: Object.freeze({ id: 'stranger', label: '初识', min: 0, cap: 20, curfewMinutes: 19 * 60 }),
  acquainted: Object.freeze({ id: 'acquainted', label: '熟络', min: 20, cap: 45, curfewMinutes: 20 * 60 }),
  close: Object.freeze({ id: 'close', label: '亲近', min: 45, cap: 70, curfewMinutes: 21 * 60 }),
  crush: Object.freeze({ id: 'crush', label: '心动', min: 70, cap: 90, curfewMinutes: 22 * 60 }),
  lover: Object.freeze({ id: 'lover', label: '恋人', min: 90, cap: 100, curfewMinutes: null }),
  cohabiting: Object.freeze({ id: 'cohabiting', label: '同居', min: 90, cap: 100, curfewMinutes: null }),
});

const WEEKDAYS = Object.freeze(['周一', '周二', '周三', '周四', '周五', '周六', '周日']);
const WEATHERS = Object.freeze([
  { id: 'sunny', label: '晴朗' },
  { id: 'cloudy', label: '多云' },
  { id: 'rainy', label: '小雨' },
]);

const KNOWN_LOCATION_IDS = new Set(SANDBOX_LOCATIONS.map((loc) => loc.id));

export function canonicalFreeIdolId(value) {
  const key = String(value ?? '').trim();
  if (!key) return '';
  return IDOL_BY_ALIAS.get(key) || IDOL_BY_ALIAS.get(key.toLowerCase()) || '';
}

export function idolInfoById(idolId) {
  const id = canonicalFreeIdolId(idolId);
  return IDOL_BY_ID.get(id) || null;
}

export function canonicalFreeLocationId(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const mapped = canonicalSandboxLocationId(raw);
  if (KNOWN_LOCATION_IDS.has(mapped)) return mapped;
  const byLabel = SANDBOX_LOCATIONS.find((loc) => loc.label === raw || raw.includes(loc.label) || loc.label.includes(raw));
  return byLabel ? byLabel.id : '';
}

const NATURAL_LOCATION_ALIASES = Object.freeze([
  ['school_cafeteria', ['食堂', '吃午饭', '吃晚饭', '吃早饭', '吃饭', '午餐', '午饭']],
  ['outing_cafe', ['咖啡馆', '咖啡厅', '咖啡店', '喝咖啡', '下午茶']],
  ['outing_restaurant', ['餐厅', '家庭餐厅', '餐馆', '聚餐']],
  ['dance_room', ['舞蹈练习室', '舞蹈室', '练舞']],
  ['vocal_room', ['声乐练习室', '声乐室', '练歌', '音乐室']],
  ['visual_room', ['形象排练室', '视觉练习室', '排练室', '形象室']],
  ['training_room', ['训练室', '健身房', '体能室']],
  ['broadcast_room', ['广播室']],
  ['idol_rooftop', ['天台', '屋顶']],
  ['school_library', ['图书馆', '看书', '自习']],
  ['school_store', ['小卖部', '买面包', '买饮料']],
  ['nurse_office', ['保健室', '医务室']],
  ['idol_corridor', ['走廊']],
  ['student_council', ['学生会室', '学生会']],
  ['school_tearoom', ['茶室', '茶道室']],
  ['inner_garden', ['中庭']],
  ['courtyard', ['庭院']],
  ['school_ground', ['西侧运动场', '运动场', '操场', '跑步']],
  ['school_pool', ['泳池', '游泳池', '游泳']],
  ['gymnasium', ['体育馆']],
  ['hall_exterior', ['大堂外', '礼堂', '大堂']],
  ['dorm_terrace', ['初星学园寮', '宿舍门口', '回宿舍', '宿舍']],
  ['dorm_common', ['宿舍公共区', '宿舍大厅']],
  ['outing_shopping_street', ['拱廊商店街', '商店街']],
  ['outing_producer_home', ['制作人公寓', '制作人的家', '公寓', '我家', '回家']],
  ['outing_karaoke', ['卡拉OK', 'ktv', 'KTV', '去唱歌']],
  ['outing_flagship', ['服饰店', '服装店', '买衣服']],
  ['outing_convenience', ['便利店']],
  ['outing_anime', ['动漫店', '周边店', '手办店']],
  ['outing_cardshop', ['初星牌店', '牌店', '卡牌店']],
  ['outing_arcade', ['电玩城', '游戏厅', '街机厅']],
  ['outing_sweets', ['甜品店', '蛋糕店', '吃甜品']],
  ['outing_burger', ['汉堡店', '快餐店']],
  ['outing_maid', ['女仆咖啡', '女仆店']],
  ['outing_cinema', ['电影院', '看电影']],
  ['outing_hotspring', ['初星温泉', '温泉', '泡温泉']],
  ['outing_park', ['近郊公园', '公园']],
  ['outing_river', ['河原', '河边', '河堤']],
  ['outing_station', ['天川站', '车站', '电车站']],
  ['outing_busstop', ['学园前', '公交站']],
  ['outing_kcna_home', ['仓本家别墅', '仓本家', '千奈家', '别墅']],
  ['outing_residential', ['住宅街']],
  ['outing_street', ['市街', '市中心']],
  ['toschool', ['上学路', '学园正门', '校门口', '正门']],
  ['home_classroom', ['制作人科教室', '制作人教室']],
  ['idol_classroom', ['偶像科教室', '学园教室']],
]);

const AMBIGUOUS_AREA_ALIASES = Object.freeze([
  { seedLocationId: 'outing_mall', areaLabel: '商场', keywords: ['商场', '逛商场', '购物中心', '逛街买东西'] },
  { seedLocationId: 'school_entrance_hall', areaLabel: '特殊教室', keywords: ['特殊教室', '练习室'] },
  { seedLocationId: 'outing_themepark', areaLabel: '游乐园', keywords: ['游乐园', '主题公园'] },
  { seedLocationId: 'club_building', areaLabel: '部室栋', keywords: ['部室栋'] },
]);

/**
 * Resolve a natural-language destination or locationId into:
 * - { kind: 'exact', locationId, label }
 * - { kind: 'ambiguous', areaLabel, candidates: [{ locationId, label }] }
 * - { kind: 'none' }
 */
export function resolveLocationIntent(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return { kind: 'none' };

  const exactById = canonicalSandboxLocationId(text);
  if (KNOWN_LOCATION_IDS.has(exactById)) {
    const loc = getSandboxLocation(exactById);
    return { kind: 'exact', locationId: loc.id, label: loc.label };
  }

  for (const [locId, aliases] of NATURAL_LOCATION_ALIASES) {
    if (aliases.some((alias) => text.includes(alias))) {
      const loc = getSandboxLocation(locId);
      return { kind: 'exact', locationId: loc.id, label: loc.label };
    }
  }

  for (const areaRule of AMBIGUOUS_AREA_ALIASES) {
    if (areaRule.keywords.some((kw) => text.includes(kw))) {
      const area = locationAreaFor(areaRule.seedLocationId);
      const places = locationAreaPlaces(area);
      if (places.length > 1) {
        return {
          kind: 'ambiguous',
          areaLabel: area?.label || areaRule.areaLabel,
          candidates: places.map((p) => ({ locationId: p.locationId, label: p.label })),
        };
      }
      const loc = getSandboxLocation(areaRule.seedLocationId);
      return { kind: 'exact', locationId: loc.id, label: loc.label };
    }
  }

  for (const loc of SANDBOX_LOCATIONS) {
    if (loc.label && text.includes(loc.label)) {
      return { kind: 'exact', locationId: loc.id, label: loc.label };
    }
  }

  return { kind: 'none' };
}

const MOVE_VERB_RE = /去|前往|逛|换个地方|走吧|一起去|回|到|顺路|移步|带你去|跟我来|动身|出发|离开|转场|找.*去/;

/**
 * On-demand zero-bloat pre-check: returns '' on normal turns (0 extra tokens).
 * Only when the player's input contains movement intent + a recognizable destination,
 * injects ONLY the 1..5 matching locationId + background pairs for this single turn.
 */
export function detectPlayerMoveHint(playerText, state) {
  const text = String(playerText || '').trim();
  if (!text || !MOVE_VERB_RE.test(text)) return '';
  const intent = resolveLocationIntent(text);
  if (intent.kind === 'none') return '';

  const curId = canonicalFreeLocationId(state?.currentLocationId);
  const clock = state?.clockMinutes ?? 8 * 60;
  let targets = [];
  if (intent.kind === 'exact') {
    if (intent.locationId === curId) return '';
    targets = [{ locationId: intent.locationId, label: intent.label }];
  } else if (intent.kind === 'ambiguous') {
    targets = intent.candidates.filter((c) => c.locationId !== curId).slice(0, 5);
  }
  if (!targets.length) return '';

  const lines = [
    '【本轮对话移动候选（按需注入，仅本轮有效）】',
    '若本轮对话中双方决定立刻动身前往以下地点，请直接在同一轮里完成两段连续转场：先用当前背景写 1~2 个 <beat> 出发/告别，再立刻切换为下方目标 background 写 3~5 个 <beat> 抵达新地点后的现场画面与对话，并在 <world_delta> 里写 "move_with": "目标locationId"（同行者同步写 "companion_join"）。',
  ];
  for (const t of targets) {
    const loc = getSandboxLocation(t.locationId);
    const bg = sandboxLocationBackground(loc, clock);
    lines.push(`- ${t.label}｜locationId: ${loc.id}｜background: ${bg}`);
  }
  return lines.join('\n');
}

export function clampMinutes(minutes, fallback = 8 * 60) {
  const num = Number(minutes);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(6 * 60, Math.min(23 * 60 + 45, Math.round(num)));
}

export function parseClockText(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return clampMinutes(value);
  const match = String(value ?? '').trim().match(/^(\d{1,2})\s*[:：]\s*(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return clampMinutes(h * 60 + m);
}

export function formatFreeClock(minutes) {
  const val = clampMinutes(minutes);
  const h = Math.floor(val / 60);
  const m = val % 60;
  const period = h < 11 ? '上午' : h < 14 ? '午间' : h < 18 ? '下午' : '晚上';
  return `${period} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function weekdayForDay(day = 1) {
  const d = Math.max(1, Math.round(Number(day) || 1));
  const idx = (d - 1) % 7;
  return { index: idx, label: WEEKDAYS[idx], isWeekend: idx >= 5 };
}

export function weatherForDay(day = 1) {
  const d = Math.max(1, Math.round(Number(day) || 1));
  // Deterministic mild distribution: mostly sunny/cloudy, occasional rainy day.
  const bucket = (d * 7 + 3) % 10;
  if (bucket <= 5) return WEATHERS[0];
  if (bucket <= 8) return WEATHERS[1];
  return WEATHERS[2];
}

export function relationTierFor(entry = {}) {
  if (entry.cohabiting) return RELATION_TIERS.cohabiting;
  if (entry.isLover) return RELATION_TIERS.lover;
  const aff = Math.max(0, Math.min(100, Number(entry.affection) || 0));
  if (aff >= 70) return RELATION_TIERS.crush;
  if (aff >= 45) return RELATION_TIERS.close;
  if (aff >= 20) return RELATION_TIERS.acquainted;
  return RELATION_TIERS.stranger;
}

export function canInviteToApartment(entry = {}) {
  const tier = relationTierFor(entry).id;
  return tier === 'close' || tier === 'crush' || tier === 'lover' || tier === 'cohabiting';
}

export function canConfessTo(entry = {}) {
  if (!entry || entry.isLover || entry.cohabiting) return false;
  return (Number(entry.affection) || 0) >= 70;
}

export function canStartCohabitation(entry = {}) {
  return Boolean(entry && entry.isLover && !entry.cohabiting && (Number(entry.affection) || 0) >= 80);
}

export const FIRST_LIVE_THRESHOLDS = Object.freeze({
  totalStats: 240,
  minBondEpisodes: 1,
});

export function evaluateFirstLiveReadiness(entry = {}) {
  if (!entry || !entry.isProduced) {
    return { ready: false, cleared: false, reason: '尚未签为正式担当', totalStats: 0, targetStats: FIRST_LIVE_THRESHOLDS.totalStats };
  }
  const totalStats = (Number(entry.stats?.Vo) || 0) + (Number(entry.stats?.Da) || 0) + (Number(entry.stats?.Vi) || 0);
  const statOk = totalStats >= FIRST_LIVE_THRESHOLDS.totalStats;
  const bondOk = (entry.bondSeen?.length || 0) >= FIRST_LIVE_THRESHOLDS.minBondEpisodes;
  const song = normalizeFreeSong(entry.song);
  const songOk = songReady(song);
  const ready = statOk && bondOk && songOk;
  const missing = [];
  if (!statOk) missing.push(`三维总计需达 ${FIRST_LIVE_THRESHOLDS.totalStats}（当前 ${totalStats}）`);
  if (!bondOk) missing.push('需先看完第一话羁绊剧情');
  if (!songOk) missing.push(song.stage === 'practice' ? `主打歌还没练到完美（${song.mastery}%）` : '主打歌还没做好（写歌 → Demo → 练习）');
  return {
    ready,
    cleared: Boolean(entry.firstLiveCleared),
    totalStats,
    targetStats: FIRST_LIVE_THRESHOLDS.totalStats,
    statOk,
    bondOk,
    songOk,
    songMastery: song.mastery,
    reason: ready ? '已达到初 Live 登台门槛！' : missing.join('；'),
  };
}

export function markFirstLiveCleared(state, idolId, { costumeItem = null, result = null } = {}) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!id || !entry || !entry.isProduced) return state;
  const evalResult = result || evaluateFirstLiveResult(entry, {
    costumeItem,
    bondBonus: freeBondPerkValue(entry, 'debut'),
  });
  const rewards = evalResult?.rewards || { coins: 800, affection: 15, bond: 15 };
  const hooks = entry.memoryHooks || [];
  const hook = `携手完成了初次公演《${signatureSongTitle(id)}》（评价：${evalResult.rankLabel}），穿着${evalResult.costumeName}第一次站上正式舞台！`;
  const debutResult = {
    rank: evalResult.rank,
    rankLabel: evalResult.rankLabel,
    summary: evalResult.summary,
    score: evalResult.score,
    statTotal: evalResult.statTotal,
    best: evalResult.best,
    bestLabel: evalResult.bestLabel,
    weak: evalResult.weak,
    weakLabel: evalResult.weakLabel,
    rehearsed: evalResult.rehearsed,
    costumeId: evalResult.costumeId,
    costumeName: evalResult.costumeName,
    isStageCostume: evalResult.isStageCostume,
    day: Math.max(1, Number(state.day) || 1),
  };
  let next = {
    ...state,
    coins: (Number(state.coins) || 0) + (Number(rewards.coins) || 800),
    roster: {
      ...state.roster,
      [id]: {
        ...entry,
        firstLiveCleared: true,
        debutResult,
        song: recordSongScene(entry.song, 'debut', { day: state.day }),
        memoryHooks: hooks.includes(hook) ? hooks : [...hooks, hook].slice(-12),
      },
    },
  };
  next = applyAffectionChange(next, id, Number(rewards.affection) || 15);
  next = applyBondChange(next, id, Number(rewards.bond) || 15, { bypassCap: true });
  return next;
}

/** 主打歌：做 Demo（制作人自己做，不用她在场）。 */
export function produceSongDemo(state, idolId, choice = {}) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!entry?.isProduced) return { ok: false, reason: '只能给担当做主打歌', state };
  const coins = Number(state.coins) || 0;
  if (coins < SONG_DEMO_COST.coins) return { ok: false, reason: `初星币不足（Demo 需要 ${SONG_DEMO_COST.coins}）`, state };
  const made = makeSongDemo(entry.song, { ...choice, day: state.day });
  if (!made.ok) return { ok: false, reason: made.reason, state };
  const next = advanceFreeMinutes({
    ...state,
    coins: coins - SONG_DEMO_COST.coins,
    roster: { ...state.roster, [id]: { ...entry, song: made.song } },
  }, SONG_DEMO_COST.minutes);
  return { ok: true, state: next, summary: `《${signatureSongTitle(id)}》的 Demo 做好了（耗时 ${SONG_DEMO_COST.minutes} 分钟，初星币 -${SONG_DEMO_COST.coins}）。` };
}

/** 初次公演筹备到哪一步了。presentIdolIds 是现在和制作人在一起的人。 */
export function firstLivePlanStatus(state, idolId, { presentIdolIds = [] } = {}) {
  const entry = state.roster?.[canonicalFreeIdolId(idolId)];
  return debutStatus(entry, {
    day: Math.max(1, Number(state.day) || 1),
    clockMinutes: clampMinutes(state.clockMinutes),
    locationId: state.currentLocationId,
    present: presentIdolIds.includes(entry?.idolId),
    eligible: evaluateFirstLiveReadiness(entry).ready,
  });
}

function withDebutPlan(state, entry, plan) {
  return { ...state, roster: { ...state.roster, [entry.idolId]: { ...entry, debutPlan: normalizeDebutPlan(plan) } } };
}

/** 递交公演申请：在制作人科教室，选一个公演主题。 */
export function applyForFirstLive(state, idolId, themeId) {
  const entry = state.roster?.[canonicalFreeIdolId(idolId)];
  if (firstLivePlanStatus(state, idolId).step !== 'apply') return { ok: false, reason: '现在还不能递交公演申请', state };
  if (state.currentLocationId !== DEBUT_APPLY_LOCATION) return { ok: false, reason: '公演申请要在制作人科教室交给亚纱里老师', state };
  if (!debutTheme(themeId)) return { ok: false, reason: '先选一个公演主题', state };
  return { ok: true, state: advanceFreeMinutes(withDebutPlan(state, entry, { stage: 'applied', theme: themeId }), 20) };
}

/** 别的担当已经订走的「日:场次」。 */
export function takenFirstLiveSlots(state, exceptIdolId = '') {
  return new Set(Object.values(state.roster || {})
    .filter((entry) => entry.isProduced && !entry.firstLiveCleared && entry.idolId !== exceptIdolId)
    .map((entry) => normalizeDebutPlan(entry.debutPlan))
    .filter((plan) => plan.stage === 'booked')
    .map((plan) => `${plan.day}:${plan.slot}`));
}

/** 订档期（在大堂，付场地费），或者改期（哪里都行，付改期费；彩排过的不用重来）。 */
export function bookFirstLive(state, idolId, { day, slot } = {}) {
  const entry = state.roster?.[canonicalFreeIdolId(idolId)];
  const status = firstLivePlanStatus(state, idolId);
  const first = status.step === 'book';
  if (!first && !['missed', 'rehearse', 'wait'].includes(status.step)) return { ok: false, reason: '现在不能订公演档期', state };
  if (first && !DEBUT_HALL_LOCATIONS.includes(state.currentLocationId)) return { ok: false, reason: '第一次订档期要去大堂办', state };
  const wanted = Math.round(Number(day));
  if (!debutBookingDays(state.day).includes(wanted) || !debutSlot(slot)) return { ok: false, reason: '只能订 2～5 天后的场次', state };
  if (takenFirstLiveSlots(state, entry.idolId).has(`${wanted}:${slot}`)) return { ok: false, reason: '这一场已经被你的另一位担当订走了', state };
  if (!first && status.plan.day === wanted && status.plan.slot === slot) return { ok: false, reason: '这就是现在订的那一场', state };
  const fee = first ? DEBUT_VENUE_FEE : DEBUT_REBOOK_FEE;
  const coins = Number(state.coins) || 0;
  if (coins < fee) return { ok: false, reason: `初星币不足（需要 ${fee}，现在有 ${coins}）。可以用手机里的「初星兼职」赚一些`, state };
  const plan = { ...status.plan, stage: 'booked', day: wanted, slot };
  const next = withDebutPlan({ ...state, coins: coins - fee }, entry, plan);
  return { ok: true, fee, rebooked: !first, state: first ? advanceFreeMinutes(next, 30) : next, summary: `${entry.short || entry.name}的初次公演定在${debutDateLabel(plan)}（${first ? '场地费' : '改期费'} -${fee} 币）。` };
}

/** 选定初次公演的演出服（可在订档期后随时定下，也可在后台登台前更换）。 */
export function setFirstLiveCostume(state, idolId, item) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!entry?.isProduced || entry.firstLiveCleared) return { ok: false, reason: '当前无法设置演出服', state };
  const plan = normalizeDebutPlan(entry.debutPlan);
  if (plan.stage !== 'booked') return { ok: false, reason: '请先订好公演档期再选定演出服', state };
  if (!item || item.category !== 'outfit') return { ok: false, reason: '无效的服装', state };
  const wardrobe = normalizeWardrobe(state?.wardrobe);
  if (!item.owned && !wardrobe.owned[item.id]) return { ok: false, reason: '还没有购买这件演出服，请先去商店购买', state };
  let next = withDebutPlan(state, entry, { ...plan, costumeId: item.id, costumeName: item.name || item.id });
  const equipped = equipFreeOutfit(next, id, item);
  if (equipped.ok) next = equipped.state;
  return {
    ok: true,
    state: next,
    summary: `已将${entry.short || entry.name}的初公演演出服定为「${item.name}」并换上。`,
  };
}

/** 现在能不能彩排。剧情写成之后再用 finishFirstLiveRehearsal 记账。 */
export function canRehearseFirstLive(state, idolId, { presentIdolIds = [] } = {}) {
  const entry = state.roster?.[canonicalFreeIdolId(idolId)];
  const status = firstLivePlanStatus(state, idolId, { presentIdolIds });
  if (status.step !== 'rehearse') return { ok: false, reason: '现在不用彩排' };
  if (!DEBUT_REHEARSAL_LOCATIONS.includes(state.currentLocationId)) return { ok: false, reason: '彩排要在大堂里面（后台或候场室）' };
  if (!presentIdolIds.includes(entry.idolId)) return { ok: false, reason: `${entry.short || entry.name}不在这里` };
  if ((Number(state.energy) || 0) < DEBUT_REHEARSAL_COST.energy) return { ok: false, reason: `体力不足（彩排需要 ${DEBUT_REHEARSAL_COST.energy} 点）` };
  return { ok: true, reason: '' };
}

export function finishFirstLiveRehearsal(state, idolId) {
  const entry = state.roster?.[canonicalFreeIdolId(idolId)];
  const plan = normalizeDebutPlan(entry?.debutPlan);
  if (plan.stage !== 'booked' || plan.rehearsed) return state;
  const next = withDebutPlan({ ...state, energy: Math.max(0, (Number(state.energy) || 0) - DEBUT_REHEARSAL_COST.energy) }, entry, { ...plan, rehearsed: true });
  return advanceFreeMinutes(applyAffectionChange(next, entry.idolId, 3), DEBUT_REHEARSAL_COST.minutes);
}

/** 演完之后的时刻：开场一小时后（已经更晚就不变）。 */
export function clockAfterFirstLive(state, idolId) {
  const plan = normalizeDebutPlan(state.roster?.[canonicalFreeIdolId(idolId)]?.debutPlan);
  const slot = debutSlot(plan.slot);
  const now = clampMinutes(state.clockMinutes);
  return slot && plan.day === state.day ? Math.max(now, slot.start + DEBUT_LATE_MINUTES) : now;
}

/** 主打歌：在课程教室和她一起练一次。 */
export function practiceSignatureSong(state, idolId, { presentIdolIds = [] } = {}) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!entry?.isProduced) return { ok: false, reason: '只能和担当练主打歌', state };
  if (!SONG_PRACTICE_LOCATIONS.includes(state.currentLocationId)) return { ok: false, reason: '主打歌要在声乐、舞蹈、表现力或综合训练教室练', state };
  if (!presentIdolIds.includes(id)) return { ok: false, reason: `${entry.short || entry.name}不在这里`, state };
  const energy = Number(state.energy) || 0;
  if (energy < SONG_PRACTICE_COST.energy) return { ok: false, reason: `体力不足（需要至少 ${SONG_PRACTICE_COST.energy} 点体力）`, state };
  const res = applySongPractice(entry, freeBondPerkValue(entry, 'debut'));
  if (!res.ok) return { ok: false, reason: res.reason, state, milestone: res.milestone };
  let next = advanceFreeMinutes({
    ...state,
    energy: Math.max(0, energy - SONG_PRACTICE_COST.energy),
    roster: { ...state.roster, [id]: { ...entry, song: res.song } },
  }, SONG_PRACTICE_COST.minutes);
  next = applyBondChange(next, id, 2);
  const title = signatureSongTitle(id);
  const tail = res.milestone ? `，到了 ${res.milestone}% 的节点：先看完这段练习剧情再继续` : '';
  return {
    ok: true,
    state: next,
    milestone: res.milestone,
    summary: `和${entry.short || entry.name}练了《${title}》（进度 +${res.gain}% → ${res.song.mastery}%，耗时 ${SONG_PRACTICE_COST.minutes} 分钟，体力 -${SONG_PRACTICE_COST.energy}${tail}）。`,
  };
}

/**
 * Confession attempt: respects monogamy vs poly romanceMode, affection >= 70
 * threshold, and records lover state + memory hook on success.
 */
export function attemptConfession(state, idolId) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!id || !entry) return { ok: false, outcome: 'invalid', reason: '角色不存在', state };
  if (entry.isLover || entry.cohabiting) {
    return { ok: false, outcome: 'already_lover', reason: `${entry.name}已经是你的恋人了。`, state };
  }
  const existingLover = Object.values(state.roster || {}).find((r) => (r.isLover || r.cohabiting) && r.idolId !== id);
  if (state.settings?.romanceMode !== 'poly' && existingLover) {
    return {
      ok: false,
      outcome: 'monogamy_locked',
      reason: `当前为纯爱单线模式，你已经与${existingLover.name}确立了恋人关系。`,
      state,
    };
  }
  if ((Number(entry.affection) || 0) < 70) {
    return {
      ok: true,
      outcome: 'deferred',
      reason: `${entry.name}还有些害羞和犹豫（需好感 ≥ 70，当前 ${entry.affection}），暂时温柔地缓了缓。`,
      state,
    };
  }
  const hooks = entry.memoryHooks || [];
  const hook = `在真挚的告白后正式成为了恋人`;
  const tags = entry.relationTags || [];
  const next = {
    ...state,
    roster: {
      ...state.roster,
      [id]: {
        ...entry,
        isLover: true,
        unlockedCap: 100,
        affection: Math.max(Number(entry.affection) || 0, 80),
        relationTags: tags.includes('恋人') ? tags : [...tags, '恋人'].slice(-8),
        memoryHooks: hooks.includes(hook) ? hooks : [...hooks, hook].slice(-12),
      },
    },
  };
  return { ok: true, outcome: 'accepted', reason: `告白成功！你与${entry.name}正式成为恋人！`, state: next };
}

export function enableCohabitation(state, idolId) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!id || !entry || !entry.isLover) return state;
  const hooks = entry.memoryHooks || [];
  const hook = '搬进了制作人的公寓，正式开始同居生活';
  return {
    ...state,
    roster: {
      ...state.roster,
      [id]: {
        ...entry,
        cohabiting: true,
        memoryHooks: hooks.includes(hook) ? hooks : [...hooks, hook].slice(-12),
      },
    },
  };
}

/**
 * Location-based lightweight energy / economy / training loop.
 * kind: 'train_Vo' | 'train_Da' | 'train_Vi' | 'rest_meal' | 'part_time'
 */
export function performLocationActivity(state, kind, { presentIdolIds = [] } = {}) {
  const energy = Number(state.energy) || 0;
  const coins = Number(state.coins) || 0;
  if (kind === 'rest_meal') {
    const cost = 150;
    if (coins < cost) return { ok: false, reason: `初星币不足（需要 ${cost}）`, state };
    // 羁绊帮助「学会休息」：任一担当解锁了，休息多回复一点。
    const restBonus = Math.max(0, ...Object.values(state.roster || {}).map((entry) => (entry?.isProduced ? freeBondPerkValue(entry, 'rest') : 0)));
    const gain = 35 + restBonus;
    const next = advanceFreeMinutes({
      ...state,
      coins: coins - cost,
      energy: Math.min(state.maxEnergy || 100, energy + gain),
    }, 30);
    return { ok: true, summary: `吃了一顿暖乎乎的餐点并小憩片刻（耗时 30 分钟，体力 +${gain}，初星币 -150）。`, state: next };
  }
  if (kind === 'part_time') {
    if (energy < 25) return { ok: false, reason: '体力不足（需要至少 25 点体力）', state };
    const next = advanceFreeMinutes({
      ...state,
      energy: Math.max(0, energy - 25),
      coins: coins + 400,
    }, 60);
    return { ok: true, summary: '完成了一小时兼职/校内协助（耗时 60 分钟，体力 -25，初星币 +400）。', state: next };
  }
  if (kind === 'train_Vo' || kind === 'train_Da' || kind === 'train_Vi') {
    const statKey = kind.slice(6);
    const { statBonus: manualBonus, energyDiscount } = trainingBonusFromShop(state.shop, statKey);
    const energyCost = Math.max(10, 25 - energyDiscount);
    if (energy < energyCost) return { ok: false, reason: `体力不足（需要至少 ${energyCost} 点体力，可喝体力药或去食堂/咖啡馆休息）`, state };
    const targets = new Set([
      ...presentIdolIds,
      ...(state.companions || []).map((c) => c.idolId),
    ]);
    const nextRoster = { ...state.roster };
    const trainedNames = [];
    const trainedIds = [];
    const baseGain = 18 + manualBonus;
    for (const id of targets) {
      const e = nextRoster[id];
      if (!e || !e.isProduced) continue;
      const gain = baseGain + freeBondPerkValue(e, 'tier');
      nextRoster[id] = {
        ...e,
        stats: { ...e.stats, [statKey]: (Number(e.stats?.[statKey]) || 0) + gain },
      };
      trainedNames.push(gain > baseGain ? `${e.short}（+${gain}）` : e.short);
      trainedIds.push(id);
    }
    if (!trainedNames.length) {
      return { ok: false, reason: '需要至少 1 位正式担当在场或同行才能进行实地特训。', state };
    }
    let next = advanceFreeMinutes({
      ...state,
      energy: Math.max(0, energy - energyCost),
      roster: nextRoster,
    }, 45);
    for (const id of trainedIds) {
      next = applyBondChange(next, id, 4);
    }
    const manualHint = manualBonus > 0 ? `（含秘籍 +${manualBonus}）` : '';
    return {
      ok: true,
      summary: `与 ${trainedNames.join('、')} 完成了 45 分钟实地特训（${statKey} +${baseGain}${manualHint}，羁绊 +4，体力 -${energyCost}）。`,
      state: next,
      statKey,
      trainedIds,
    };
  }
  return { ok: false, reason: '未知行动类型', state };
}

export function createRosterEntry(idol, overrides = {}) {
  const base = {
    idolId: idol.id,
    name: idol.name,
    short: idol.short,
    met: false,
    isProduced: false,
    affection: 0,
    bond: 0,
    bondCap: 20, // next bond episode's threshold (sandbox-free-bond.js): 20 -> 40 -> 60 -> 80 -> 100
    unlockedCap: 20, // legacy alias kept in sync with bondCap
    bondSeen: [], // bond episodes watched (rank ids from sandbox-bond-catalog.js)
    bondLog: [], // { id, day, title, memory } per watched episode
    song: normalizeFreeSong(), // signature song (sandbox-free-song.js)
    debutPlan: normalizeDebutPlan(), // first Live preparation (sandbox-free-debut.js)
    isLover: false,
    cohabiting: false,
    relationTags: [],
    stats: { Vo: 30, Da: 30, Vi: 30 },
    firstLiveCleared: false,
    debutResult: null,
    memoryHooks: [],
    lastMetDay: 0,
  };
  return { ...base, ...overrides, stats: { ...base.stats, ...(overrides.stats || {}) } };
}

export function normalizeProducerProfile(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    name: String(src.name || '').trim().slice(0, 32),
    bio: String(src.bio || '').trim().slice(0, 1200),
  };
}

export function updateProducerProfile(state, patch = {}) {
  if (!state) return state;
  const cur = normalizeProducerProfile(state.producerProfile);
  const nextProfile = normalizeProducerProfile({
    name: patch.name !== undefined ? patch.name : cur.name,
    bio: patch.bio !== undefined ? patch.bio : cur.bio,
  });
  return { ...state, producerProfile: nextProfile };
}

export function createFreeSandboxState({
  startMode = 'encounter',
  initialIdolId = '',
  romanceMode = 'monogamy',
} = {}) {
  const pickedId = startMode === 'picked' ? canonicalFreeIdolId(initialIdolId || 'fktn') : '';
  const roster = {};
  for (const idol of FREE_SANDBOX_CAST) {
    const isInitial = Boolean(pickedId && idol.id === pickedId);
    roster[idol.id] = createRosterEntry(idol, isInitial ? {
      met: true,
      isProduced: true,
      affection: 10,
      bond: 10,
      lastMetDay: 1,
    } : {});
  }
  const startLocationId = pickedId ? 'home_classroom' : DEFAULT_START_LOCATION_ID;
  const companions = pickedId
    ? [{ idolId: pickedId, purpose: '作为担当一起开始学园日常', sinceMinutes: 8 * 60 }]
    : [];
  return {
    version: FREE_SANDBOX_VERSION,
    mode: 'free_sandbox',
    started: Boolean(startMode === 'encounter' || pickedId),
    settings: {
      startMode: pickedId ? 'picked' : 'encounter',
      romanceMode: romanceMode === 'poly' ? 'poly' : 'monogamy',
    },
    day: 1,
    clockMinutes: 8 * 60,
    weather: weatherForDay(1).id,
    currentLocationId: startLocationId,
    energy: 100,
    maxEnergy: 100,
    coins: 1200,
    roster,
    companions,
    worldOverrides: {
      stays: {},
      schedules: [],
    },
    quests: [],
    keyItems: [],
    logs: [],
    // Opening scene and starter checklist (sandbox-free-guide.js).
    guide: { introSeen: false, done: [], dismissed: false, rewarded: false },
    // Phone (sandbox-phone.js normalizes the LINE part) and the 初星圈 posts already seen.
    phone: null,
    snsSeen: [],
    // 初星圈 clue posts the producer has recorded: they stay in the feed afterwards.
    snsArchive: [],
    // 初星兼职 shifts worked: { jobId, day, coins, note }. Also counts toward unlocking 神秘打工.
    partTimeRecords: [],
    // A VA-11 HALL-A shift the producer stepped out of: { day, snapshot } (see resumableVa11Shift).
    va11Shift: null,
    // 初星速达 rider mini-program (sandbox-rider-core.js): registration, stats, accepted orders.
    rider: null,
    suggestedActions: [],
    producerProfile: normalizeProducerProfile(),
    storyMemory: {
      summaries: [],
      recentTurns: [],
      totalTurns: 0,
    },
    relations: createInitialRelations(),
    dailyRelationNews: [],
    wardrobe: {
      owned: {},
      wearing: {},
      worn: [],
    },
    shop: normalizeShopState(null, 1),
    tcg: normalizeTcgState(null),
    photoPosts: [],
  };
}

const GUIDE_KEYS = new Set(['profile', 'api', 'move', 'talk', 'roster', 'bond', 'sleep']);

/** Saves from before the guide existed count as veterans: no opening, no checklist. */
function normalizeGuide(raw) {
  if (!raw || typeof raw !== 'object') return { introSeen: true, done: [], dismissed: true, rewarded: false };
  return {
    introSeen: Boolean(raw.introSeen),
    done: Array.isArray(raw.done) ? [...new Set(raw.done.map(String).filter((key) => GUIDE_KEYS.has(key)))] : [],
    dismissed: Boolean(raw.dismissed),
    rewarded: Boolean(raw.rewarded),
  };
}

export const STORY_MEMORY_WINDOW = 10;

function normalizeWardrobe(raw) {
  if (!raw || typeof raw !== 'object') return { owned: {}, wearing: {}, worn: [] };
  const owned = {};
  if (raw.owned && typeof raw.owned === 'object') {
    for (const [id, val] of Object.entries(raw.owned)) {
      if (id && val) owned[String(id)] = true;
    }
  }
  const wearing = {};
  if (raw.wearing && typeof raw.wearing === 'object') {
    for (const [idolName, itemId] of Object.entries(raw.wearing)) {
      if (idolName && itemId) wearing[String(idolName)] = String(itemId);
    }
  }
  const worn = Array.isArray(raw.worn) ? [...new Set(raw.worn.map(String).filter(Boolean))] : [];
  return { owned, wearing, worn };
}

export function buyFreeOutfit(state, item) {
  if (!item || item.category !== 'outfit') return { ok: false, reason: '无效的服装商品。', state };
  const wardrobe = normalizeWardrobe(state?.wardrobe);
  if (item.owned || wardrobe.owned[item.id]) return { ok: false, reason: '已经拥有这件服装了。', state };
  const price = Math.max(0, Math.round(Number(item.price) || 0));
  const coins = Math.max(0, Math.round(Number(state?.coins) || 0));
  if (coins < price) return { ok: false, reason: `初星币不够（还差 ${price - coins} 币）。`, state };
  return {
    ok: true,
    reason: '',
    state: {
      ...state,
      coins: coins - price,
      wardrobe: {
        ...wardrobe,
        owned: { ...wardrobe.owned, [item.id]: true },
      },
    },
  };
}

export function equipFreeOutfit(state, idolNameOrId, item) {
  if (!item || item.category !== 'outfit') return { ok: false, reason: '无效的服装商品。', state };
  const idolId = canonicalFreeIdolId(idolNameOrId);
  const idolName = idolId ? (idolInfoById(idolId)?.name || idolNameOrId) : String(idolNameOrId || '').trim();
  if (!idolName) return { ok: false, reason: '未指定偶像。', state };
  const wardrobe = normalizeWardrobe(state?.wardrobe);
  if (!item.owned && !wardrobe.owned[item.id]) return { ok: false, reason: '还没有购买这件服装。', state };

  const firstWear = !item.owned && !wardrobe.worn.includes(item.id);
  const nextWorn = firstWear ? [...wardrobe.worn, item.id] : wardrobe.worn;
  let next = {
    ...state,
    wardrobe: {
      ...wardrobe,
      wearing: { ...wardrobe.wearing, [idolName]: item.id },
      worn: nextWorn,
    },
  };
  let affectionGain = 0;
  if (firstWear && idolId) {
    const before = next.roster?.[idolId]?.affection ?? 0;
    next = applyAffectionChange(next, idolId, 8);
    affectionGain = (next.roster?.[idolId]?.affection ?? before) - before;
  }
  return { ok: true, firstWear, affectionGain, idolName, state: next };
}

function normalizeStoryMemory(raw) {
  if (!raw || typeof raw !== 'object') return { summaries: [], recentTurns: [], totalTurns: 0 };
  const summaries = Array.isArray(raw.summaries)
    ? raw.summaries
      .filter((s) => s && typeof s === 'object' && String(s.text || '').trim())
      .map((s) => ({
        range: String(s.range || '').trim().slice(0, 32),
        day: Math.max(1, Math.round(Number(s.day) || 1)),
        text: String(s.text || '').trim().slice(0, 1200),
      }))
      .slice(-20)
    : [];
  const recentTurns = Array.isArray(raw.recentTurns)
    ? raw.recentTurns
      .filter((t) => t && typeof t === 'object' && String(t.text || '').trim())
      .map((t) => ({
        index: Math.max(1, Math.round(Number(t.index) || 1)),
        day: Math.max(1, Math.round(Number(t.day) || 1)),
        clock: String(t.clock || '').trim().slice(0, 24),
        location: String(t.location || '').trim().slice(0, 32),
        kind: String(t.kind || 'chat').trim().slice(0, 20),
        playerText: String(t.playerText || '').trim().slice(0, 400),
        text: String(t.text || '').trim().slice(0, 4000),
      }))
      .slice(-20)
    : [];
  const maxIdx = recentTurns.reduce((m, t) => Math.max(m, t.index), 0);
  const totalTurns = Math.max(maxIdx, Math.round(Number(raw.totalTurns) || 0));
  return { summaries, recentTurns, totalTurns };
}

/** Extract clean full dialogue transcript from a raw Beat reply (preserving every line without XML bloat). */
export function extractBeatTranscript(rawText) {
  const cleaned = stripWorldDelta(rawText)
    .replace(/<(?:choice|options)\b[^>]*>[\s\S]*?<\/(?:choice|options)>/gi, '')
    .trim();
  const lines = [];
  const beatRe = /<beat\b([^>]*)>([\s\S]*?)<\/beat>/gi;
  let match;
  while ((match = beatRe.exec(cleaned)) !== null) {
    const attrs = match[1] || '';
    const body = match[2] || '';
    const spMatch = attrs.match(/\bspeaker\s*=\s*["']([^"']+)["']/i);
    let speaker = spMatch ? spMatch[1].trim() : '旁白';
    if (speaker === 'producer') speaker = '制作人';
    else if (speaker === 'narrator') speaker = '旁白';
    else {
      const canonical = canonicalFreeIdolId(speaker);
      if (canonical) speaker = idolInfoById(canonical)?.name || speaker;
    }
    const dispMatch = body.match(/<display\b[^>]*>([\s\S]*?)<\/display>/i);
    const spoken = (dispMatch ? dispMatch[1] : body.replace(/<tts\b[^>]*>[\s\S]*?<\/tts>/gi, ''))
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (spoken) lines.push(`${speaker}：${spoken}`);
  }
  if (lines.length) return lines.join('\n').slice(0, 4000);
  return cleaned.replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);
}

export function appendStoryTurn(state, { kind = 'chat', playerText = '', rawReply = '' } = {}) {
  const transcript = extractBeatTranscript(rawReply);
  if (!transcript) return state;
  const mem = normalizeStoryMemory(state.storyMemory);
  const nextIndex = mem.totalTurns + 1;
  const loc = getSandboxLocation(state.currentLocationId);
  const turn = {
    index: nextIndex,
    day: state.day,
    clock: formatFreeClock(state.clockMinutes),
    location: loc?.label || state.currentLocationId,
    kind,
    playerText: String(playerText || '').trim().slice(0, 400),
    text: transcript,
  };
  return {
    ...state,
    storyMemory: {
      summaries: mem.summaries,
      recentTurns: [...mem.recentTurns, turn].slice(-20),
      totalTurns: nextIndex,
    },
  };
}

/** The oldest full batch once the window has overflowed (every STORY_MEMORY_WINDOW turns), or null. */
export function storySummaryBatch(state, { retryAt = 0 } = {}) {
  const mem = normalizeStoryMemory(state?.storyMemory);
  if (mem.recentTurns.length <= STORY_MEMORY_WINDOW || mem.totalTurns < retryAt) return null;
  return mem.recentTurns.slice(0, STORY_MEMORY_WINDOW);
}

export function buildStorySummaryPrompt(turns = []) {
  const list = Array.isArray(turns) ? turns : [];
  if (!list.length) return '';
  const first = list[0]?.index || 1;
  const last = list[list.length - 1]?.index || list.length;
  const body = list.map((t) => [
    `[第${t.index}幕｜第${t.day}日 ${t.clock}｜${t.location}]`,
    t.playerText ? `制作人行动/发言：${t.playerText}` : '',
    t.text,
  ].filter(Boolean).join('\n')).join('\n\n');
  return [
    `请把以下「初星自由沙盒」第 ${first}~${last} 幕的剧情浓缩成一段 150~260 字的中文前情总结。`,
    '必须保留：见过的关键偶像、重要对话与承诺/约定、捡到或交付的关键道具、完成的任务、关系与态度变化；不要写评价或标题，直接输出总结段落。',
    '',
    body,
  ].join('\n');
}

export function commitStorySummary(state, { count = STORY_MEMORY_WINDOW, summaryText = '' } = {}) {
  const text = String(summaryText || '').trim().slice(0, 1200);
  const mem = normalizeStoryMemory(state.storyMemory);
  if (!text || mem.recentTurns.length < count) return state;
  const batch = mem.recentTurns.slice(0, count);
  const first = batch[0]?.index || 1;
  const last = batch[batch.length - 1]?.index || first + count - 1;
  const summary = {
    range: `第${first}~${last}幕`,
    day: batch[batch.length - 1]?.day || state.day,
    text,
  };
  return {
    ...state,
    storyMemory: {
      summaries: [...mem.summaries, summary].slice(-20),
      recentTurns: mem.recentTurns.slice(count),
      totalTurns: mem.totalTurns,
    },
  };
}

function normalizeSnsArchive(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const key = String(item?.key || '').slice(0, 120);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      questId: String(item?.questId || '').slice(0, 80),
      questTitle: String(item?.questTitle || '').slice(0, 60),
      author: String(item?.author || '').slice(0, 40),
      text: String(item?.text || '').slice(0, 400),
      time: String(item?.time || '').slice(0, 16),
      day: Math.max(1, Math.round(Number(item?.day) || 1)),
    });
  }
  return out.slice(-60);
}

/** Record a 初星圈 clue post so it stays in the feed after its quest step advances. */
export function archiveSnsPost(state, post, { time = '' } = {}) {
  if (!state || !post) return state;
  const key = `quest:${post.questId}:${post.stepId || post.id || ''}`;
  const archive = (state.snsArchive || []).filter((item) => item.key !== key);
  archive.push({
    key,
    questId: post.questId,
    questTitle: post.questTitle,
    author: post.author,
    text: post.text,
    time,
    day: state.day,
  });
  return { ...state, snsArchive: normalizeSnsArchive(archive) };
}

const PART_TIME_JOB_IDS = new Set(['fastfood', 'delivery', 'mystery']);

const RIDER_VEHICLES = new Set(['bike', 'scooter']);

function normalizeRiderOrder(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const known = (id) => KNOWN_LOCATION_IDS.has(id);
  if (!known(raw.shopId) || !known(raw.destId)) return null;
  const num = (value, min = 0) => Math.max(min, Math.round(Number(value) || 0));
  return {
    id: String(raw.id).slice(0, 40),
    shopId: raw.shopId,
    destId: raw.destId,
    recipient: String(raw.recipient || '').slice(0, 24),
    idol: Boolean(raw.idol),
    items: String(raw.items || '').slice(0, 40),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String).slice(0, 3) : [],
    fee: num(raw.fee),
    trip: num(raw.trip),
    note: String(raw.note || '').slice(0, 40),
    acceptedAt: num(raw.acceptedAt),
    deadline: num(raw.deadline),
    status: raw.status === 'picked' ? 'picked' : 'accepted',
  };
}

/** Rider registration and progress for the 初星速达 mini-program. null until registered. */
function normalizeRiderState(raw) {
  if (!raw || typeof raw !== 'object' || !raw.registered) return null;
  const num = (value, min = 0) => Math.max(min, Math.round(Number(value) || 0));
  const rating = Number(raw.rating);
  return {
    registered: true,
    name: String(raw.name || '').trim().slice(0, 16) || '新骑手',
    vehicle: RIDER_VEHICLES.has(raw.vehicle) ? raw.vehicle : 'bike',
    registeredDay: num(raw.registeredDay, 1),
    online: Boolean(raw.online),
    rating: Number.isFinite(rating) ? Math.min(5, Math.max(1, Math.round(rating * 100) / 100)) : 5,
    completed: num(raw.completed),
    onTime: num(raw.onTime),
    late: num(raw.late),
    cancelled: num(raw.cancelled),
    earnings: num(raw.earnings),
    // Board orders already taken (or cancelled) in the current board slot, so they don't come back.
    takenSlot: String(raw.takenSlot || ''),
    taken: Array.isArray(raw.taken) ? raw.taken.map(String).slice(-20) : [],
    active: (Array.isArray(raw.active) ? raw.active : []).map(normalizeRiderOrder).filter(Boolean).slice(0, 3),
  };
}

function normalizePartTimeRecords(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && PART_TIME_JOB_IDS.has(item.jobId))
    .map((item) => ({
      jobId: item.jobId,
      day: Math.max(1, Math.round(Number(item.day) || 1)),
      coins: Math.max(0, Math.round(Number(item.coins) || 0)),
      note: String(item.note || '').slice(0, 60),
    }))
    .slice(-40);
}

/** VA-11 night shifts end at 23:45; a shift the player stepped out of can be resumed until then. */
export const VA11_SHIFT_END_MINUTES = 23 * 60 + 45;
const VA11_SNAPSHOT_MAX_CHARS = 80000;

/** The unfinished VA-11 shift ({ day, snapshot }) the frame last reported, or null. */
export function normalizeVa11Shift(raw) {
  if (!raw || typeof raw !== 'object' || !raw.snapshot || typeof raw.snapshot !== 'object') return null;
  const day = Math.max(1, Math.round(Number(raw.day) || 1));
  let size = Infinity;
  try { size = JSON.stringify(raw.snapshot).length; } catch { /* circular or broken */ }
  if (size > VA11_SNAPSHOT_MAX_CHARS) return null;
  return { day, snapshot: raw.snapshot };
}

/** Pending shift that can still be picked up today (same day, before closing time). */
export function resumableVa11Shift(state) {
  const pending = normalizeVa11Shift(state?.va11Shift);
  if (!pending || pending.day !== state.day) return null;
  if ((Number(state.clockMinutes) || 0) >= VA11_SHIFT_END_MINUTES) return null;
  return pending;
}

/**
 * Settle one 初星兼职 shift: pay, stamina and time, plus a record for the app.
 * `coins` is the whole payout (wage + tips); `minutes` is the in-game time the shift took.
 */
export function finishPartTimeShift(state, { jobId, coins = 0, energy = 0, minutes = 60, note = '' } = {}) {
  if (!PART_TIME_JOB_IDS.has(jobId)) return state;
  const pay = Math.max(0, Math.round(Number(coins) || 0));
  const next = advanceFreeMinutes({
    ...state,
    coins: (Number(state.coins) || 0) + pay,
    energy: Math.max(0, (Number(state.energy) || 0) - Math.max(0, Number(energy) || 0)),
  }, Math.max(0, Number(minutes) || 0));
  const records = normalizePartTimeRecords([
    ...(state.partTimeRecords || []),
    { jobId, day: state.day, coins: pay, note },
  ]);
  return { ...next, partTimeRecords: records };
}

export function normalizeFreeSandboxState(raw) {
  if (!raw || typeof raw !== 'object' || raw.mode !== 'free_sandbox') {
    return createFreeSandboxState({ startMode: 'encounter' });
  }
  const base = createFreeSandboxState({
    startMode: raw.settings?.startMode || 'encounter',
    romanceMode: raw.settings?.romanceMode || 'monogamy',
  });
  const day = Math.max(1, Math.round(Number(raw.day) || 1));
  const clockMinutes = clampMinutes(raw.clockMinutes, 8 * 60);
  const roster = {};
  for (const idol of FREE_SANDBOX_CAST) {
    const src = raw.roster?.[idol.id];
    const isProduced = Boolean(src?.isProduced);
    const freeBond = normalizeFreeBond(idol.name, src || {});
    const bondCap = freeBond.bondCap;
    const affection = Math.max(0, Math.min(100, Number(src?.affection) || 0));
    const bond = isProduced
      ? Math.max(0, Math.min(100, Number(src?.bond ?? src?.affection) || 0))
      : 0;
    roster[idol.id] = createRosterEntry(idol, src && typeof src === 'object' ? {
      met: Boolean(src.met),
      isProduced,
      affection,
      bond,
      bondCap,
      unlockedCap: bondCap,
      bondSeen: freeBond.bondSeen,
      bondLog: freeBond.bondLog,
      song: normalizeFreeSong(src.song),
      debutPlan: normalizeDebutPlan(src.debutPlan),
      isLover: Boolean(src.isLover),
      cohabiting: Boolean(src.cohabiting),
      relationTags: Array.isArray(src.relationTags) ? src.relationTags.map((t) => String(t).slice(0, 32)).filter(Boolean).slice(-8) : [],
      stats: {
        Vo: Math.max(0, Math.round(Number(src.stats?.Vo) || 30)),
        Da: Math.max(0, Math.round(Number(src.stats?.Da) || 30)),
        Vi: Math.max(0, Math.round(Number(src.stats?.Vi) || 30)),
      },
      firstLiveCleared: Boolean(src.firstLiveCleared),
      debutResult: src.debutResult && typeof src.debutResult === 'object' ? { ...src.debutResult } : null,
      memoryHooks: Array.isArray(src.memoryHooks) ? src.memoryHooks.map((t) => String(t).slice(0, 60)).filter(Boolean).slice(-12) : [],
      lastMetDay: Math.max(0, Math.round(Number(src.lastMetDay) || 0)),
    } : {});
  }
  const companions = (Array.isArray(raw.companions) ? raw.companions : [])
    .map((item) => {
      const idolId = canonicalFreeIdolId(item?.idolId);
      if (!idolId) return null;
      return {
        idolId,
        purpose: String(item?.purpose || '同行中').slice(0, 60),
        sinceMinutes: clampMinutes(item?.sinceMinutes, clockMinutes),
      };
    })
    .filter(Boolean)
    .slice(0, MAX_COMPANIONS);

  const stays = {};
  if (raw.worldOverrides?.stays && typeof raw.worldOverrides.stays === 'object') {
    for (const [k, stay] of Object.entries(raw.worldOverrides.stays)) {
      const idolId = canonicalFreeIdolId(k);
      const loc = canonicalFreeLocationId(stay?.locationId);
      if (!idolId || !loc) continue;
      stays[idolId] = {
        locationId: loc,
        activity: String(stay?.activity || '在附近停留').slice(0, 80),
        pinned: Boolean(stay?.pinned),
        lastSeenAt: clampMinutes(stay?.lastSeenAt, clockMinutes),
        leaveAfterMins: Math.max(5, Math.min(180, Number(stay?.leaveAfterMins) || 30)),
      };
    }
  }
  const schedules = (Array.isArray(raw.worldOverrides?.schedules) ? raw.worldOverrides.schedules : [])
    .map((item) => {
      const idolId = canonicalFreeIdolId(item?.idolId);
      const locationId = canonicalFreeLocationId(item?.locationId);
      const fromMinutes = parseClockText(item?.fromMinutes);
      const untilMinutes = parseClockText(item?.untilMinutes);
      if (!idolId || !locationId || fromMinutes == null || untilMinutes == null || untilMinutes <= fromMinutes) return null;
      return {
        id: String(item?.id || `ov-${day}-${idolId}-${fromMinutes}`),
        idolId,
        locationId,
        activity: String(item?.activity || '按约定在此活动').slice(0, 80),
        fromMinutes,
        untilMinutes,
        source: String(item?.source || 'dialogue'),
      };
    })
    .filter(Boolean)
    .slice(-32);

  return {
    ...base,
    started: raw.started !== false,
    settings: {
      startMode: raw.settings?.startMode === 'picked' ? 'picked' : 'encounter',
      romanceMode: raw.settings?.romanceMode === 'poly' ? 'poly' : 'monogamy',
    },
    day,
    clockMinutes,
    weather: WEATHERS.some((w) => w.id === raw.weather) ? raw.weather : weatherForDay(day).id,
    currentLocationId: canonicalFreeLocationId(raw.currentLocationId) || DEFAULT_START_LOCATION_ID,
    energy: Math.max(0, Math.min(100, Math.round(Number(raw.energy ?? 100)))),
    maxEnergy: 100,
    coins: Math.max(0, Math.round(Number(raw.coins ?? 1200))),
    roster,
    companions,
    worldOverrides: { stays, schedules },
    quests: Array.isArray(raw.quests) ? raw.quests.slice(0, 40) : [],
    keyItems: Array.isArray(raw.keyItems) ? raw.keyItems.slice(0, 40) : [],
    logs: Array.isArray(raw.logs) ? raw.logs.slice(-60) : [],
    guide: normalizeGuide(raw.guide),
    phone: raw.phone && typeof raw.phone === 'object' ? raw.phone : null,
    snsSeen: Array.isArray(raw.snsSeen) ? [...new Set(raw.snsSeen.map(String))].slice(-80) : [],
    snsArchive: normalizeSnsArchive(raw.snsArchive),
    partTimeRecords: normalizePartTimeRecords(raw.partTimeRecords),
    va11Shift: normalizeVa11Shift(raw.va11Shift),
    rider: normalizeRiderState(raw.rider),
    suggestedActions: Array.isArray(raw.suggestedActions)
      ? raw.suggestedActions.map((item) => String(item || '').trim().slice(0, 80)).filter(Boolean).slice(0, 4)
      : [],
    storyMemory: normalizeStoryMemory(raw.storyMemory),
    producerProfile: normalizeProducerProfile(raw.producerProfile),
    relations: normalizeRelations(raw.relations),
    wardrobe: normalizeWardrobe(raw.wardrobe),
    shop: normalizeShopState(raw.shop, day),
    tcg: normalizeTcgState(raw.tcg),
    photoPosts: normalizePhotoPosts(raw.photoPosts),
    dailyRelationNews: Array.isArray(raw.dailyRelationNews)
      ? raw.dailyRelationNews
        .filter((e) => e && typeof e === 'object' && String(e.text || '').trim())
        .map((e) => ({
          day: Math.max(1, Math.round(Number(e.day) || 1)),
          key: String(e.key || '').trim(),
          pair: Array.isArray(e.pair) ? e.pair.slice(0, 2).map(String) : [],
          dAff: Number(e.dAff) || 0,
          dTen: Number(e.dTen) || 0,
          text: String(e.text || '').trim().slice(0, 120),
        }))
        .slice(0, 12)
      : [],
  };
}

function resolveStorage(storage) {
  if (storage && typeof storage.getItem === 'function') return storage;
  try { return globalThis.localStorage; } catch { return null; }
}

export function readFreeSandboxSave(storage) {
  const adapter = resolveStorage(storage);
  if (!adapter) return null;
  try {
    const text = adapter.getItem(FREE_SANDBOX_STORAGE_KEY);
    if (!text) return null;
    const parsed = JSON.parse(text);
    if (!parsed || parsed.mode !== 'free_sandbox') return null;
    return normalizeFreeSandboxState(parsed);
  } catch {
    return null;
  }
}

export function writeFreeSandboxSave(state, storage) {
  const normalized = normalizeFreeSandboxState(state);
  const adapter = resolveStorage(storage);
  if (adapter) {
    try {
      adapter.setItem(FREE_SANDBOX_STORAGE_KEY, JSON.stringify(normalized));
    } catch { /* ignore quota errors */ }
  }
  return normalized;
}

export function clearFreeSandboxSave(storage) {
  const adapter = resolveStorage(storage);
  if (!adapter) return false;
  try {
    adapter.removeItem(FREE_SANDBOX_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export const FREE_SANDBOX_SLOTS_KEY = 'hatsuTrueFreeSandboxSlotsV1';
export const FREE_SANDBOX_SAVE_SLOT_COUNT = 6;
export const FREE_SANDBOX_EXPORT_FORMAT = 'hatsu-free-sandbox-save';

export function buildFreeSaveMeta(state) {
  const s = normalizeFreeSandboxState(state);
  const loc = getSandboxLocation(s.currentLocationId);
  const wd = weekdayForDay(s.day);
  const rosterVals = Object.values(s.roster || {});
  const producedNames = rosterVals.filter((r) => r.isProduced).map((r) => r.short);
  const loverNames = rosterVals.filter((r) => r.isLover || r.cohabiting).map((r) => r.short);
  const producerName = s.producerProfile?.name || '制作人';
  return {
    day: s.day,
    weekday: wd.label,
    clock: formatFreeClock(s.clockMinutes),
    locationId: s.currentLocationId,
    locationLabel: loc.label,
    coins: s.coins,
    producerName,
    producedNames,
    loverNames,
    totalTurns: Number(s.storyMemory?.totalTurns) || 0,
  };
}

function readRawSaveSlots(storage) {
  const adapter = resolveStorage(storage);
  if (!adapter) return {};
  try {
    const parsed = JSON.parse(adapter.getItem(FREE_SANDBOX_SLOTS_KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeRawSaveSlots(slotsMap, storage) {
  const adapter = resolveStorage(storage);
  if (!adapter) return false;
  try {
    adapter.setItem(FREE_SANDBOX_SLOTS_KEY, JSON.stringify(slotsMap));
    return true;
  } catch {
    return false;
  }
}

export function listFreeSaveSlots(storage) {
  const raw = readRawSaveSlots(storage);
  const list = [];
  for (let i = 1; i <= FREE_SANDBOX_SAVE_SLOT_COUNT; i += 1) {
    const key = String(i);
    const entry = raw[key];
    if (entry && entry.state && entry.state.mode === 'free_sandbox') {
      list.push({
        slotId: i,
        empty: false,
        savedAt: String(entry.savedAt || ''),
        note: String(entry.note || ''),
        meta: entry.meta || buildFreeSaveMeta(entry.state),
      });
    } else {
      list.push({ slotId: i, empty: true, savedAt: '', note: '', meta: null });
    }
  }
  return list;
}

export function saveFreeSandboxToSlot(slotId, state, { note = '', storage } = {}) {
  const idx = Math.round(Number(slotId));
  if (!Number.isFinite(idx) || idx < 1 || idx > FREE_SANDBOX_SAVE_SLOT_COUNT) {
    return { ok: false, reason: '存档槽位无效' };
  }
  const normalized = normalizeFreeSandboxState(state);
  const meta = buildFreeSaveMeta(normalized);
  const slots = readRawSaveSlots(storage);
  slots[String(idx)] = {
    slotId: idx,
    savedAt: new Date().toISOString(),
    note: String(note || '').trim().slice(0, 60),
    meta,
    state: normalized,
  };
  if (!writeRawSaveSlots(slots, storage)) {
    return { ok: false, reason: '浏览器存储空间不足，保存失败（可改用「导出存档文件」）' };
  }
  return { ok: true, slotId: idx, meta };
}

export function loadFreeSandboxFromSlot(slotId, { storage } = {}) {
  const idx = Math.round(Number(slotId));
  const slots = readRawSaveSlots(storage);
  const entry = slots[String(idx)];
  if (!entry || !entry.state || entry.state.mode !== 'free_sandbox') {
    return { ok: false, reason: '该槽位没有存档', state: null };
  }
  const normalized = normalizeFreeSandboxState(entry.state);
  return { ok: true, state: normalized, meta: entry.meta || buildFreeSaveMeta(normalized) };
}

export function deleteFreeSaveSlot(slotId, { storage } = {}) {
  const idx = Math.round(Number(slotId));
  const slots = readRawSaveSlots(storage);
  if (!slots[String(idx)]) return false;
  delete slots[String(idx)];
  return writeRawSaveSlots(slots, storage);
}

export function serializeFreeSandboxExport(state) {
  const normalized = normalizeFreeSandboxState(state);
  return JSON.stringify({
    format: FREE_SANDBOX_EXPORT_FORMAT,
    version: FREE_SANDBOX_VERSION,
    exportedAt: new Date().toISOString(),
    meta: buildFreeSaveMeta(normalized),
    state: normalized,
  }, null, 2);
}

export function parseFreeSandboxImport(rawText) {
  try {
    const parsed = JSON.parse(String(rawText || ''));
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, reason: '文件不是有效的 JSON 对象', state: null };
    }
    const candidate = parsed.format === FREE_SANDBOX_EXPORT_FORMAT && parsed.state
      ? parsed.state
      : parsed;
    if (!candidate || candidate.mode !== 'free_sandbox') {
      return { ok: false, reason: '这不是自由沙盒存档文件（mode 不匹配）', state: null };
    }
    const normalized = normalizeFreeSandboxState(candidate);
    return { ok: true, state: normalized, meta: buildFreeSaveMeta(normalized) };
  } catch (err) {
    return { ok: false, reason: `解析存档文件失败：${err?.message || err}`, state: null };
  }
}

export function travelMinutesBetween(fromId, toId) {
  const a = canonicalFreeLocationId(fromId);
  const b = canonicalFreeLocationId(toId);
  if (!a || !b || a === b) return 0;
  const areaA = locationAreaFor(a);
  const areaB = locationAreaFor(b);
  if (areaA?.id && areaA.id === areaB?.id) return 5;
  const bothCampus = (areaA?.campus || areaA?.id === 'campus') && (areaB?.campus || areaB?.id === 'campus');
  return bothCampus ? 10 : 15;
}

export function advanceFreeMinutes(state, deltaMinutes) {
  const delta = Math.max(0, Math.round(Number(deltaMinutes) || 0));
  if (!delta) return state;
  const nextClock = clampMinutes(state.clockMinutes + delta, state.clockMinutes);
  return { ...state, clockMinutes: nextClock };
}

/**
 * Default deterministic L1 timetable fallback (pure, works in Node tests and
 * when campus-behavior.js has no slot for a given idol).
 */
const L1_DEFAULT_SPOTS = Object.freeze([
  'home_classroom', 'dance_room', 'vocal_room', 'school_cafeteria',
  'student_council', 'inner_garden', 'school_ground', 'gymnasium',
  'toschool', 'dorm_terrace', 'outing_shopping_street', 'hall_exterior',
]);

export function defaultL1Locations(state) {
  const day = Math.max(1, Number(state.day) || 1);
  const block = Math.floor(clampMinutes(state.clockMinutes) / 120); // 2h buckets
  const map = {};
  FREE_SANDBOX_CAST.forEach((idol, index) => {
    const locIdx = (day * 3 + block * 5 + index * 7) % L1_DEFAULT_SPOTS.length;
    const locationId = L1_DEFAULT_SPOTS[locIdx];
    const activity = state.clockMinutes < 12 * 60
      ? '上午的常规课程或练习'
      : state.clockMinutes < 14 * 60
        ? '午休时间活动'
        : state.clockMinutes < 18 * 60
          ? '放学后的自主练习与活动'
          : '傍晚的自由活动';
    map[idol.id] = { locationId, activity };
  });
  return map;
}

/**
 * L1 + L2 Two-Tier World Location Resolver.
 * Priority:
 *  1. Companions -> state.currentLocationId
 *  2. L2 Stays (pinned OR within leaveAfterMins TTL)
 *  3. L2 Schedules matching [fromMinutes, untilMinutes)
 *  4. Cohabiting night home -> APARTMENT_LOCATION_ID (after 21:00 or before 08:00)
 *  5. L1 procedural base schedule
 */
export function resolveFreeWorldLocations(state, { l1Resolver = null } = {}) {
  const now = clampMinutes(state.clockMinutes);
  const l1Map = (typeof l1Resolver === 'function' ? l1Resolver(state) : null) || defaultL1Locations(state);
  const companionMap = new Map((state.companions || []).map((c) => [c.idolId, c]));
  const stays = state.worldOverrides?.stays || {};
  const schedules = state.worldOverrides?.schedules || [];
  const result = {};

  for (const idol of FREE_SANDBOX_CAST) {
    const entry = state.roster?.[idol.id] || createRosterEntry(idol);

    // 1. Companion always follows the producer
    if (companionMap.has(idol.id)) {
      const comp = companionMap.get(idol.id);
      result[idol.id] = {
        idolId: idol.id,
        name: idol.name,
        locationId: state.currentLocationId,
        activity: comp.purpose || '与制作人同行中',
        source: 'companion',
        entry,
      };
      continue;
    }

    // 2. Pinned L2 Stay (prevents mid-conversation teleport while player is in the same room)
    const stay = stays[idol.id];
    const stayInCurrentRoom = Boolean(stay && stay.pinned && stay.locationId === state.currentLocationId);
    const stayWithinTtl = Boolean(stay && (stay.pinned || (now - stay.lastSeenAt <= (stay.leaveAfterMins || 30) && now >= stay.lastSeenAt)));
    if (stayInCurrentRoom) {
      result[idol.id] = {
        idolId: idol.id,
        name: idol.name,
        locationId: stay.locationId,
        activity: stay.activity,
        source: 'l2_stay',
        entry,
      };
      continue;
    }

    // 2b. Today is her first Live: she waits backstage whatever else was arranged.
    const debutStay = debutWaitingStay(entry, { day: state.day, clockMinutes: now });
    if (debutStay) {
      result[idol.id] = { idolId: idol.id, name: idol.name, ...debutStay, source: 'l2_schedule', entry };
      continue;
    }

    // 3. L2 Scheduled override matching current time window (newest schedule wins, beats unpinned stays)
    let matchedSchedule = null;
    for (let i = schedules.length - 1; i >= 0; i -= 1) {
      const s = schedules[i];
      if (s.idolId === idol.id && now >= s.fromMinutes && now < s.untilMinutes) {
        matchedSchedule = s;
        break;
      }
    }
    if (matchedSchedule) {
      result[idol.id] = {
        idolId: idol.id,
        name: idol.name,
        locationId: matchedSchedule.locationId,
        activity: matchedSchedule.activity,
        source: 'l2_schedule',
        entry,
      };
      continue;
    }

    // 3b. Unpinned L2 Stay (still within leaveAfterMins TTL)
    if (stayWithinTtl) {
      result[idol.id] = {
        idolId: idol.id,
        name: idol.name,
        locationId: stay.locationId,
        activity: stay.activity,
        source: 'l2_stay',
        entry,
      };
      continue;
    }

    // 4. Cohabiting night home
    if (entry.cohabiting && (now >= 21 * 60 || now < 8 * 60)) {
      result[idol.id] = {
        idolId: idol.id,
        name: idol.name,
        locationId: APARTMENT_LOCATION_ID,
        activity: '在制作人公寓等你回来',
        source: 'cohabiting',
        entry,
      };
      continue;
    }

    // 5. L1 procedural fallback
    const l1 = l1Map[idol.id] || { locationId: 'dorm_terrace', activity: '在学园内活动' };
    const loc = canonicalFreeLocationId(l1.locationId) || 'dorm_terrace';
    result[idol.id] = {
      idolId: idol.id,
      name: idol.name,
      locationId: loc,
      activity: l1.activity || '在附近活动',
      source: 'l1',
      entry,
    };
  }
  return result;
}

export function peopleAtFreeLocation(state, locationId = state.currentLocationId, options = {}) {
  const target = canonicalFreeLocationId(locationId);
  if (!target) return [];
  const all = resolveFreeWorldLocations(state, options);
  return Object.values(all).filter((item) => item.locationId === target);
}

/**
 * Pin everyone currently at `locationId` into L2 `stays` so clock ticks never
 * teleport them away mid-conversation; unpin stays at other locations so their
 * 30-min TTL starts counting down. Also marks present idols as `met: true`.
 */
export function pinPresentActors(state, locationId = state.currentLocationId, options = {}) {
  const target = canonicalFreeLocationId(locationId) || state.currentLocationId;
  const now = clampMinutes(state.clockMinutes);
  const present = peopleAtFreeLocation(state, target, options);
  const presentIds = new Set(present.map((p) => p.idolId));
  const nextStays = {};

  for (const [idolId, stay] of Object.entries(state.worldOverrides?.stays || {})) {
    if (presentIds.has(idolId)) continue;
    // Unpin stays in other rooms; expire immediately if past TTL.
    if (now - stay.lastSeenAt <= (stay.leaveAfterMins || 30) && now >= stay.lastSeenAt) {
      nextStays[idolId] = { ...stay, pinned: false };
    }
  }

  const nextRoster = { ...state.roster };
  for (const person of present) {
    if (person.source !== 'companion') {
      nextStays[person.idolId] = {
        locationId: target,
        activity: person.activity,
        pinned: true,
        lastSeenAt: now,
        leaveAfterMins: 30,
      };
    }
    const prev = nextRoster[person.idolId];
    if (prev && (!prev.met || prev.lastMetDay !== state.day)) {
      nextRoster[person.idolId] = { ...prev, met: true, lastMetDay: state.day };
    }
  }

  return {
    ...state,
    roster: nextRoster,
    worldOverrides: {
      ...(state.worldOverrides || { schedules: [] }),
      stays: nextStays,
    },
  };
}

/**
 * Collect soft reminders for AI when a currently-present actor has:
 *  - An L2 scheduled appointment whose time has arrived, OR
 *  - Crossed her relationship-tier curfew (should politely ask to return to dorm).
 */
export function collectScheduleReminders(state, presentIdolIds = []) {
  const now = clampMinutes(state.clockMinutes);
  const reminders = [];
  const schedules = state.worldOverrides?.schedules || [];

  for (const idolId of presentIdolIds) {
    const entry = state.roster?.[idolId];
    if (!entry) continue;
    const debutStay = debutWaitingStay(entry, { day: state.day, clockMinutes: now });
    if (debutStay && !DEBUT_HALL_LOCATIONS.includes(state.currentLocationId)) {
      reminders.push(`[日程提醒] 现在已到 ${formatFreeClock(now)}，${entry.name}今天要在大堂的候场室${debutStay.activity}。让她自然地提出该出发了，或者邀制作人一起过去，不要生硬瞬移。`);
    }
    const due = schedules.find(
      (s) => s.idolId === idolId && now >= s.fromMinutes && now < s.untilMinutes && s.locationId !== state.currentLocationId,
    );
    if (due) {
      const placeLabel = getSandboxLocation(due.locationId)?.label || due.locationId;
      reminders.push(`[日程提醒] 现在已到 ${formatFreeClock(now)}，${entry.name}此前计划前往「${placeLabel}」（${due.activity}）。若对话合适请让她自然提议告辞或邀请同行，不要生硬瞬移。`);
    }
    const tier = relationTierFor(entry);
    if (tier.curfewMinutes != null && now >= tier.curfewMinutes && !entry.cohabiting) {
      if (tier.id === 'stranger') {
        reminders.push(`[行为倾向] ${entry.name}当前关系为「初识」（好感 ${entry.affection}），已过 ${formatFreeClock(tier.curfewMinutes)}，她应礼貌但坚定地提出回宿舍，玩家挽留时应拒绝并在 <world_delta> 的 departed 中离场。`);
      } else if (tier.id === 'acquainted') {
        reminders.push(`[行为倾向] ${entry.name}当前关系为「熟络」（好感 ${entry.affection}），时间已晚，她会提出该回宿舍了；仅当有正当工作/任务理由时才可短暂再留一会儿，不留宿。`);
      } else if (tier.id === 'close') {
        reminders.push(`[行为倾向] ${entry.name}当前关系为「亲近」（好感 ${entry.affection}），时间较晚，她会提醒该回去，但若玩家温柔挽留可害羞多聊一会。`);
      } else if (tier.id === 'crush') {
        reminders.push(`[行为倾向] ${entry.name}当前关系为「心动」（好感 ${entry.affection}），虽然夜深但很舍不得分开，玩家挽留时很容易答应多待一会儿。`);
      }
    }
  }
  return reminders;
}

export function applyAffectionChange(state, idolId, delta, { skipPerfume = false } = {}) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  const rawDelta = Number(delta);
  if (!entry || !Number.isFinite(rawDelta) || rawDelta === 0) return state;
  let effectiveDelta = rawDelta;
  if (rawDelta > 0 && !skipPerfume) {
    const perfume = activePerfumeBuff(state.shop, state.day);
    if (perfume && perfume.mult > 1) {
      effectiveDelta = Math.max(rawDelta + 1, Math.round(rawDelta * perfume.mult));
    }
  }
  const rawNext = (Number(entry.affection) || 0) + effectiveDelta;
  const nextAff = Math.min(100, Math.max(0, Math.round(rawNext)));
  if (nextAff === entry.affection) return state;
  return {
    ...state,
    roster: {
      ...state.roster,
      [id]: { ...entry, affection: nextAff },
    },
  };
}

/** 购买星选商城商品：扣币、入背包/生效秘籍、记订单。 */
export function purchaseShopItems(state, entries) {
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return { ok: false, reason: '购物车是空的。', state };
  const shop = normalizeShopState(state.shop, state.day);
  const ownedManuals = new Set(shop.ownedManuals);
  const inventory = { ...shop.inventory };
  let totalCost = 0;
  const boughtNames = [];

  for (const row of list) {
    const item = shopItemById(row?.item?.id || row?.itemId || row?.id);
    const qty = Math.max(1, Math.min(99, Math.round(Number(row?.qty) || 1)));
    if (!item) return { ok: false, reason: '存在无效商品。', state };
    if (item.unique) {
      if (ownedManuals.has(item.id)) return { ok: false, reason: `已经拥有「${item.name}」，无需重复购买。`, state };
      if (qty > 1) return { ok: false, reason: `「${item.name}」限购 1 件。`, state };
      ownedManuals.add(item.id);
      totalCost += item.price;
      boughtNames.push(item.name);
    } else {
      inventory[item.id] = Math.min(99, (Number(inventory[item.id]) || 0) + qty);
      totalCost += item.price * qty;
      boughtNames.push(qty > 1 ? `${item.name} ×${qty}` : item.name);
    }
  }

  const coins = Number(state.coins) || 0;
  if (coins < totalCost) {
    return { ok: false, reason: `初星币不足（需要 ${totalCost} 币，当前 ${coins} 币）。`, state };
  }

  const title = boughtNames.length > 2
    ? `${boughtNames.slice(0, 2).join('、')} 等 ${boughtNames.length} 项`
    : boughtNames.join('、');
  const order = {
    id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: Math.max(1, Math.round(Number(state.day) || 1)),
    title,
    total: totalCost,
    status: '已签收',
  };
  const nextShop = {
    ...shop,
    inventory,
    ownedManuals: [...ownedManuals],
    orders: [...shop.orders, order].slice(-30),
  };
  return {
    ok: true,
    totalCost,
    order,
    summary: `在星选商城购买了 ${title}（-${totalCost} 币）。`,
    state: {
      ...state,
      coins: coins - totalCost,
      shop: nextShop,
    },
  };
}

/** 使用背包中的消耗品（体力恢复药 / 男士香水）。 */
export function useShopInventoryItem(state, itemId) {
  const item = shopItemById(itemId);
  if (!item) return { ok: false, reason: '找不到这件物品。', state };
  const shop = normalizeShopState(state.shop, state.day);
  const count = Number(shop.inventory[item.id]) || 0;
  if (count <= 0) return { ok: false, reason: `背包里没有「${item.name}」。`, state };

  const nextInv = { ...shop.inventory };
  if (count <= 1) delete nextInv[item.id];
  else nextInv[item.id] = count - 1;

  if (item.kind === 'stamina') {
    const maxEnergy = Number(state.maxEnergy) || 100;
    const before = Number(state.energy) || 0;
    if (before >= maxEnergy) {
      return { ok: false, reason: '当前体力已经是满的，先留着吧。', state };
    }
    const gain = Number(item.effect?.energy) || 30;
    const after = Math.min(maxEnergy, before + gain);
    return {
      ok: true,
      item,
      summary: `喝下了「${item.name}」，体力恢复 +${after - before}（当前 ${after}/${maxEnergy}）。`,
      state: {
        ...state,
        energy: after,
        shop: { ...shop, inventory: nextInv },
      },
    };
  }

  if (item.kind === 'charm') {
    const duration = Math.max(1, Number(item.effect?.durationDays) || 1);
    const untilDay = (Number(state.day) || 1) + duration - 1;
    const perfume = {
      itemId: item.id,
      name: item.name,
      mult: Number(item.effect?.affectionMult) || 1.3,
      giftBonus: Number(item.effect?.giftBonus) || 0,
      untilDay,
    };
    const daysText = duration > 1 ? `持续 ${duration} 天（至第 ${untilDay} 日）` : '今日全天生效';
    return {
      ok: true,
      item,
      perfume,
      summary: `喷上了「${item.name}」（${daysText}，好感获取 +${Math.round((perfume.mult - 1) * 100)}%${perfume.giftBonus ? `，送礼额外 +${perfume.giftBonus}` : ''}）。`,
      state: {
        ...state,
        shop: {
          ...shop,
          inventory: nextInv,
          activeBuffs: { ...shop.activeBuffs, perfume },
        },
      },
    };
  }

  return { ok: false, reason: '这件物品不能直接使用（礼物请面对偶像赠送）。', state };
}

/** 赠送礼物给指定偶像：根据偶像隐藏偏好计算好感并记录发现的喜好。 */
export function giveShopGiftToIdol(state, idolId, itemId) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!entry) return { ok: false, reason: '找不到这位偶像。', state };
  const item = shopItemById(itemId);
  if (!item || item.kind !== 'gift') return { ok: false, reason: '这不是可赠送的礼物。', state };
  const shop = normalizeShopState(state.shop, state.day);
  const count = Number(shop.inventory[item.id]) || 0;
  if (count <= 0) return { ok: false, reason: `背包里没有「${item.name}」。`, state };
  const givenToday = Number(shop.giftToday[id]) || 0;
  if (givenToday >= DAILY_GIFT_LIMIT_PER_IDOL) {
    return { ok: false, reason: `今天已经给 ${entry.name} 送过 ${DAILY_GIFT_LIMIT_PER_IDOL} 次礼物了，明天再送吧。`, state };
  }

  const tier = giftPreferenceTier(id, item.id);
  const meta = GIFT_TIER_META[tier] || GIFT_TIER_META.neutral;
  const perfume = activePerfumeBuff(shop, state.day);
  const baseWithPerfumeGift = meta.baseGain + (perfume?.giftBonus || 0);

  const nextInv = { ...shop.inventory };
  if (count <= 1) delete nextInv[item.id];
  else nextInv[item.id] = count - 1;

  const nextMemory = {
    ...shop.giftMemory,
    [id]: { ...(shop.giftMemory[id] || {}), [item.id]: tier },
  };
  const nextShop = {
    ...shop,
    inventory: nextInv,
    giftToday: { ...shop.giftToday, [id]: givenToday + 1 },
    giftMemory: nextMemory,
  };

  const beforeAff = Number(entry.affection) || 0;
  let next = { ...state, shop: nextShop };
  next = applyAffectionChange(next, id, baseWithPerfumeGift);
  const afterAff = Number(next.roster?.[id]?.affection) || beforeAff;
  const actualGain = afterAff - beforeAff;

  return {
    ok: true,
    idolId: id,
    idolName: entry.name,
    item,
    tier,
    tierMeta: meta,
    gain: actualGain,
    perfumeActive: Boolean(perfume),
    summary: `送给 ${entry.name}「${item.name}」—— ${meta.badge}！${entry.short}${meta.reaction}（好感 +${actualGain}${perfume ? '，含香水加成' : ''}）`,
    state: next,
  };
}

/** 牌店买卡包：100 初星币/包，每包 10 张，单张 SSR 概率 1%。 */
export function buyTcgPacks(state, packCount = 1, random = Math.random) {
  const count = Math.max(1, Math.min(10, Math.round(Number(packCount) || 1)));
  const totalCost = count * TCG_PACK_PRICE;
  const coins = Number(state.coins) || 0;
  if (coins < totalCost) {
    return { ok: false, reason: `初星币不足（需要 ${totalCost} 币，当前 ${coins} 币）。`, state };
  }
  const prevTcg = normalizeTcgState(state.tcg);
  const collection = { ...prevTcg.collection };
  const cards = [];
  const newIds = new Set();
  let ssrCount = 0;

  for (let p = 0; p < count; p += 1) {
    for (const card of rollTcgPack(random)) {
      const wasOwned = (Number(collection[card.id]) || 0) > 0;
      if (!wasOwned) newIds.add(card.id);
      collection[card.id] = Math.min(999, (Number(collection[card.id]) || 0) + 1);
      if (card.ssr) ssrCount += 1;
      cards.push({ ...card, isNew: !wasOwned });
    }
  }

  const nextTcg = {
    ...prevTcg,
    collection,
    packsOpened: prevTcg.packsOpened + count,
  };
  const ssrHint = ssrCount > 0 ? `，爆出 ${ssrCount} 张 SSR！！` : '';
  return {
    ok: true,
    packCount: count,
    totalCost,
    cards,
    ssrCount,
    newIds: [...newIds],
    summary: `在初星牌店开启了 ${count} 包卡包（共 ${cards.length} 张，-${totalCost} 币${ssrHint}）。`,
    state: {
      ...state,
      coins: coins - totalCost,
      tcg: nextTcg,
    },
  };
}

/** 组卡：向指定主将卡组增减一张卡牌。 */
export function setTcgDeckCard(state, commanderId, cardId, delta = 1) {
  if (!TCG_COMMANDERS[commanderId]) return { ok: false, reason: '未知主将。', state };
  const card = tcgCardById(cardId);
  if (!card) return { ok: false, reason: '未知卡牌。', state };
  if (card.faction !== commanderId && card.faction !== 'neutral') {
    return { ok: false, reason: '该卡牌不属于当前主将或中立卡池。', state };
  }
  const prevTcg = normalizeTcgState(state.tcg);
  const deck = [...(prevTcg.decks[commanderId] || [])];
  const owned = Number(prevTcg.collection[card.id]) || 0;
  const used = deck.filter((id) => id === card.id).length;

  if (delta > 0) {
    if (deck.length >= TCG_DECK_SIZE) return { ok: false, reason: `卡组已满 ${TCG_DECK_SIZE} 张。`, state };
    const limit = tcgCopyLimit(card);
    if (used >= limit) return { ok: false, reason: `「${card.name}」最多编入 ${limit} 张。`, state };
    if (used >= owned) return { ok: false, reason: `「${card.name}」持有数量不足（已有 ${owned} 张）。`, state };
    deck.push(card.id);
  } else if (delta < 0) {
    const idx = deck.lastIndexOf(card.id);
    if (idx < 0) return { ok: false, reason: '卡组中没有这张卡。', state };
    deck.splice(idx, 1);
  }

  return {
    ok: true,
    state: {
      ...state,
      tcg: {
        ...prevTcg,
        activeCommander: commanderId,
        decks: { ...prevTcg.decks, [commanderId]: deck },
      },
    },
  };
}

/** 一键自动从已拥有卡牌中补齐指定主将卡组至最多 30 张。 */
export function autoFillTcgDeck(state, commanderId) {
  if (!TCG_COMMANDERS[commanderId]) return { ok: false, reason: '未知主将。', state };
  const prevTcg = normalizeTcgState(state.tcg);
  const deck = [...(prevTcg.decks[commanderId] || [])];
  const counts = {};
  for (const id of deck) counts[id] = (counts[id] || 0) + 1;

  // 优先编入：本主将 SSR -> 本主将专属 -> 中立 SSR -> 中立卡
  const eligible = tcgCardsForCommander(commanderId).slice().sort((a, b) => {
    const score = (c) => (c.faction === commanderId ? 20 : 0) + (c.ssr ? 10 : 0) - c.cost;
    return score(b) - score(a);
  });

  for (const card of eligible) {
    if (deck.length >= TCG_DECK_SIZE) break;
    const owned = Number(prevTcg.collection[card.id]) || 0;
    const maxCan = Math.min(owned, tcgCopyLimit(card));
    while ((counts[card.id] || 0) < maxCan && deck.length < TCG_DECK_SIZE) {
      deck.push(card.id);
      counts[card.id] = (counts[card.id] || 0) + 1;
    }
  }

  return {
    ok: true,
    count: deck.length,
    summary: `已为 ${TCG_COMMANDERS[commanderId].name} 自动编入至 ${deck.length}/${TCG_DECK_SIZE} 张。`,
    state: {
      ...state,
      tcg: {
        ...prevTcg,
        activeCommander: commanderId,
        decks: { ...prevTcg.decks, [commanderId]: deck },
      },
    },
  };
}

export function clearTcgDeck(state, commanderId) {
  if (!TCG_COMMANDERS[commanderId]) return { ok: false, reason: '未知主将。', state };
  const prevTcg = normalizeTcgState(state.tcg);
  return {
    ok: true,
    state: {
      ...state,
      tcg: {
        ...prevTcg,
        activeCommander: commanderId,
        decks: { ...prevTcg.decks, [commanderId]: [] },
      },
    },
  };
}

export function setTcgActiveCommander(state, commanderId) {
  if (!TCG_COMMANDERS[commanderId]) return state;
  const prevTcg = normalizeTcgState(state.tcg);
  return {
    ...state,
    tcg: { ...prevTcg, activeCommander: commanderId },
  };
}

/** 结算一场「初星牌」对战（时间推进 + 初星币 + 偶像好感 + 胜负战绩）。 */
export function resolveTcgDuelOutcome(state, {
  idolId = '',
  won = false,
  playerScore = 0,
  oppScore = 0,
  turns = 1,
} = {}) {
  const id = canonicalFreeIdolId(idolId);
  const idolName = idolInfoById(id)?.name || '对手';
  const coinsDelta = won ? TCG_DUEL_REWARDS.winCoins : TCG_DUEL_REWARDS.loseCoins;
  const affectionDelta = won ? TCG_DUEL_REWARDS.winAffection : TCG_DUEL_REWARDS.loseAffection;

  let next = advanceFreeMinutes(state, TCG_DUEL_REWARDS.minutes);
  next = {
    ...next,
    coins: Math.max(0, (Number(next.coins) || 0) + coinsDelta),
  };
  if (id) {
    next = applyAffectionChange(next, id, affectionDelta);
  }
  const prevTcg = normalizeTcgState(next.tcg);
  const prevStats = prevTcg.stats || { wins: 0, losses: 0, matches: 0 };
  next = {
    ...next,
    tcg: {
      ...prevTcg,
      stats: {
        wins: prevStats.wins + (won ? 1 : 0),
        losses: prevStats.losses + (won ? 0 : 1),
        matches: prevStats.matches + 1,
      },
    },
  };
  const profile = tcgOpponentProfile(id);
  const flavor = won ? profile.winNotice : profile.loseNotice;
  const summary = `🃏 初星牌对决结束（${turns} 回合，${playerScore} : ${oppScore}）！你${won ? '战胜了' : '惜败给了'}${idolName}（+${coinsDelta} 初星币${id ? ` · 好感 +${affectionDelta}` : ''}）。${flavor}`;
  return {
    ok: true,
    state: next,
    won: Boolean(won),
    coinsDelta,
    affectionDelta,
    summary,
  };
}

/** 发布一张摄影模式拍立得/Ins 成图到初星圈（附偶像好感 +2 与 10 分钟流逝）。 */
export function addPhotoSnsPost(state, {
  idolId = '',
  idolName = '',
  locationLabel = '',
  timeLabel = '',
  caption = '',
  photoDataUrl = '',
  metaSummary = '',
  idolReaction = '',
  comments = [],
} = {}) {
  const id = canonicalFreeIdolId(idolId);
  const resolvedName = idolName || idolInfoById(id)?.name || '偶像';
  const post = normalizePhotoPosts([{
    id: `photo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    idolId: id,
    idolName: resolvedName,
    locationLabel,
    timeLabel,
    day: state.day,
    caption,
    photoDataUrl,
    metaSummary,
    idolReaction,
    comments,
    likes: 18 + Math.floor(Math.random() * 60),
    liked: false,
  }])[0];
  let next = advanceFreeMinutes(state, 10);
  if (id) {
    next = applyAffectionChange(next, id, 2);
    const entry = next.roster?.[id];
    if (entry) {
      const detail = [metaSummary, caption ? `配文「${caption.slice(0, 40)}」` : ''].filter(Boolean).join('，');
      const hook = `第${state.day}日在${locationLabel || '学园'}一起拍了照片${detail ? `（${detail}）` : ''}并发了初星圈`;
      const prevHooks = Array.isArray(entry.memoryHooks) ? entry.memoryHooks : [];
      next = {
        ...next,
        roster: {
          ...next.roster,
          [id]: {
            ...entry,
            memoryHooks: [...prevHooks.filter((h) => h !== hook), hook].slice(-12),
          },
        },
      };
    }
  }
  const prev = normalizePhotoPosts(next.photoPosts);
  next = {
    ...next,
    photoPosts: [post, ...prev].slice(0, MAX_PHOTO_POSTS),
  };
  return { ok: true, post, state: next };
}

export function togglePhotoPostLike(state, postId) {
  const prev = normalizePhotoPosts(state.photoPosts);
  let changed = false;
  const nextPosts = prev.map((p) => {
    if (p.id !== postId) return p;
    changed = true;
    const liked = !p.liked;
    return { ...p, liked, likes: Math.max(0, p.likes + (liked ? 1 : -1)) };
  });
  return changed ? { ...state, photoPosts: nextPosts } : state;
}

/**
 * Bond value only rises for produced idols (`isProduced === true`), capped at `bondCap`
 * (20 -> 45 -> 70 -> 100) unless `bypassCap` is explicitly true.
 */
export function applyBondChange(state, idolId, delta, { bypassCap = false } = {}) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!entry || !entry.isProduced || !Number.isFinite(Number(delta)) || Number(delta) === 0) return state;
  const cap = bypassCap ? 100 : Math.min(100, Math.max(20, Number(entry.bondCap ?? entry.unlockedCap) || 20));
  const current = Number(entry.bond) || 0;
  const rawNext = current + Number(delta);
  const nextBond = delta > 0 ? Math.min(cap, Math.max(0, Math.round(rawNext))) : Math.max(0, Math.round(rawNext));
  if (nextBond === current) return state;
  return {
    ...state,
    roster: {
      ...state.roster,
      [id]: { ...entry, bond: nextBond },
    },
  };
}

export function recruitAsProduced(state, idolId) {
  const id = canonicalFreeIdolId(idolId);
  const entry = state.roster?.[id];
  if (!entry || entry.isProduced) return state;
  return {
    ...state,
    roster: {
      ...state.roster,
      [id]: { ...entry, met: true, isProduced: true, lastMetDay: state.day },
    },
  };
}

/**
 * Schedule an idol to go to a specific location (e.g. via phone LINE invitation or quest relocation).
 * Clears any stale L2 stay at another location so she actually arrives at `locationId`.
 */
export function scheduleIdolMeeting(state, idolNameOrId, rawLocation, { activity = '' } = {}) {
  const idolId = canonicalFreeIdolId(idolNameOrId);
  const intent = resolveLocationIntent(rawLocation);
  const locationId = intent.kind === 'exact' ? intent.locationId : canonicalFreeLocationId(rawLocation);
  if (!idolId || !locationId) return { ok: false, state, idolId, locationId: '' };

  const now = clampMinutes(state?.clockMinutes);
  const loc = getSandboxLocation(locationId);
  const nextStays = { ...(state.worldOverrides?.stays || {}) };
  delete nextStays[idolId];
  const nextCompanions = locationId === state.currentLocationId
    ? (state.companions || [])
    : (state.companions || []).filter((c) => c.idolId !== idolId);
  const schedId = `phone-meet-${idolId}`;
  const nextSchedules = (state.worldOverrides?.schedules || []).filter((s) => s.id !== schedId);
  nextSchedules.push({
    id: schedId,
    idolId,
    locationId,
    activity: String(activity || `应制作人邀约来到${loc.label}`).slice(0, 80),
    fromMinutes: Math.min(now, 6 * 60),
    untilMinutes: 23 * 60 + 45,
    source: 'phone_invite',
  });
  return {
    ok: true,
    idolId,
    locationId,
    locationLabel: loc.label,
    state: {
      ...state,
      companions: nextCompanions,
      worldOverrides: {
        ...(state.worldOverrides || {}),
        stays: nextStays,
        schedules: nextSchedules.slice(-32),
      },
    },
  };
}

export function sleepToNextDay(state) {
  const nextDay = Math.max(1, Number(state.day) || 1) + 1;
  const nextWeather = weatherForDay(nextDay).id;
  // Every new day begins in the producer's apartment (with cohabiting partner(s) pinned at home).
  const startLocationId = APARTMENT_LOCATION_ID;
  const stays = {};
  for (const [idolId, entry] of Object.entries(state.roster || {})) {
    if (!entry?.cohabiting) continue;
    stays[idolId] = {
      locationId: APARTMENT_LOCATION_ID,
      activity: '在公寓准备出门',
      pinned: true,
      lastSeenAt: 8 * 60,
      leaveAfterMins: 60,
    };
  }
  // 羁绊帮助「自己找门路」：她每晚自己加练，最弱的一项 +2。
  const roster = { ...(state.roster || {}) };
  for (const [idolId, entry] of Object.entries(roster)) {
    const extra = entry?.isProduced ? freeBondPerkValue(entry, 'solo') : 0;
    if (!extra) continue;
    const weakest = ['Vo', 'Da', 'Vi'].reduce((low, key) => ((Number(entry.stats?.[key]) || 0) < (Number(entry.stats?.[low]) || 0) ? key : low), 'Vo');
    roster[idolId] = { ...entry, stats: { ...entry.stats, [weakest]: (Number(entry.stats?.[weakest]) || 0) + extra } };
  }
  const prevShop = normalizeShopState(state.shop, nextDay);
  const nextState = {
    ...state,
    roster,
    day: nextDay,
    clockMinutes: 8 * 60,
    weather: nextWeather,
    energy: state.maxEnergy || 100,
    currentLocationId: startLocationId,
    companions: [],
    shop: {
      ...prevShop,
      giftToday: {},
    },
    worldOverrides: {
      stays,
      schedules: [],
    },
  };
  return rollDailyRelationMicroEvents(nextState, { count: 2 }).state;
}

// ---------- <world_delta> Parser & Applier ----------

const WORLD_DELTA_RE = /<world_delta>([\s\S]*?)<\/world_delta>/i;

export function stripWorldDelta(rawText) {
  return String(rawText || '').replace(/<world_delta>[\s\S]*?<\/world_delta>/gi, '').trim();
}

export function parseWorldDelta(rawText) {
  const match = String(rawText || '').match(WORLD_DELTA_RE);
  if (!match) return { ok: false, delta: null };
  const body = match[1].trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, delta: null };
    return { ok: true, delta: parsed };
  } catch {
    return { ok: false, delta: null };
  }
}

export function applyWorldDelta(state, delta, { defaultMinutes = 15 } = {}) {
  const d = delta && typeof delta === 'object' ? delta : {};
  const cost = Number(d.time_cost_mins);
  const mins = Number.isFinite(cost) && cost >= 0 && cost <= 240 ? Math.round(cost) : defaultMinutes;
  let next = advanceFreeMinutes(state, mins);
  const now = next.clockMinutes;

  const nextStays = { ...(next.worldOverrides?.stays || {}) };
  const nextSchedules = [...(next.worldOverrides?.schedules || [])];
  let nextCompanions = [...(next.companions || [])];

  const resolveFlexibleLocationId = (rawLoc, fallback = '') => {
    const str = String(rawLoc || '').trim();
    if (!str || /^(?:当前|原地|这里|此处|current|here)$/i.test(str)) return fallback;
    const direct = canonicalFreeLocationId(str);
    if (direct) return direct;
    const intent = resolveLocationIntent(str);
    if (intent.kind === 'exact') return intent.locationId;
    if (intent.kind === 'ambiguous' && intent.candidates?.length) return intent.candidates[0].locationId;
    return fallback;
  };
  const upsertSchedule = (entry) => {
    // Drop older overlapping schedules for the same idol so the newest dialogue schedule always wins.
    for (let i = nextSchedules.length - 1; i >= 0; i -= 1) {
      const old = nextSchedules[i];
      if (old.idolId === entry.idolId && old.fromMinutes < entry.untilMinutes && entry.fromMinutes < old.untilMinutes) {
        nextSchedules.splice(i, 1);
      }
    }
    nextSchedules.push(entry);
    // If this schedule covers right now and places the idol elsewhere, clear any stale stay in another room.
    if (entry.fromMinutes <= now && now < entry.untilMinutes) {
      const stale = nextStays[entry.idolId];
      if (stale && stale.locationId !== entry.locationId) {
        delete nextStays[entry.idolId];
      }
    }
  };

  // 1. Departed actors: unpin, remove from companions, optionally write short destination
  if (Array.isArray(d.departed)) {
    for (const item of d.departed) {
      const idolId = canonicalFreeIdolId(typeof item === 'string' ? item : item?.idol || item?.idolId);
      if (!idolId) continue;
      delete nextStays[idolId];
      nextCompanions = nextCompanions.filter((c) => c.idolId !== idolId);
      const dest = typeof item === 'object' ? resolveFlexibleLocationId(item?.to || item?.location || item?.locationId, '') : '';
      if (dest) {
        const dur = Number(item?.duration_mins ?? item?.duration);
        const untilRaw = parseClockText(item?.until ?? item?.untilMinutes);
        const until = untilRaw != null && untilRaw > now
          ? untilRaw
          : clampMinutes(now + (Number.isFinite(dur) && dur >= 15 && dur <= 360 ? Math.round(dur) : 60), now + 60);
        upsertSchedule({
          id: `ov-dep-${next.day}-${idolId}-${now}`,
          idolId,
          locationId: dest,
          activity: String(item?.activity || '刚刚离开前往此处').slice(0, 80),
          fromMinutes: now,
          untilMinutes: until,
          source: 'departed',
        });
      }
    }
  }

  // 2. Future / current-window schedules & appointments (L2 override; supports Chinese place names & duration_mins)
  if (Array.isArray(d.schedules)) {
    for (const item of d.schedules) {
      const idolId = canonicalFreeIdolId(item?.idol || item?.idolId);
      const locationId = resolveFlexibleLocationId(item?.location || item?.locationId || item?.place, next.currentLocationId);
      if (!idolId || !locationId) continue;
      const rawFrom = item?.from ?? item?.fromMinutes;
      const parsedFrom = rawFrom == null || /^(?:现在|此刻|now)$/i.test(String(rawFrom).trim()) ? now : parseClockText(rawFrom);
      const from = parsedFrom != null ? parsedFrom : now;
      const untilRaw = parseClockText(item?.until ?? item?.untilMinutes);
      const dur = Number(item?.duration_mins ?? item?.duration);
      const until = untilRaw != null && untilRaw > from
        ? untilRaw
        : clampMinutes(from + (Number.isFinite(dur) && dur >= 15 && dur <= 480 ? Math.round(dur) : 90), from + 90);
      upsertSchedule({
        id: `ov-sch-${next.day}-${idolId}-${from}`,
        idolId,
        locationId,
        activity: String(item?.activity || '按约定在此活动').slice(0, 80),
        fromMinutes: from,
        untilMinutes: until,
        source: 'dialogue',
      });
    }
  }

  // 3. Companion join / leave & explicit stay_here (dialogue presence overrides companion status)
  const departedIds = new Set(
    Array.isArray(d.departed)
      ? d.departed.map((item) => canonicalFreeIdolId(typeof item === 'string' ? item : item?.idol || item?.idolId)).filter(Boolean)
      : [],
  );
  if (Array.isArray(d.companion_leave)) {
    for (const item of d.companion_leave) {
      const idolId = canonicalFreeIdolId(typeof item === 'string' ? item : item?.idol || item?.idolId);
      if (!idolId) continue;
      nextCompanions = nextCompanions.filter((c) => c.idolId !== idolId);
      if (!departedIds.has(idolId)) {
        const act = String(typeof item === 'object' ? (item?.activity || '留在此处') : '留在此处').trim().slice(0, 60) || '留在此处';
        const dur = typeof item === 'object' ? Number(item?.duration_mins ?? item?.duration) : NaN;
        const untilRaw = typeof item === 'object' ? parseClockText(item?.until ?? item?.untilMinutes) : null;
        const until = untilRaw != null && untilRaw > now
          ? untilRaw
          : clampMinutes(now + (Number.isFinite(dur) && dur >= 15 && dur <= 480 ? Math.round(dur) : 90), now + 90);
        nextStays[idolId] = {
          locationId: next.currentLocationId,
          activity: act,
          pinned: true,
          lastSeenAt: now,
          leaveAfterMins: Math.max(45, until - now),
        };
        upsertSchedule({
          id: `ov-leave-${next.day}-${idolId}-${now}`,
          idolId,
          locationId: next.currentLocationId,
          activity: act,
          fromMinutes: now,
          untilMinutes: until,
          source: 'stay_here',
        });
      }
    }
  }
  const stayList = Array.isArray(d.stay_here) ? d.stay_here : (Array.isArray(d.stays) ? d.stays : []);
  for (const item of stayList) {
    const idolId = canonicalFreeIdolId(typeof item === 'string' ? item : item?.idol || item?.idolId);
    if (!idolId || departedIds.has(idolId)) continue;
    // Explicit stay-in-place overrides companion status so the idol stays here instead of following or teleporting.
    nextCompanions = nextCompanions.filter((c) => c.idolId !== idolId);
    const act = String(typeof item === 'object' ? (item?.activity || '留在此处') : '留在此处').trim().slice(0, 60) || '留在此处';
    const dur = typeof item === 'object' ? Number(item?.duration_mins ?? item?.duration) : NaN;
    const untilRaw = typeof item === 'object' ? parseClockText(item?.until ?? item?.untilMinutes) : null;
    const until = untilRaw != null && untilRaw > now
      ? untilRaw
      : clampMinutes(now + (Number.isFinite(dur) && dur >= 15 && dur <= 480 ? Math.round(dur) : 90), now + 90);
    nextStays[idolId] = {
      locationId: next.currentLocationId,
      activity: act,
      pinned: true,
      lastSeenAt: now,
      leaveAfterMins: Math.max(45, until - now),
    };
    upsertSchedule({
      id: `ov-stay-${next.day}-${idolId}-${now}`,
      idolId,
      locationId: next.currentLocationId,
      activity: act,
      fromMinutes: now,
      untilMinutes: until,
      source: 'stay_here',
    });
  }
  if (Array.isArray(d.companion_join)) {
    for (const item of d.companion_join) {
      const idolId = canonicalFreeIdolId(typeof item === 'string' ? item : item?.idol || item?.idolId);
      if (!idolId || nextCompanions.some((c) => c.idolId === idolId)) continue;
      if (nextCompanions.length >= MAX_COMPANIONS) break;
      nextCompanions.push({
        idolId,
        purpose: String(typeof item === 'object' ? (item?.purpose || '同行中') : '同行中').slice(0, 60),
        sinceMinutes: now,
      });
      delete nextStays[idolId];
    }
  }

  // 4. Voluntary cross-map move via text (supports natural Chinese aliases & locationIds)
  const rawMoveVal = d.move_with ?? d.move_intent;
  const rawMoveStr = typeof rawMoveVal === 'string' ? rawMoveVal : (rawMoveVal?.location || rawMoveVal?.locationId || '');
  const moveIntent = resolveLocationIntent(rawMoveStr);
  const moveTarget = moveIntent.kind === 'exact' ? moveIntent.locationId : '';
  if (moveTarget && moveTarget !== next.currentLocationId) {
    const travelMins = travelMinutesBetween(next.currentLocationId, moveTarget);
    next = advanceFreeMinutes({ ...next, currentLocationId: moveTarget }, travelMins);
    // Unpin previous room stays
    for (const [id, stay] of Object.entries(nextStays)) {
      nextStays[id] = { ...stay, pinned: false };
    }
  }

  next = {
    ...next,
    companions: nextCompanions,
    worldOverrides: {
      stays: nextStays,
      schedules: nextSchedules.slice(-32),
    },
  };

  // 5. Affection & produced-only Bond deltas
  const explicitBondIds = new Set();
  if (d.bond_deltas && typeof d.bond_deltas === 'object') {
    for (const [rawId, val] of Object.entries(d.bond_deltas)) {
      const id = canonicalFreeIdolId(rawId);
      if (id) explicitBondIds.add(id);
      next = applyBondChange(next, rawId, Number(val));
    }
  }
  if (d.affection_deltas && typeof d.affection_deltas === 'object') {
    for (const [rawId, val] of Object.entries(d.affection_deltas)) {
      const num = Number(val);
      next = applyAffectionChange(next, rawId, num);
      const id = canonicalFreeIdolId(rawId);
      if (id && num > 0 && !explicitBondIds.has(id) && next.roster?.[id]?.isProduced) {
        next = applyBondChange(next, id, num);
      }
    }
  }

  // 6. Memory hooks
  if (Array.isArray(d.memory_hooks)) {
    const nextRoster = { ...next.roster };
    for (const item of d.memory_hooks) {
      const idolId = canonicalFreeIdolId(item?.idol || item?.idolId);
      const hook = String(item?.text || item?.hook || '').trim().slice(0, 60);
      if (!idolId || !hook || !nextRoster[idolId]) continue;
      const existing = nextRoster[idolId].memoryHooks || [];
      if (!existing.includes(hook)) {
        nextRoster[idolId] = { ...nextRoster[idolId], memoryHooks: [...existing, hook].slice(-12) };
      }
    }
    next = { ...next, roster: nextRoster };
  }

  // 7. Idol-to-idol relationship deltas
  if (Array.isArray(d.relation_deltas)) {
    next = applyRelationDeltas(next, d.relation_deltas, { maxStep: 15, allowTagChange: true }).state;
  }

  return next;
}

/**
 * On-demand dynamic context builder: injects ONLY present actors, companions,
 * active L2 reminders, behavior constraints, and <world_delta> protocol.
 */
export function buildFreeSandboxContext(state, { l1Resolver = null, playerText = '' } = {}) {
  const loc = getSandboxLocation(state.currentLocationId);
  const wd = weekdayForDay(state.day);
  const weather = WEATHERS.find((w) => w.id === state.weather) || WEATHERS[0];
  const present = peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver });
  const reminders = collectScheduleReminders(state, present.map((p) => p.idolId));

  const producedList = Object.values(state.roster || {}).filter((r) => r.isProduced).map((r) => r.name);
  const producedLine = producedList.length
    ? `当前正式担当：${producedList.join('、')}`
    : '当前正式担当：暂无（制作人处于自由偶遇阶段，尚未签约任何担当，严禁把未签约偶像当作已担当处理）';

  const compIds = new Set((state.companions || []).map((c) => c.idolId));
  const compNames = (state.companions || []).map((c) => state.roster?.[c.idolId]?.name || idolInfoById(c.idolId)?.name || c.idolId);
  const companionLine = compNames.length
    ? `当前跟随同行中的偶像：${compNames.join('、')}（正陪制作人一起行动，会随制作人移动）`
    : '当前跟随同行中的偶像：暂无（制作人独自行动中）';

  const profile = normalizeProducerProfile(state.producerProfile);
  const profileLines = [];
  if (profile.name || profile.bio) {
    profileLines.push('【制作人个人档案（请严格遵守并自然融入对话）】');
    if (profile.name) {
      profileLines.push(`制作人名称：${profile.name}（偶像可根据亲疏与性格称呼其为「${profile.name}制作人」「${profile.name}」或「制作人」）`);
    }
    if (profile.bio) {
      profileLines.push(`制作人额外设定：${profile.bio}`);
    }
  }

  const lines = [
    `【初星自由沙盒 · 第 ${state.day} 日（${wd.label}）· ${formatFreeClock(state.clockMinutes)} · 天气：${weather.label}】`,
    `当前地点：${loc.label}（id: ${loc.id}）｜制作人体力：${state.energy}/${state.maxEnergy}｜初星币：${state.coins}`,
    ...profileLines,
    producedLine,
    companionLine,
    `当前在场偶像（严禁把不在场的偶像凭空写进镜头）：`,
  ];

  if (!present.length) {
    lines.push('- （此刻这里没有其他偶像，只有制作人独自一人）');
  } else {
    for (const p of present) {
      const info = idolInfoById(p.idolId);
      const gradeTag = info?.classLabel ? `【${info.classLabel}】` : '';
      const tier = relationTierFor(p.entry);
      const role = p.entry.isProduced ? '正式担当' : '校园偶像';
      const followTag = compIds.has(p.idolId) ? '正在与制作人同行' : '原本在此处';
      const bondInfo = p.entry.isProduced
        ? `｜担当羁绊 ${p.entry.bond ?? 0}/${p.entry.bondCap ?? p.entry.unlockedCap ?? 20}`
        : '｜非担当（无羁绊值）';
      const hooks = p.entry.memoryHooks?.length ? `｜记忆：${p.entry.memoryHooks.slice(-3).join('；')}` : '';
      lines.push(`- ${p.name}${gradeTag}（${role}｜${followTag}｜关系：${tier.label}｜好感 ${p.entry.affection}${bondInfo}｜状态：${p.activity}${hooks}）`);
      if (p.entry.isProduced) {
        const bondLine = freeBondContextLine(p.entry);
        if (bondLine) lines.push(bondLine);
        const songLine = freeSongContextLine(p.entry);
        if (songLine) lines.push(songLine);
        const debutLine = debutContextLine(p.entry, { day: state.day, clockMinutes: clampMinutes(state.clockMinutes) });
        if (debutLine) lines.push(debutLine);
      }
    }
    if (present.length >= 2) {
      lines.push(`【多人同场提醒】当前共有 ${present.length} 位偶像在场（${present.map((p) => p.name).join('、')}）。请让每位在场角色都保持存在感，切勿让正在与制作人同行的伙伴隐身或全程沉默——即使制作人正在和其中一人交谈，同场其他角色也应自然插话、附和或给出表情与反应。`);
      const firstYears = present.filter((p) => idolInfoById(p.idolId)?.grade === 1).map((p) => p.name);
      const thirdYears = present.filter((p) => idolInfoById(p.idolId)?.grade === 3).map((p) => p.name);
      if (firstYears.length >= 2 && !thirdYears.length) {
        lines.push(`【年级称呼铁律】在场的 ${firstYears.join('、')} 全都是高一同级生，彼此绝不可称呼对方为“学姐/前辈”（哪怕性格偏成熟温柔如秦谷美铃也是高一），请直呼名字或以同级生相称。`);
      } else if (thirdYears.length >= 2 && !firstYears.length) {
        lines.push(`【年级称呼铁律】在场的 ${thirdYears.join('、')} 全都是高三同班同级生，彼此是同辈，不叫“学姐/前辈”。`);
      } else if (firstYears.length && thirdYears.length) {
        lines.push(`【年级称呼铁律】高三前辈：${thirdYears.join('、')}；高一后辈：${firstYears.join('、')}。只有高一称呼高三才用“学姐/前辈”；同年级之间${firstYears.length >= 2 ? `（如 ${firstYears.join('与')} 都是高一同级生）` : ''}绝不可互相称呼学姐或前辈。`);
      }
      const relBlock = buildPresentRelationsContext(state, present.map((p) => p.idolId));
      if (relBlock) lines.push('', relBlock);
    }
  }

  if (reminders.length) {
    lines.push('', ...reminders);
  }

  // Active quests & key items factual guardrails so off-quest idols never hijack quest items/truths
  const activeQuests = (state.quests || []).filter((q) => q.status === 'active').slice(0, 6);
  const presentIds = new Set(present.map((p) => p.idolId));
  const activeBondHere = activeQuests.filter((q) => {
    if (q.type !== 'bond') return false;
    const targetId = q.bondTargetId || q.keyActors?.[0];
    return presentIds.has(targetId) && Boolean(state.roster?.[targetId]?.isProduced);
  });
  const activeNonBond = activeQuests.filter((q) => q.type !== 'bond');

  if (activeBondHere.length) {
    lines.push('', '【等着观看的羁绊剧情】');
    for (const q of activeBondHere) {
      const targetId = q.bondTargetId || q.keyActors?.[0];
      const target = state.roster?.[targetId];
      const status = freeBondStatus(target);
      if (!status.rank) continue;
      lines.push(`- ${target.name}的羁绊剧情《${status.rank.title}》还没演。玩家会单独观看这一话，闲聊里不要提前把这一话的心事和转变演完，也不要在 <world_delta> 里结束它。`);
    }
  }

  if ((state.keyItems || []).length || activeNonBond.length) {
    lines.push('', '【当前激活任务与关键道具事实约束（严禁篡改归属或让无关角色冒领）】');
    if ((state.keyItems || []).length) {
      lines.push(`制作人随身携带的任务关键道具：${state.keyItems.map((i) => `「${i.name}」`).join('、')}`);
    }
    for (const q of activeNonBond.slice(0, 4)) {
      const step = q.steps?.[q.currentStepIndex];
      const actorNames = (q.keyActors || []).map((id) => idolInfoById(id)?.name || id).join('、');
      lines.push(`- 任务「${q.title}」｜关键人物：${actorNames || '无'}｜当前步骤：${step?.summary || q.surfaceGoal}｜幕后真相（供AI保密参考，切勿直白剧透）：${q.hiddenTruth}`);
    }
    lines.push('铁律：非上述「关键人物」的在场偶像绝不可冒领任务道具或编造自己是失主/当事人！若制作人向无关偶像打听，对方应自然表示不是自己的、不太清楚，或建议按当前步骤去查线索。');
    lines.push('提前解决允许：若上述「关键人物」本人就在当前场景，且制作人直接拿出对应道具交付或当面解决了核心问题，可顺理成章提前完成任务，并在 <world_delta> 中填 "quest_resolve": ["任务标题"]（会直接结案并扣除道具、发放奖励）。');
  }

  // Completed quests: make sure AI knows they are ALREADY resolved so it never repeats them
  const completedQuests = (state.quests || []).filter((q) => q.status === 'completed').slice(-8);
  if (completedQuests.length) {
    lines.push('', '【已完成任务（既成事实，严禁再当成未完成任务重复触发、索要道具或遗忘）】');
    for (const q of completedQuests) {
      const actorNames = (q.keyActors || []).map((id) => idolInfoById(id)?.name || id).join('、');
      const how = q.lastChoice ? `｜解决方式：${q.lastChoice}` : '';
      lines.push(`- [已完成]「${q.title}」｜相关人物：${actorNames || '无'}${how}`);
    }
  }

  // Persistent story memory: earlier summarized batches + full text of the most recent 10 turns
  const presentIdSet = new Set(present.map((p) => p.idolId));
  const recentPhotos = normalizePhotoPosts(state.photoPosts)
    .filter((p) => p.idolId && presentIdSet.has(p.idolId))
    .slice(0, 2);
  if (recentPhotos.length) {
    lines.push('', '【最近一起拍的初星圈照片（在场偶像记得这些照片与修图，对话中可自然提及或延续吐槽）】');
    for (const ph of recentPhotos) {
      const cap = ph.caption ? `｜配文：「${ph.caption}」` : '';
      const react = ph.idolReaction ? `｜她当时的反应：${ph.idolReaction}` : '';
      lines.push(`- [第${ph.day}日 ${ph.timeLabel} · ${ph.locationLabel}] ${ph.idolName}（${ph.metaSummary || '拍立得合影'}）${cap}${react}`);
    }
  }

  const mem = normalizeStoryMemory(state.storyMemory);
  if (mem.summaries.length) {
    lines.push('', '【前情剧情总结（早先经历，请保持剧情与人际记忆连贯）】');
    for (const s of mem.summaries) {
      lines.push(`- [${s.range}] ${s.text}`);
    }
  }
  if (mem.recentTurns.length) {
    const windowTurns = mem.recentTurns.slice(-STORY_MEMORY_WINDOW);
    lines.push('', `【最近剧情全文记录（最近 ${windowTurns.length} 幕，严禁遗忘刚才说过的话与发生的事）】`);
    for (const t of windowTurns) {
      lines.push(`[第${t.index}幕｜第${t.day}日 ${t.clock}｜${t.location}]`);
      if (t.playerText) lines.push(`制作人：${t.playerText}`);
      lines.push(t.text);
    }
  }

  // Multi-route jealousy / love-triangle tension hint when >=2 lovers/crushes share the scene
  if (state.settings?.romanceMode === 'poly') {
    const romanticPresent = present.filter((p) => p.entry.isLover || p.entry.cohabiting || (Number(p.entry.affection) || 0) >= 70);
    if (romanticPresent.length >= 2) {
      lines.push(
        '',
        `[修罗场氛围] 当前场景同时有 ${romanticPresent.map((p) => `${p.name}（${relationTierFor(p.entry).label}）`).join('、')} 在场。请按各自性格自然演出微妙的醋意、暗中试探或互相较劲的校园修罗场张力（保持日常轻喜剧与心动尺度）。`,
      );
    }
  }

  const moveHint = detectPlayerMoveHint(playerText, state);
  if (moveHint) {
    lines.push('', moveHint);
  }

  lines.push(
    '',
    '【自由沙盒状态增量协议（可选）】',
    '在全部 <beat> 与 <choice>...</choice> 之后，如发生时间流逝、角色离场、约定未来去向、同行变化或好感变动，再另起一行输出一个 <world_delta>{...}</world_delta> JSON（注意：<world_delta> 不可替代 <choice>，每轮依然必须输出包含 4 个 <option> 的 <choice>）：',
    '- time_cost_mins：本轮真实流逝分钟数（闲聊 5~15，深聊/活动 15~45）；',
    '- departed：本轮明确告辞离开的角色数组，如 [{"idol":"十王星南","to":"outing_shopping","activity":"去商店街"}]；',
    '- schedules（L2 时段定位标签）：让对应偶像在指定时间段内稳定待在对应地点，期间不会被日常表拉回别处（把偶像送到某地、偶像留驻上课/训练或口头约定去向时务必输出）。支持中文地名或 locationId；from 可省略（默认当前时间），until 可填时钟或用 duration_mins 指定分钟数，如 [{"idol":"秦谷美铃","location":"偶像科教室","from":"09:30","until":"12:00","activity":"在教室上课休息"}]；',
    '- stay_here：若本轮对话中某位偶像明确决定留在当前地点（如把同行伙伴送到目的地后她留下上课/休息），填数组，如 [{"idol":"秦谷美铃","activity":"留在教室休息","until":"12:00"}]——会自动解除同行状态并写入该时段的 L2 在场安排，之后你离开再回来她依然在原地；',
    '- companion_join / companion_leave：加入或结束同行的角色名数组（结束同行且未离场时也会自动留在原地，不会瞬移消失）；',
    '- move_with：若本轮对话决定立刻动身前往另一地点，填目标中文地名或 locationId（如 "咖啡馆" / "食堂" / "舞蹈室"；若未获得目标 background ID，先只演完当前地点的起身告别，系统会自动查表切场并衔接抵达剧情）；',
    '- affection_deltas：个人好感变动对象，如 {"藤田琴音": 2}（所有偶像均可上涨）；',
    '- bond_deltas：担当羁绊变动对象，如 {"秦谷美铃": 2}（仅对已签约的正式担当生效）；',
    '- memory_hooks：值得长期记住的共同经历短词条，如 [{"idol":"藤田琴音","text":"在食堂一起吃了特价套餐"}]；',
    '- relation_deltas：若本轮多位偶像同场互动影响了她们彼此间的关系，填数组，如 [{"pair":["秦谷美铃","藤田琴音"],"affinity":4,"tension":-1,"tag":"聊得来的同校朋友","note":"在教室交流了打工与午睡心得"}]（tag 仅在关系有实质转折时填写）；',
    '- quest_resolve / quest_advance：若本轮对话中制作人已提前当面完成某个激活任务（或推进了当前步骤），填对应任务标题或 ID 数组，如 ["旋风酱钥匙扣的失主"]。',
  );

  return lines.join('\n');
}
