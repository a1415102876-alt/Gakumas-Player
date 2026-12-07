/**
 * 初星大乱斗（Hatsuboshi Smash）——纯逻辑平台格斗核心引擎。
 * 极简骨架：左右移动 + 二段跳 + 站立A / 横向A / 空中A + 普通B / 上+B返场 + 闪避。
 * 击飞公式：击飞初速度 = 招式基础击飞 + (当前伤害百分比 × 招式倍率)。
 */

export const SMASH_WORLD = Object.freeze({
  width: 960,
  height: 540,
  gravity: 1680,
  maxFallSpeed: 760,
  fastFallSpeed: 940,
  blastLeft: -170,
  blastRight: 1130,
  blastTop: -210,
  blastBottom: 670,
  fixedDt: 1 / 60,
});

export const SMASH_STAGES = Object.freeze({
  final: Object.freeze({
    id: 'final',
    name: '初星终点站',
    desc: '纯平主舞台，纯粹拼立回与击飞',
    theme: 'starlight',
    main: Object.freeze({ x: 180, y: 396, w: 600, h: 34 }),
    platforms: Object.freeze([]),
    spawns: Object.freeze([
      Object.freeze({ x: 340, y: 396, facing: 1 }),
      Object.freeze({ x: 620, y: 396, facing: -1 }),
    ]),
  }),
  battlefield: Object.freeze({
    id: 'battlefield',
    name: '初星战场',
    desc: '经典双浮空平台，增加跳跃与立体博弈',
    theme: 'campus',
    main: Object.freeze({ x: 195, y: 404, w: 570, h: 34 }),
    platforms: Object.freeze([
      Object.freeze({ x: 255, y: 288, w: 165, h: 14 }),
      Object.freeze({ x: 540, y: 288, w: 165, h: 14 }),
    ]),
    spawns: Object.freeze([
      Object.freeze({ x: 340, y: 404, facing: 1 }),
      Object.freeze({ x: 620, y: 404, facing: -1 }),
    ]),
  }),
});

export const SMASH_FIGHTERS = Object.freeze({
  hatsumi: Object.freeze({
    id: 'hatsumi',
    name: '初美酱',
    title: '星光平衡型',
    sprite: 'hatsumi.png',
    color: '#ffbe2e',
    accent: '#ff4f9a',
    speed: 325,
    airSpeed: 285,
    jumpVel: 645,
    doubleJumpVel: 605,
    weight: 1.0,
    width: 56,
    height: 68,
    specialDesc: 'B 扔星星（远程弹幕） · 上+B 星光升空',
    moves: Object.freeze({
      jab: Object.freeze({
        id: 'jab', label: '站立A·星杖快挥', row: 2,
        startup: 0.07, active: 0.11, recovery: 0.14,
        damage: 7, baseKb: 210, kbScale: 2.0, angle: 34,
        hitstop: 0.055, rangeX: 54, rangeY: 44, offsetX: 34, offsetY: -32,
      }),
      smash: Object.freeze({
        id: 'smash', label: '横向A·闪耀重击', row: 2,
        startup: 0.16, active: 0.12, recovery: 0.24,
        damage: 14, baseKb: 340, kbScale: 4.3, angle: 30,
        hitstop: 0.095, rangeX: 68, rangeY: 50, offsetX: 44, offsetY: -34,
        lungeX: 140,
      }),
      air: Object.freeze({
        id: 'air', label: '空中A·流星回旋', row: 2,
        startup: 0.08, active: 0.14, recovery: 0.16,
        damage: 10, baseKb: 255, kbScale: 3.1, angle: 42,
        hitstop: 0.07, rangeX: 62, rangeY: 54, offsetX: 28, offsetY: -32,
      }),
      special: Object.freeze({
        id: 'special', label: '普通B·扔星星', row: 3,
        startup: 0.14, active: 0.08, recovery: 0.24,
        projectile: Object.freeze({
          kind: 'star', speed: 540, life: 1.05, radius: 16,
          damage: 9, baseKb: 215, kbScale: 2.35, angle: 38, hitstop: 0.06,
          color: '#ffe047', glow: '#ff6ca8',
        }),
      }),
      upB: Object.freeze({
        id: 'upB', label: '上+B·星光升空', row: 4,
        startup: 0.06, active: 0.26, recovery: 0.18,
        damage: 9, baseKb: 260, kbScale: 2.5, angle: 74,
        hitstop: 0.065, rangeX: 58, rangeY: 64, offsetX: 10, offsetY: -38,
        riseVy: -735, riseVx: 230,
      }),
    }),
  }),
  pinya: Object.freeze({
    id: 'pinya',
    name: '皮喵',
    title: '霸体重量级',
    sprite: 'pinya.png',
    color: '#6ad13a',
    accent: '#ff8a2a',
    speed: 278,
    airSpeed: 242,
    jumpVel: 615,
    doubleJumpVel: 580,
    weight: 1.18,
    width: 62,
    height: 70,
    specialDesc: 'B 霸体冲撞（抗击飞重创） · 上+B 旋风升空',
    moves: Object.freeze({
      jab: Object.freeze({
        id: 'jab', label: '站立A·皮喵拍击', row: 2,
        startup: 0.09, active: 0.12, recovery: 0.16,
        damage: 9, baseKb: 235, kbScale: 2.3, angle: 36,
        hitstop: 0.065, rangeX: 54, rangeY: 46, offsetX: 34, offsetY: -34,
      }),
      smash: Object.freeze({
        id: 'smash', label: '横向A·巨力铁头功', row: 2,
        startup: 0.20, active: 0.13, recovery: 0.27,
        damage: 18, baseKb: 385, kbScale: 4.85, angle: 28,
        hitstop: 0.10, rangeX: 70, rangeY: 54, offsetX: 44, offsetY: -34,
        lungeX: 160,
      }),
      air: Object.freeze({
        id: 'air', label: '空中A·泰山压顶', row: 2,
        startup: 0.10, active: 0.15, recovery: 0.18,
        damage: 13, baseKb: 295, kbScale: 3.55, angle: 38,
        hitstop: 0.08, rangeX: 64, rangeY: 56, offsetX: 28, offsetY: -32,
      }),
      special: Object.freeze({
        id: 'special', label: '普通B·霸体冲撞', row: 3,
        startup: 0.15, active: 0.24, recovery: 0.26,
        damage: 16, baseKb: 360, kbScale: 4.2, angle: 30,
        hitstop: 0.095, rangeX: 66, rangeY: 54, offsetX: 34, offsetY: -34,
        dashVx: 470, superArmor: true,
      }),
      upB: Object.freeze({
        id: 'upB', label: '上+B·旋风升空', row: 4,
        startup: 0.07, active: 0.28, recovery: 0.18,
        damage: 10, baseKb: 270, kbScale: 2.6, angle: 76,
        hitstop: 0.07, rangeX: 64, rangeY: 64, offsetX: 8, offsetY: -36,
        riseVy: -725, riseVx: 215,
      }),
    }),
  }),
  devil: Object.freeze({
    id: 'devil',
    name: '小恶魔',
    title: '暗影牵制型',
    sprite: 'devil.png',
    color: '#b84bff',
    accent: '#ff499e',
    speed: 340,
    airSpeed: 308,
    jumpVel: 655,
    doubleJumpVel: 620,
    weight: 0.94,
    width: 54,
    height: 62,
    specialDesc: 'B 暗影火球（高速穿刺） · 上+B 暗黑龙卷',
    moves: Object.freeze({
      jab: Object.freeze({
        id: 'jab', label: '站立A·三叉戟突刺', row: 2,
        startup: 0.06, active: 0.11, recovery: 0.13,
        damage: 7, baseKb: 215, kbScale: 2.1, angle: 35,
        hitstop: 0.055, rangeX: 60, rangeY: 44, offsetX: 38, offsetY: -32,
      }),
      smash: Object.freeze({
        id: 'smash', label: '横向A·暗影弧斩', row: 2,
        startup: 0.15, active: 0.12, recovery: 0.23,
        damage: 15, baseKb: 350, kbScale: 4.45, angle: 30,
        hitstop: 0.09, rangeX: 74, rangeY: 52, offsetX: 46, offsetY: -34,
        lungeX: 155,
      }),
      air: Object.freeze({
        id: 'air', label: '空中A·恶魔空袭', row: 2,
        startup: 0.07, active: 0.14, recovery: 0.15,
        damage: 11, baseKb: 275, kbScale: 3.35, angle: 32,
        hitstop: 0.075, rangeX: 66, rangeY: 52, offsetX: 34, offsetY: -30,
      }),
      special: Object.freeze({
        id: 'special', label: '普通B·暗影火球', row: 3,
        startup: 0.13, active: 0.08, recovery: 0.22,
        projectile: Object.freeze({
          kind: 'fireball', speed: 610, life: 0.95, radius: 15,
          damage: 10, baseKb: 235, kbScale: 2.55, angle: 34, hitstop: 0.065,
          color: '#e65cff', glow: '#7f1fff',
        }),
      }),
      upB: Object.freeze({
        id: 'upB', label: '上+B·暗黑龙卷', row: 4,
        startup: 0.06, active: 0.26, recovery: 0.17,
        damage: 10, baseKb: 275, kbScale: 2.7, angle: 72,
        hitstop: 0.07, rangeX: 60, rangeY: 66, offsetX: 10, offsetY: -36,
        riseVy: -760, riseVx: 250,
      }),
    }),
  }),
  hamster: Object.freeze({
    id: 'hamster',
    name: '仓鼠',
    title: '极速突进型',
    sprite: 'hamster.png',
    color: '#d98a42',
    accent: '#ffcf54',
    speed: 368,
    airSpeed: 325,
    jumpVel: 670,
    doubleJumpVel: 635,
    weight: 0.9,
    width: 52,
    height: 60,
    specialDesc: 'B 仓鼠滚球突进（高速冲锋） · 上+B 旋风跳跃',
    moves: Object.freeze({
      jab: Object.freeze({
        id: 'jab', label: '站立A·连环小拳', row: 2,
        startup: 0.05, active: 0.10, recovery: 0.11,
        damage: 6, baseKb: 195, kbScale: 1.9, angle: 40,
        hitstop: 0.05, rangeX: 50, rangeY: 42, offsetX: 30, offsetY: -30,
      }),
      smash: Object.freeze({
        id: 'smash', label: '横向A·飞踢击飞', row: 2,
        startup: 0.13, active: 0.11, recovery: 0.21,
        damage: 13, baseKb: 335, kbScale: 4.25, angle: 32,
        hitstop: 0.085, rangeX: 64, rangeY: 48, offsetX: 40, offsetY: -30,
        lungeX: 190,
      }),
      air: Object.freeze({
        id: 'air', label: '空中A·疾风回旋踢', row: 2,
        startup: 0.06, active: 0.13, recovery: 0.14,
        damage: 10, baseKb: 265, kbScale: 3.3, angle: 30,
        hitstop: 0.07, rangeX: 58, rangeY: 48, offsetX: 30, offsetY: -30,
      }),
      special: Object.freeze({
        id: 'special', label: '普通B·滚球突进', row: 3,
        startup: 0.10, active: 0.22, recovery: 0.22,
        damage: 12, baseKb: 300, kbScale: 3.4, angle: 34,
        hitstop: 0.08, rangeX: 60, rangeY: 48, offsetX: 28, offsetY: -30,
        dashVx: 560, superArmor: false,
      }),
      upB: Object.freeze({
        id: 'upB', label: '上+B·旋风跳跃', row: 4,
        startup: 0.05, active: 0.25, recovery: 0.16,
        damage: 8, baseKb: 250, kbScale: 2.4, angle: 74,
        hitstop: 0.06, rangeX: 56, rangeY: 62, offsetX: 8, offsetY: -34,
        riseVy: -770, riseVx: 265,
      }),
    }),
  }),
});

export const FIGHTER_LIST = Object.freeze(Object.values(SMASH_FIGHTERS));
export const STAGE_LIST = Object.freeze(Object.values(SMASH_STAGES));

/**
 * 13 位偶像的 AI 段位与打法人设。
 * 无论人设如何，AI 都内置最高优先级“防自杀返场指令”。
 */
export const IDOL_SMASH_PROFILES = Object.freeze({
  花海咲季: Object.freeze({
    rank: '大象段位', tier: 4, styleLabel: '横向重击狂人', preferredFighter: 'pinya',
    aggression: 0.90, smashBias: 0.78, specialBias: 0.42, edgeGuard: 0.30, dodgeRate: 0.20,
    reactionMs: 110, attackCooldownMs: 155, idleChance: 0.0, whiffChance: 0.0,
    intro: '「哼哼，让你见识一下姐姐的蓄力重击！」',
  }),
  葛城莉莉娅: Object.freeze({
    rank: '传奇猛犸', tier: 5, styleLabel: '场外截杀大师', preferredFighter: 'devil',
    aggression: 0.84, smashBias: 0.48, specialBias: 0.48, edgeGuard: 0.90, dodgeRate: 0.72,
    reactionMs: 75, attackCooldownMs: 105, idleChance: 0.0, whiffChance: 0.0,
    intro: '「对、对不起前辈……拿起手柄就忍不住认真起来了！」',
  }),
  藤田琴音: Object.freeze({
    rank: '黄金仓鼠', tier: 1, styleLabel: '连招抢攻型', preferredFighter: 'hamster',
    aggression: 0.62, smashBias: 0.30, specialBias: 0.42, edgeGuard: 0.08, dodgeRate: 0.12,
    reactionMs: 260, attackCooldownMs: 500, idleChance: 0.20, whiffChance: 0.14,
    intro: '「这次绝对不会输给制作人！输了要请可乐饼哦！」',
  }),
  月村手毬: Object.freeze({
    rank: '白金孤狼', tier: 3, styleLabel: '上头追击型', preferredFighter: 'devil',
    aggression: 0.80, smashBias: 0.56, specialBias: 0.44, edgeGuard: 0.48, dodgeRate: 0.36,
    reactionMs: 140, attackCooldownMs: 225, idleChance: 0.04, whiffChance: 0.0,
    intro: '「……只是陪你玩一局而已，我可不会放水。」',
  }),
  秦谷美铃: Object.freeze({
    rank: '黄金仓鼠', tier: 1, styleLabel: '稳健防反型', preferredFighter: 'hatsumi',
    aggression: 0.44, smashBias: 0.28, specialBias: 0.45, edgeGuard: 0.08, dodgeRate: 0.28,
    reactionMs: 265, attackCooldownMs: 540, idleChance: 0.24, whiffChance: 0.10,
    intro: '「慢悠悠地打一局吧～制作人可别太着急哦。」',
  }),
  花海佑芽: Object.freeze({
    rank: '热血幼狮', tier: 2, styleLabel: '直球突进型', preferredFighter: 'hamster',
    aggression: 0.82, smashBias: 0.50, specialBias: 0.52, edgeGuard: 0.16, dodgeRate: 0.14,
    reactionMs: 195, attackCooldownMs: 340, idleChance: 0.10, whiffChance: 0.08,
    intro: '「哇哦！我要像姐姐一样一口气把制作人轰飞！」',
  }),
  筱泽广: Object.freeze({
    rank: '黄金仓鼠', tier: 1, styleLabel: '走位牵制型', preferredFighter: 'hatsumi',
    aggression: 0.48, smashBias: 0.26, specialBias: 0.55, edgeGuard: 0.10, dodgeRate: 0.22,
    reactionMs: 280, attackCooldownMs: 520, idleChance: 0.22, whiffChance: 0.14,
    intro: '「胜率计算完毕……手速如果跟不上，也会很有趣。」',
  }),
  仓本千奈: Object.freeze({
    rank: '萌新小鸡', tier: 0, styleLabel: '手忙脚乱型', preferredFighter: 'hatsumi',
    aggression: 0.42, smashBias: 0.20, specialBias: 0.40, edgeGuard: 0.0, dodgeRate: 0.0,
    reactionMs: 370, attackCooldownMs: 780, idleChance: 0.36, whiffChance: 0.28,
    intro: '「哈哇哇～老师请手下留情！我要出绝招啦！」',
  }),
  十王星南: Object.freeze({
    rank: '萌新小鸡', tier: 0, styleLabel: '一番星(苦手)', preferredFighter: 'hatsumi',
    aggression: 0.48, smashBias: 0.26, specialBias: 0.38, edgeGuard: 0.0, dodgeRate: 0.04,
    reactionMs: 350, attackCooldownMs: 720, idleChance: 0.32, whiffChance: 0.26,
    intro: '「作为一番星，游戏也绝不会示弱……不许放水哦！」',
  }),
  紫云清夏: Object.freeze({
    rank: '白金孤狼', tier: 3, styleLabel: '街机达人型', preferredFighter: 'hamster',
    aggression: 0.78, smashBias: 0.48, specialBias: 0.44, edgeGuard: 0.56, dodgeRate: 0.48,
    reactionMs: 130, attackCooldownMs: 215, idleChance: 0.03, whiffChance: 0.0,
    intro: '「Pっち，这局我赢了就请我喝奶茶吧♪」',
  }),
  有村麻央: Object.freeze({
    rank: '白金孤狼', tier: 3, styleLabel: '正统强攻型', preferredFighter: 'pinya',
    aggression: 0.82, smashBias: 0.62, specialBias: 0.40, edgeGuard: 0.42, dodgeRate: 0.40,
    reactionMs: 135, attackCooldownMs: 220, idleChance: 0.03, whiffChance: 0.0,
    intro: '「堂堂正正来一局吧，制作人！」',
  }),
  姬崎莉波: Object.freeze({
    rank: '热血幼狮', tier: 2, styleLabel: '温柔防反型', preferredFighter: 'hatsumi',
    aggression: 0.54, smashBias: 0.34, specialBias: 0.46, edgeGuard: 0.20, dodgeRate: 0.38,
    reactionMs: 190, attackCooldownMs: 360, idleChance: 0.12, whiffChance: 0.05,
    intro: '「手指不要按太用力哦？那么姐姐要出招啦～」',
  }),
  雨夜燕: Object.freeze({
    rank: '白金孤狼', tier: 3, styleLabel: '冷酷抓破绽型', preferredFighter: 'devil',
    aggression: 0.80, smashBias: 0.56, specialBias: 0.46, edgeGuard: 0.54, dodgeRate: 0.46,
    reactionMs: 130, attackCooldownMs: 210, idleChance: 0.03, whiffChance: 0.0,
    intro: '「我绝不接受第二名。来吧，分出胜负。」',
  }),
});

export function getIdolSmashProfile(idolId = '藤田琴音') {
  return IDOL_SMASH_PROFILES[idolId] || IDOL_SMASH_PROFILES['藤田琴音'];
}

/**
 * 极简击飞公式：击飞初速度 = 招式基础击飞 + (当前伤害百分比 × 招式倍率)，再按角色体重微调。
 */
export function computeKnockbackSpeed(damagePercent, move, weight = 1.0) {
  const pct = Math.max(0, Number(damagePercent) || 0);
  const base = Number(move?.baseKb) || 200;
  const scale = Number(move?.kbScale) || 2.0;
  const w = Math.max(0.65, Number(weight) || 1.0);
  return (base + pct * scale) / w;
}

function createFighterState({ slot, fighterId, label, spawn, stocks }) {
  const def = SMASH_FIGHTERS[fighterId] || SMASH_FIGHTERS.hatsumi;
  return {
    slot,
    fighterId: def.id,
    label: label || def.name,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    facing: spawn.facing,
    onGround: true,
    onPlatform: false,
    jumpsLeft: 2,
    upBUsed: false,
    damage: 0,
    stocks,
    maxStocks: stocks,
    state: 'idle', // idle | run | jump | attack | hitstun | dodge | dead
    stateTimer: 0,
    moveId: '',
    moveElapsed: 0,
    moveHitApplied: false,
    moveSpawnedProj: false,
    hitstun: 0,
    invuln: 0,
    dodgeCooldown: 0,
    dropThroughTimer: 0,
    animTime: 0,
    flashTimer: 0,
    lastHitBy: '',
    prevJump: false,
    prevAttack: false,
    prevSpecial: false,
    prevDodge: false,
    ai: {
      thinkTimer: 0,
      attackCooldown: 0,
      idleTimer: 0,
      desiredMove: 0,
      recovering: false,
      edgeGuarding: false,
    },
  };
}

export function createSmashMatch({
  playerFighter = 'hatsumi',
  aiFighter = '',
  idolId = '藤田琴音',
  idolLabel = '',
  aiProfile = null,
  stageId = 'battlefield',
  stocks = 2,
} = {}) {
  const profile = aiProfile || getIdolSmashProfile(idolId);
  const stage = SMASH_STAGES[stageId] || SMASH_STAGES.battlefield;
  const chosenAi = SMASH_FIGHTERS[aiFighter] ? aiFighter : profile.preferredFighter;
  const p1 = createFighterState({
    slot: 0,
    fighterId: SMASH_FIGHTERS[playerFighter] ? playerFighter : 'hatsumi',
    label: '制作人',
    spawn: stage.spawns[0],
    stocks,
  });
  const p2 = createFighterState({
    slot: 1,
    fighterId: chosenAi,
    label: idolLabel || idolId || '偶像',
    spawn: stage.spawns[1],
    stocks,
  });
  return {
    stageId: stage.id,
    idolId,
    profile,
    time: 0,
    hitstop: 0,
    shakeTime: 0,
    shakePower: 0,
    koFlash: 0,
    banner: { text: 'READY… GO!', timer: 1.1 },
    done: false,
    winner: '', // 'player' | 'idol'
    fighters: [p1, p2],
    projectiles: [],
    particles: [],
    fx: [],
    koRounds: [], // Compatible with CONSOLE_GAME rounds: { player, idol, result, detail }
    events: [],   // Frame events for audio/UI ('hit', 'smash', 'jump', 'proj', 'ko', 'dodge', 'armor')
  };
}

function getMoveDef(fighter) {
  const def = SMASH_FIGHTERS[fighter.fighterId];
  return def?.moves?.[fighter.moveId] || null;
}

function startMove(fighter, moveId, match) {
  const def = SMASH_FIGHTERS[fighter.fighterId];
  const move = def?.moves?.[moveId];
  if (!move) return false;
  fighter.state = 'attack';
  fighter.moveId = moveId;
  fighter.moveElapsed = 0;
  fighter.moveHitApplied = false;
  fighter.moveSpawnedProj = false;
  if (moveId === 'upB') {
    fighter.upBUsed = true;
    fighter.onGround = false;
    fighter.vy = move.riseVy || -730;
    fighter.vx = fighter.facing * (move.riseVx || 220);
    match.events.push({ type: 'jump', slot: fighter.slot, upB: true });
    spawnBurst(match, fighter.x, fighter.y - 24, def.color, 10, 170);
  } else if (move.lungeX && fighter.onGround) {
    fighter.vx = fighter.facing * move.lungeX;
  } else if (move.dashVx) {
    fighter.vx = fighter.facing * move.dashVx;
    if (move.superArmor) match.events.push({ type: 'armor', slot: fighter.slot });
  }
  return true;
}

function spawnFx(match, kind, x, y, { scale = 1, duration = 0.24 } = {}) {
  if (!Array.isArray(match.fx)) match.fx = [];
  match.fx.push({ kind, x, y, age: 0, duration, scale });
}

function spawnBurst(match, x, y, color, count = 10, speed = 220) {
  for (let i = 0; i < count; i += 1) {
    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const s = speed * (0.45 + Math.random() * 0.75);
    match.particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: 0.22 + Math.random() * 0.24,
      maxLife: 0.46,
      size: 3 + Math.random() * 5,
      color,
    });
  }
}

/**
 * AI 决策：最高优先级是“防自杀返场”，其次才是按偶像人设进攻/截杀/闪避。
 */
export function computeSmashAiInput(match, aiIndex = 1, dt = SMASH_WORLD.fixedDt) {
  const self = match.fighters[aiIndex];
  const foe = match.fighters[1 - aiIndex];
  const stage = SMASH_STAGES[match.stageId];
  const profile = match.profile || getIdolSmashProfile(match.idolId);
  const input = { left: false, right: false, up: false, down: false, jump: false, attack: false, special: false, dodge: false };

  if (!self || self.state === 'dead' || match.done) return input;

  const main = stage.main;
  const center = main.x + main.w / 2;
  const safeLeft = main.x + 16;
  const safeRight = main.x + main.w - 16;
  const offLeft = self.x < safeLeft;
  const offRight = self.x > safeRight;
  const offStage = offLeft || offRight;
  const falling = self.vy > -65 || self.y > main.y + 8;

  // ====== 最高优先级：防自杀返场逻辑 ======
  if (offStage && (falling || self.y > main.y - 24)) {
    self.ai.recovering = true;
    self.ai.edgeGuarding = false;
    if (self.x < center) input.right = true;
    else input.left = true;

    // 已经掉到台面附近或往下坠：依次触发 二段跳 → 上+B 返场
    if (self.y > main.y - 40 && self.vy > -30) {
      if (self.jumpsLeft > 0 && !self.prevJump) {
        input.jump = true;
      } else if (!self.upBUsed && self.y > main.y - 10) {
        input.up = true;
        input.special = true;
      }
    } else if (self.y > main.y + 45 && !self.upBUsed) {
      input.up = true;
      input.special = true;
    }
    return input;
  }

  // 刚从场外拉回但高度仍低于主平台边缘，继续往中心拉
  if (offStage && self.y > main.y - 6) {
    self.ai.recovering = true;
    if (self.x < center) input.right = true;
    else input.left = true;
    return input;
  }
  self.ai.recovering = false;

  if (!foe || foe.state === 'dead') {
    // 回到台中心等待对手复活
    if (Math.abs(self.x - center) > 40) {
      if (self.x < center) input.right = true;
      else input.left = true;
    }
    return input;
  }

  self.ai.attackCooldown = Math.max(0, (self.ai.attackCooldown || 0) - dt);
  self.ai.idleTimer = Math.max(0, (self.ai.idleTimer || 0) - dt);

  const tier = Number.isFinite(profile.tier) ? profile.tier : 2;
  const attackCdBase = (Number(profile.attackCooldownMs) || (760 - tier * 130)) / 1000;
  const idleChance = Number.isFinite(profile.idleChance) ? profile.idleChance : Math.max(0, 0.34 - tier * 0.08);
  const whiffChance = Number.isFinite(profile.whiffChance) ? profile.whiffChance : Math.max(0, 0.26 - tier * 0.08);

  // 检查是否应该防身闪避（对手正在近距离出招或火球飞来）
  const dx = foe.x - self.x;
  const dy = foe.y - self.y;
  const dist = Math.hypot(dx, dy);
  const incomingThreat = (foe.state === 'attack' && dist < 96)
    || match.projectiles.some((p) => p.owner !== self.slot && Math.hypot(p.x - self.x, p.y - (self.y - 32)) < 82);

  self.ai.thinkTimer -= dt;
  const canThinkNow = self.ai.thinkTimer <= 0;
  if (canThinkNow) {
    const jitter = 0.75 + Math.random() * 0.5;
    self.ai.thinkTimer = Math.max(0.06, ((Number(profile.reactionMs) || 180) / 1000) * jitter);

    if (incomingThreat && self.dodgeCooldown <= 0 && Math.random() < (Number(profile.dodgeRate) || 0)) {
      input.dodge = true;
      return input;
    }

    // 低段位会有明显发呆/犹豫窗口，给玩家留出舒适的连段与反击空间
    if (idleChance > 0 && Math.random() < idleChance) {
      self.ai.idleTimer = 0.22 + Math.random() * (0.28 + (2 - Math.min(2, tier)) * 0.14);
      self.ai.desiredMove = 0;
    } else {
      const desiredRange = SMASH_FIGHTERS[self.fighterId].moves.special.projectile ? 175 : 68;
      if (Math.abs(dx) > desiredRange) self.ai.desiredMove = dx > 0 ? 1 : -1;
      else if (Math.abs(dx) < 34) self.ai.desiredMove = dx > 0 ? 1 : -1;
      else self.ai.desiredMove = Math.random() < profile.aggression * 0.5 ? (dx > 0 ? 1 : -1) : 0;
    }

    // 莉莉娅等高封边人设：对手被打飞到场外并试图返场时，有条件地跳出封边补空中A
    const foeOffStage = foe.x < main.x - 10 || foe.x > main.x + main.w + 10;
    const foeNearEdge = foeOffStage && Math.abs(foe.x - center) < main.w * 0.68 && foe.y < main.y + 95;
    if (foeNearEdge && self.jumpsLeft >= 1 && !self.upBUsed && Math.random() < (Number(profile.edgeGuard) || 0)) {
      self.ai.edgeGuarding = true;
    } else {
      self.ai.edgeGuarding = false;
    }
  }

  // 执行封边（截杀）：只追到安全返场半径内，绝不跳崖自杀
  if (self.ai.edgeGuarding) {
    const foeOffLeft = foe.x < main.x;
    const targetX = foeOffLeft ? Math.max(main.x - 75, foe.x) : Math.min(main.x + main.w + 75, foe.x);
    if (self.x < targetX - 10) input.right = true;
    else if (self.x > targetX + 10) input.left = true;
    if (self.onGround && Math.abs(self.x - targetX) < 110) input.jump = true;
    if (!self.onGround && dist < 86 && self.ai.attackCooldown <= 0) {
      input.attack = true;
      self.ai.attackCooldown = attackCdBase * 0.7;
    }
    return input;
  }

  // 对手在场外但不封边时，高段位会守台边压制，低段位大多回中立等
  const foeFarOff = foe.x < main.x - 30 || foe.x > main.x + main.w + 30;
  if (foeFarOff) {
    const guardX = tier >= 2
      ? (foe.x < main.x ? main.x + 56 : main.x + main.w - 56)
      : center;
    if (self.x < guardX - 18) input.right = true;
    else if (self.x > guardX + 18) input.left = true;
    if (tier >= 2 && dist < 135 && self.ai.attackCooldown <= 0 && canThinkNow && Math.random() < 0.35) {
      input.special = true;
      self.ai.attackCooldown = attackCdBase * 1.1;
    }
    return input;
  }

  // 发呆窗口：低段位明显停顿（但不影响上面最高优先级的防自杀逻辑）
  if (self.ai.idleTimer > 0) return input;

  // 按思考周期更新的移动方向（避免低段位每帧机械黏人）
  if (self.ai.desiredMove > 0) input.right = true;
  else if (self.ai.desiredMove < 0) input.left = true;

  // 垂直高度差：段位越高越会跳台追击与快落
  if (canThinkNow) {
    if (dy < -70 && self.onGround && Math.random() < (0.12 + tier * 0.12)) {
      input.jump = true;
    } else if (dy > 75 && self.onPlatform && Math.random() < (0.10 + tier * 0.10)) {
      input.down = true;
    }
  }
  if (tier >= 4 && !self.onGround && self.vy > 80 && dy > 20 && !offStage) {
    input.down = true;
  }

  // 出招决策：受段位攻速冷却 attackCooldown 严格节流，彻底拉开 0~5 档的手感差距！
  if (self.ai.attackCooldown <= 0 && (self.state === 'idle' || self.state === 'run' || self.state === 'jump')) {
    const trailingBoost = self.stocks < foe.stocks ? 0.12 : 0;
    const aggr = Math.min(0.98, profile.aggression + trailingBoost);
    const triggerCooldown = (mult = 1) => {
      self.ai.attackCooldown = attackCdBase * mult * (0.75 + Math.random() * 0.5);
    };

    // 低段位偶尔会在距离稍远时提前挥空（露出破绽）
    if (whiffChance > 0 && canThinkNow && dist >= 88 && dist < 145 && Math.abs(dy) < 55 && Math.random() < whiffChance) {
      input.attack = true;
      triggerCooldown(1.25);
      return input;
    }

    if (dist < 82 && Math.abs(dy) < 58) {
      if (canThinkNow || (tier >= 4 && Math.random() < 0.25)) {
        if (!self.onGround) {
          input.attack = true;
          triggerCooldown(0.9);
        } else if (foe.damage >= (tier >= 3 ? 55 : 85) && Math.random() < profile.smashBias + (tier >= 4 ? 0.16 : 0)) {
          if (dx >= 0) input.right = true; else input.left = true;
          input.attack = true;
          triggerCooldown(1.1);
        } else if (Math.random() < profile.smashBias * 0.55) {
          if (dx >= 0) input.right = true; else input.left = true;
          input.attack = true;
          triggerCooldown(1.05);
        } else {
          input.left = false;
          input.right = false;
          input.attack = true;
          triggerCooldown(0.85);
        }
      }
    } else if (dist >= 82 && dist < 290 && Math.abs(dy) < 62 && canThinkNow) {
      if (Math.random() < profile.specialBias * (0.45 + aggr * 0.55)) {
        if (dx >= 0) input.right = true; else input.left = true;
        input.special = true;
        triggerCooldown(1.2);
      }
    }
  }

  return input;
}

function applyHit(match, attacker, defender, move, hitX, hitY) {
  if (defender.invuln > 0 || defender.state === 'dead') return false;
  const defSpec = SMASH_FIGHTERS[defender.fighterId];
  const activeDefMove = defender.state === 'attack' ? getMoveDef(defender) : null;
  const armored = Boolean(
    activeDefMove?.superArmor
    && defender.moveElapsed >= 0.04
    && defender.moveElapsed <= activeDefMove.startup + activeDefMove.active,
  );

  const dmg = Number(move.damage) || 8;
  defender.damage = Math.min(999, Math.round((defender.damage + (armored ? dmg * 0.5 : dmg)) * 10) / 10);
  defender.flashTimer = 0.14;
  defender.lastHitBy = move.label || move.id || 'attack';

  if (armored) {
    // 霸体吃伤但不被打飞、不进硬直！
    match.hitstop = Math.max(match.hitstop, 0.045);
    match.shakeTime = Math.max(match.shakeTime, 0.08);
    match.shakePower = Math.max(match.shakePower, 4);
    spawnBurst(match, hitX, hitY, '#ffcf54', 8, 160);
    spawnFx(match, 'guard', hitX, hitY, { scale: 1.05, duration: 0.24 });
    match.events.push({ type: 'armor', slot: defender.slot });
    return true;
  }

  const kbSpeed = computeKnockbackSpeed(defender.damage, move, defSpec.weight);
  const rad = ((Number(move.angle) || 35) * Math.PI) / 180;
  const dir = attacker.x <= defender.x ? 1 : -1;

  defender.vx = Math.cos(rad) * kbSpeed * dir;
  defender.vy = -Math.sin(rad) * kbSpeed;
  defender.onGround = false;
  defender.onPlatform = false;
  defender.state = 'hitstun';
  defender.moveId = '';
  defender.hitstun = Math.min(0.85, Math.max(0.14, kbSpeed / 1280));

  const hitstop = Math.min(0.10, Math.max(0.05, Number(move.hitstop) || 0.065));
  match.hitstop = Math.max(match.hitstop, hitstop);
  match.shakeTime = Math.max(match.shakeTime, hitstop + 0.06);
  match.shakePower = Math.max(match.shakePower, Math.min(14, kbSpeed / 65));

  const atkSpec = SMASH_FIGHTERS[attacker.fighterId];
  const heavy = kbSpeed > 420;
  spawnBurst(match, hitX, hitY, atkSpec.accent || '#ffbe2e', heavy ? 16 : 9, heavy ? 320 : 210);
  spawnFx(match, heavy ? 'heavy' : 'light', hitX, hitY, {
    scale: heavy ? 1.35 : 0.95,
    duration: heavy ? 0.28 : 0.20,
  });
  match.events.push({ type: heavy ? 'smash' : 'hit', slot: defender.slot, kb: kbSpeed });
  return true;
}

function updateFighter(match, fighter, foe, input, dt) {
  const def = SMASH_FIGHTERS[fighter.fighterId];
  const stage = SMASH_STAGES[match.stageId];

  fighter.animTime += dt;
  if (fighter.invuln > 0) fighter.invuln = Math.max(0, fighter.invuln - dt);
  if (fighter.dodgeCooldown > 0) fighter.dodgeCooldown = Math.max(0, fighter.dodgeCooldown - dt);
  if (fighter.flashTimer > 0) fighter.flashTimer = Math.max(0, fighter.flashTimer - dt);
  if (fighter.dropThroughTimer > 0) fighter.dropThroughTimer = Math.max(0, fighter.dropThroughTimer - dt);

  const jumpPressed = Boolean(input.jump) && !fighter.prevJump;
  const attackPressed = Boolean(input.attack) && !fighter.prevAttack;
  const specialPressed = Boolean(input.special) && !fighter.prevSpecial;
  const dodgePressed = Boolean(input.dodge) && !fighter.prevDodge;
  fighter.prevJump = Boolean(input.jump);
  fighter.prevAttack = Boolean(input.attack);
  fighter.prevSpecial = Boolean(input.special);
  fighter.prevDodge = Boolean(input.dodge);

  if (fighter.state === 'dead') {
    fighter.stateTimer -= dt;
    if (fighter.stateTimer <= 0 && !match.done) {
      const spawn = stage.spawns[fighter.slot];
      fighter.x = spawn.x;
      fighter.y = spawn.y - 110;
      fighter.vx = 0;
      fighter.vy = 0;
      fighter.facing = spawn.facing;
      fighter.damage = 0;
      fighter.jumpsLeft = 2;
      fighter.upBUsed = false;
      fighter.onGround = false;
      fighter.onPlatform = false;
      fighter.state = 'jump';
      fighter.invuln = 1.4;
      fighter.hitstun = 0;
      fighter.moveId = '';
    }
    return;
  }

  const dirInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);

  if (fighter.state === 'hitstun') {
    fighter.hitstun -= dt;
    // 轻微 DI（受击微调方向）
    fighter.vx += dirInput * 190 * dt;
    if (fighter.hitstun <= 0) {
      fighter.state = fighter.onGround ? 'idle' : 'jump';
    }
  } else if (fighter.state === 'dodge') {
    fighter.stateTimer -= dt;
    fighter.vx *= Math.pow(0.08, dt);
    if (fighter.stateTimer <= 0) {
      fighter.state = fighter.onGround ? 'idle' : 'jump';
    }
  } else if (fighter.state === 'attack') {
    const move = getMoveDef(fighter);
    if (!move) {
      fighter.state = fighter.onGround ? 'idle' : 'jump';
    } else {
      fighter.moveElapsed += dt;
      const total = move.startup + move.active + move.recovery;
      // 上+B 或 空中A 允许小幅空中微调
      if (fighter.moveId === 'upB' || fighter.moveId === 'air') {
        fighter.vx += dirInput * 260 * dt;
      } else if (move.dashVx && fighter.moveElapsed >= move.startup && fighter.moveElapsed <= move.startup + move.active) {
        fighter.vx = fighter.facing * move.dashVx;
      } else if (fighter.onGround) {
        fighter.vx *= Math.pow(0.02, dt);
      }

      // 发射弹幕（普通B）
      if (move.projectile && !fighter.moveSpawnedProj && fighter.moveElapsed >= move.startup) {
        fighter.moveSpawnedProj = true;
        match.projectiles.push({
          owner: fighter.slot,
          kind: move.projectile.kind,
          x: fighter.x + fighter.facing * 36,
          y: fighter.y - 34,
          vx: fighter.facing * move.projectile.speed,
          vy: 0,
          life: move.projectile.life,
          radius: move.projectile.radius,
          move: move.projectile,
          color: move.projectile.color,
          glow: move.projectile.glow,
          rot: 0,
        });
        match.events.push({ type: 'proj', slot: fighter.slot });
      }

      // 近战判定框
      if (!move.projectile && !fighter.moveHitApplied && fighter.moveElapsed >= move.startup && fighter.moveElapsed <= move.startup + move.active) {
        const hx = fighter.x + fighter.facing * (move.offsetX || 32);
        const hy = fighter.y + (move.offsetY || -32);
        const foeCenterY = foe.y - SMASH_FIGHTERS[foe.fighterId].height * 0.5;
        const hitW = (move.rangeX || 54) * 0.5 + SMASH_FIGHTERS[foe.fighterId].width * 0.45;
        const hitH = (move.rangeY || 48) * 0.5 + SMASH_FIGHTERS[foe.fighterId].height * 0.45;
        if (Math.abs(hx - foe.x) <= hitW && Math.abs(hy - foeCenterY) <= hitH) {
          fighter.moveHitApplied = true;
          applyHit(match, fighter, foe, move, (hx + foe.x) * 0.5, (hy + foeCenterY) * 0.5);
        }
      }

      if (fighter.moveElapsed >= total) {
        fighter.moveId = '';
        fighter.state = fighter.onGround ? 'idle' : 'jump';
      }
    }
  } else {
    // 可自由操作状态：移动 / 跳跃 / 闪避 / 出招
    if (dirInput !== 0) fighter.facing = dirInput;

    if (dodgePressed && fighter.dodgeCooldown <= 0) {
      fighter.state = 'dodge';
      fighter.stateTimer = 0.24;
      fighter.invuln = 0.22;
      fighter.dodgeCooldown = 0.65;
      fighter.vx = (dirInput !== 0 ? dirInput : -fighter.facing) * 420;
      match.events.push({ type: 'dodge', slot: fighter.slot });
      spawnBurst(match, fighter.x, fighter.y - 26, '#ffffff', 6, 120);
      spawnFx(match, 'guard', fighter.x, fighter.y - 30, { scale: 0.9, duration: 0.22 });
    } else if (specialPressed) {
      if (input.up && !fighter.upBUsed) {
        if (dirInput !== 0) fighter.facing = dirInput;
        startMove(fighter, 'upB', match);
      } else if (!input.up) {
        startMove(fighter, 'special', match);
      }
    } else if (attackPressed) {
      if (!fighter.onGround) {
        startMove(fighter, 'air', match);
      } else if (dirInput !== 0) {
        startMove(fighter, 'smash', match);
      } else {
        startMove(fighter, 'jab', match);
      }
    } else {
      // 水平移动
      const maxSpeed = fighter.onGround ? def.speed : def.airSpeed;
      const accel = fighter.onGround ? 2600 : 1450;
      const targetVx = dirInput * maxSpeed;
      if (fighter.vx < targetVx) fighter.vx = Math.min(targetVx, fighter.vx + accel * dt);
      else if (fighter.vx > targetVx) fighter.vx = Math.max(targetVx, fighter.vx - accel * dt);

      // 从浮空平台下落
      if (input.down && fighter.onPlatform) {
        fighter.dropThroughTimer = 0.22;
        fighter.onGround = false;
        fighter.onPlatform = false;
        fighter.y += 4;
      }

      // 一段跳 / 二段跳
      if (jumpPressed && fighter.jumpsLeft > 0) {
        const isFirst = fighter.onGround;
        fighter.vy = -(isFirst ? def.jumpVel : def.doubleJumpVel);
        fighter.onGround = false;
        fighter.onPlatform = false;
        fighter.jumpsLeft -= 1;
        match.events.push({ type: 'jump', slot: fighter.slot, upB: false });
        if (!isFirst) spawnBurst(match, fighter.x, fighter.y - 6, '#ffffff', 7, 130);
      }

      if (fighter.onGround) {
        fighter.state = Math.abs(fighter.vx) > 28 ? 'run' : 'idle';
      } else {
        fighter.state = 'jump';
      }
    }
  }

  // 重力与积分
  const prevY = fighter.y;
  const maxFall = (input.down && fighter.state !== 'hitstun' && fighter.vy > 0)
    ? SMASH_WORLD.fastFallSpeed
    : SMASH_WORLD.maxFallSpeed;
  fighter.vy = Math.min(maxFall, fighter.vy + SMASH_WORLD.gravity * dt);
  fighter.x += fighter.vx * dt;
  fighter.y += fighter.vy * dt;

  // 平台落地碰撞（单向穿透：仅当从上方落向台面时触发）
  let landed = false;
  let landedPlatform = false;
  const main = stage.main;
  if (fighter.vy >= 0 && prevY <= main.y + 8 && fighter.y >= main.y && fighter.x >= main.x - 12 && fighter.x <= main.x + main.w + 12) {
    fighter.y = main.y;
    fighter.vy = 0;
    landed = true;
  } else if (fighter.dropThroughTimer <= 0 && fighter.vy >= 0 && fighter.state !== 'hitstun') {
    for (const plat of stage.platforms) {
      if (prevY <= plat.y + 8 && fighter.y >= plat.y && fighter.x >= plat.x - 10 && fighter.x <= plat.x + plat.w + 10) {
        fighter.y = plat.y;
        fighter.vy = 0;
        landed = true;
        landedPlatform = true;
        break;
      }
    }
  }

  // 阻挡横向穿进主舞台侧面（简化版防穿模）
  if (!landed && fighter.y > main.y + 10 && fighter.y < main.y + main.h + 54) {
    if (fighter.x > main.x - 18 && fighter.x < main.x + 24 && fighter.vx > 0) {
      fighter.x = main.x - 18;
      fighter.vx = 0;
    } else if (fighter.x < main.x + main.w + 18 && fighter.x > main.x + main.w - 24 && fighter.vx < 0) {
      fighter.x = main.x + main.w + 18;
      fighter.vx = 0;
    }
  }

  fighter.onGround = landed;
  fighter.onPlatform = landedPlatform;
  if (landed) {
    fighter.jumpsLeft = 2;
    fighter.upBUsed = false;
  }

  // 出界（Blast Zone）判定 -> KO!
  if (
    fighter.x < SMASH_WORLD.blastLeft
    || fighter.x > SMASH_WORLD.blastRight
    || fighter.y < SMASH_WORLD.blastTop
    || fighter.y > SMASH_WORLD.blastBottom
  ) {
    fighter.stocks = Math.max(0, fighter.stocks - 1);
    fighter.state = 'dead';
    fighter.stateTimer = 1.05;
    fighter.vx = 0;
    fighter.vy = 0;
    match.koFlash = 0.22;
    match.shakeTime = Math.max(match.shakeTime, 0.28);
    match.shakePower = Math.max(match.shakePower, 13);

    const clampX = Math.max(20, Math.min(SMASH_WORLD.width - 20, fighter.x));
    const clampY = Math.max(20, Math.min(SMASH_WORLD.height - 20, fighter.y));
    spawnBurst(match, clampX, clampY, '#ff4f9a', 26, 420);
    spawnBurst(match, clampX, clampY, '#ffe047', 18, 300);
    spawnFx(match, 'ko', clampX, clampY, { scale: 2.3, duration: 0.42 });
    match.events.push({ type: 'ko', slot: fighter.slot });

    // 记录一局（Stock）胜负，与 CONSOLE_GAME 的 rounds 结构完全兼容
    const playerWonStock = fighter.slot === 1;
    match.koRounds.push({
      player: playerWonStock ? 'attack' : 'guard',
      idol: playerWonStock ? 'throw' : 'attack',
      result: playerWonStock ? 'win' : 'lose',
      detail: `${fighter.label} 在 ${Math.round(fighter.damage)}% 时被击飞出界`,
    });

    if (fighter.stocks <= 0) {
      match.done = true;
      match.winner = fighter.slot === 1 ? 'player' : 'idol';
      match.banner = {
        text: match.winner === 'player' ? 'GAME! 制作人获胜！' : `GAME! ${foe.label}获胜！`,
        timer: 99,
      };
    } else {
      match.banner = { text: 'K.O.!', timer: 0.9 };
    }
  }
}

export function stepSmashMatch(match, playerInput = {}, dt = SMASH_WORLD.fixedDt, aiOverrideInput = null) {
  match.events = [];
  if (match.banner?.timer > 0 && !match.done) {
    match.banner.timer = Math.max(0, match.banner.timer - dt);
  }
  if (match.koFlash > 0) match.koFlash = Math.max(0, match.koFlash - dt);
  if (match.shakeTime > 0) match.shakeTime = Math.max(0, match.shakeTime - dt);

  // 粒子即使在顿帧也轻微推进
  for (let i = match.particles.length - 1; i >= 0; i -= 1) {
    const p = match.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.94;
    p.vy *= 0.94;
    p.life -= dt;
    if (p.life <= 0) match.particles.splice(i, 1);
  }
  if (Array.isArray(match.fx)) {
    const fxStep = match.hitstop > 0 ? dt * 0.45 : dt;
    for (let i = match.fx.length - 1; i >= 0; i -= 1) {
      match.fx[i].age += fxStep;
      if (match.fx[i].age >= match.fx[i].duration) match.fx.splice(i, 1);
    }
  }

  // 顿帧（Hitstop）：冻结角色与弹幕 0.05~0.1s，打击感立刻出来
  if (match.hitstop > 0) {
    match.hitstop = Math.max(0, match.hitstop - dt);
    return match;
  }

  match.time += dt;
  const aiInput = aiOverrideInput || computeSmashAiInput(match, 1, dt);
  updateFighter(match, match.fighters[0], match.fighters[1], playerInput, dt);
  updateFighter(match, match.fighters[1], match.fighters[0], aiInput, dt);

  // 更新弹幕并检测命中
  for (let i = match.projectiles.length - 1; i >= 0; i -= 1) {
    const p = match.projectiles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += dt * 11;
    p.life -= dt;
    const target = match.fighters[1 - p.owner];
    const owner = match.fighters[p.owner];
    const targetSpec = SMASH_FIGHTERS[target.fighterId];
    const targetCy = target.y - targetSpec.height * 0.5;
    if (
      target.state !== 'dead'
      && Math.abs(p.x - target.x) <= p.radius + targetSpec.width * 0.44
      && Math.abs(p.y - targetCy) <= p.radius + targetSpec.height * 0.44
    ) {
      applyHit(match, owner, target, p.move, p.x, p.y);
      match.projectiles.splice(i, 1);
      continue;
    }
    if (p.life <= 0 || p.x < SMASH_WORLD.blastLeft || p.x > SMASH_WORLD.blastRight) {
      match.projectiles.splice(i, 1);
    }
  }

  return match;
}


// ==================== 排位赛段位系统 & 对战历史记录 ====================

export const SMASH_RANK_TIERS = Object.freeze([
  Object.freeze({ index: 0, name: '萌新小鸡', minPoints: 0, nextPoints: 100, idols: Object.freeze(['仓本千奈', '十王星南']) }),
  Object.freeze({ index: 1, name: '黄金仓鼠', minPoints: 100, nextPoints: 250, idols: Object.freeze(['藤田琴音', '秦谷美铃', '筱泽广']) }),
  Object.freeze({ index: 2, name: '热血幼狮', minPoints: 250, nextPoints: 450, idols: Object.freeze(['花海佑芽', '姬崎莉波']) }),
  Object.freeze({ index: 3, name: '白金孤狼', minPoints: 450, nextPoints: 700, idols: Object.freeze(['月村手毬', '紫云清夏', '有村麻央', '雨夜燕']) }),
  Object.freeze({ index: 4, name: '大象段位', minPoints: 700, nextPoints: 1000, idols: Object.freeze(['花海咲季']) }),
  Object.freeze({ index: 5, name: '传奇猛犸', minPoints: 1000, nextPoints: null, idols: Object.freeze(['葛城莉莉娅']) }),
]);

const ANON_HANDLES = Object.freeze([
  '初星夜猫子', '手柄发烫中', '学园排位侠', '特卖可乐饼',
  '二段跳苦手', '场外封边狂', '深夜上分人', '宿舍联机王',
]);

const TIER_ANON_PROFILES = Object.freeze([
  Object.freeze({ tier: 0, aggression: 0.42, smashBias: 0.22, specialBias: 0.36, edgeGuard: 0.0, dodgeRate: 0.0, reactionMs: 365, attackCooldownMs: 760, idleChance: 0.35, whiffChance: 0.26 }),
  Object.freeze({ tier: 1, aggression: 0.56, smashBias: 0.32, specialBias: 0.44, edgeGuard: 0.08, dodgeRate: 0.14, reactionMs: 260, attackCooldownMs: 500, idleChance: 0.20, whiffChance: 0.12 }),
  Object.freeze({ tier: 2, aggression: 0.68, smashBias: 0.44, specialBias: 0.46, edgeGuard: 0.20, dodgeRate: 0.26, reactionMs: 195, attackCooldownMs: 340, idleChance: 0.10, whiffChance: 0.05 }),
  Object.freeze({ tier: 3, aggression: 0.78, smashBias: 0.52, specialBias: 0.46, edgeGuard: 0.48, dodgeRate: 0.44, reactionMs: 135, attackCooldownMs: 220, idleChance: 0.03, whiffChance: 0.0 }),
  Object.freeze({ tier: 4, aggression: 0.86, smashBias: 0.64, specialBias: 0.46, edgeGuard: 0.60, dodgeRate: 0.52, reactionMs: 105, attackCooldownMs: 155, idleChance: 0.0, whiffChance: 0.0 }),
  Object.freeze({ tier: 5, aggression: 0.88, smashBias: 0.56, specialBias: 0.48, edgeGuard: 0.85, dodgeRate: 0.70, reactionMs: 75, attackCooldownMs: 105, idleChance: 0.0, whiffChance: 0.0 }),
]);

export function smashRankForPoints(points = 0) {
  const p = Math.max(0, Math.round(Number(points) || 0));
  let current = SMASH_RANK_TIERS[0];
  for (const tier of SMASH_RANK_TIERS) {
    if (p >= tier.minPoints) current = tier;
  }
  return current;
}

export function normalizeSmashProfile(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const points = Math.max(0, Math.round(Number(src.points) || 0));
  const bestPoints = Math.max(points, Math.round(Number(src.bestPoints) || 0));
  const wins = Math.max(0, Math.round(Number(src.wins) || 0));
  const losses = Math.max(0, Math.round(Number(src.losses) || 0));
  const streak = Math.max(0, Math.round(Number(src.streak) || 0));
  const history = (Array.isArray(src.history) ? src.history : [])
    .filter((item) => item && typeof item === 'object' && ['win', 'lose'].includes(item.result))
    .map((item) => ({
      day: Math.max(1, Math.round(Number(item.day) || 1)),
      mode: item.mode === 'ranked' ? 'ranked' : 'friend',
      opponentId: String(item.opponentId || ''),
      opponentName: String(item.opponentName || '对手').slice(0, 24),
      opponentRank: String(item.opponentRank || '').slice(0, 20),
      matchedIdol: Boolean(item.matchedIdol),
      playerFighter: SMASH_FIGHTERS[item.playerFighter] ? item.playerFighter : 'hatsumi',
      opponentFighter: SMASH_FIGHTERS[item.opponentFighter] ? item.opponentFighter : 'hatsumi',
      result: item.result === 'win' ? 'win' : 'lose',
      score: String(item.score || '').slice(0, 12),
      rankBefore: String(item.rankBefore || '').slice(0, 20),
      rankAfter: String(item.rankAfter || '').slice(0, 20),
      promoted: Boolean(item.promoted),
      rpDelta: Math.round(Number(item.rpDelta) || 0),
    }))
    .slice(-20);
  return { points, bestPoints, wins, losses, streak, history };
}

/**
 * 排位赛匹配：按当前段位匹配对手。约 60% 概率偶遇该段位的初星学园偶像，40% 概率匹配同段位线上玩家。
 */
export function rollRankedOpponent(rawProfile, { rng = Math.random, idolMatchChance = 0.6 } = {}) {
  const profile = normalizeSmashProfile(rawProfile);
  const tier = smashRankForPoints(profile.points);
  const hitIdol = tier.idols.length > 0 && rng() < idolMatchChance;
  if (hitIdol) {
    const idolId = tier.idols[Math.floor(rng() * tier.idols.length) % tier.idols.length];
    const aiProfile = getIdolSmashProfile(idolId);
    return {
      mode: 'ranked',
      matchedIdol: true,
      opponentId: idolId,
      opponentName: idolId,
      opponentRank: aiProfile.rank || tier.name,
      styleLabel: aiProfile.styleLabel,
      aiFighter: aiProfile.preferredFighter,
      aiProfile,
      intro: `排位匹配到同段位熟人：${idolId}！${aiProfile.intro}`,
    };
  }
  const handle = `${ANON_HANDLES[Math.floor(rng() * ANON_HANDLES.length) % ANON_HANDLES.length]}#${100 + Math.floor(rng() * 899)}`;
  const fighter = FIGHTER_LIST[Math.floor(rng() * FIGHTER_LIST.length) % FIGHTER_LIST.length];
  const baseAi = TIER_ANON_PROFILES[tier.index] || TIER_ANON_PROFILES[0];
  return {
    mode: 'ranked',
    matchedIdol: false,
    opponentId: '',
    opponentName: handle,
    opponentRank: tier.name,
    styleLabel: `${tier.name}线上玩家`,
    aiFighter: fighter.id,
    aiProfile: {
      rank: tier.name,
      styleLabel: '线上排位玩家',
      preferredFighter: fighter.id,
      ...baseAi,
      intro: `「请多指教！（${tier.name}排位匹配）」`,
    },
    intro: `已匹配到同段位线上玩家「${handle}」（${tier.name}），准备开打！`,
  };
}

/**
 * 记录一局初星大乱斗结果，排位赛自动加减分与升段。
 */
export function recordSmashMatch(rawProfile, {
  day = 1,
  mode = 'friend',
  opponentId = '',
  opponentName = '',
  opponentRank = '',
  matchedIdol = false,
  playerFighter = 'hatsumi',
  opponentFighter = 'hatsumi',
  result = 'win',
  score = '2:0',
} = {}) {
  const prev = normalizeSmashProfile(rawProfile);
  const win = result === 'win';
  const rankBefore = smashRankForPoints(prev.points);
  let points = prev.points;
  let rpDelta = 0;
  let streak = prev.streak;
  if (mode === 'ranked') {
    if (win) {
      streak += 1;
      rpDelta = 55 + Math.min(25, (streak - 1) * 8);
      points += rpDelta;
    } else {
      streak = 0;
      rpDelta = -Math.min(20, Math.max(0, points - rankBefore.minPoints));
      points = Math.max(0, points + rpDelta);
    }
  }
  const rankAfter = smashRankForPoints(points);
  const promoted = mode === 'ranked' && rankAfter.index > rankBefore.index;
  const entry = {
    day: Math.max(1, Math.round(Number(day) || 1)),
    mode: mode === 'ranked' ? 'ranked' : 'friend',
    opponentId: String(opponentId || ''),
    opponentName: String(opponentName || opponentId || '对手').slice(0, 24),
    opponentRank: String(opponentRank || rankBefore.name).slice(0, 20),
    matchedIdol: Boolean(matchedIdol || mode === 'friend'),
    playerFighter: SMASH_FIGHTERS[playerFighter] ? playerFighter : 'hatsumi',
    opponentFighter: SMASH_FIGHTERS[opponentFighter] ? opponentFighter : 'hatsumi',
    result: win ? 'win' : 'lose',
    score: String(score || (win ? '2:0' : '0:2')).slice(0, 12),
    rankBefore: rankBefore.name,
    rankAfter: rankAfter.name,
    promoted,
    rpDelta,
  };
  const profile = {
    points,
    bestPoints: Math.max(prev.bestPoints, points),
    wins: prev.wins + (win ? 1 : 0),
    losses: prev.losses + (win ? 0 : 1),
    streak,
    history: [...prev.history, entry].slice(-20),
  };
  return { profile, entry, rankBefore, rankAfter, promoted };
}

/**
 * 生成给 AI 对话（含次日早安、日常对话、手机 LINE 聊天）参考的《初星大乱斗》战绩提示。
 */
export function buildSmashPromptContext(rawProfile, { idolId = '', day = 1 } = {}) {
  const profile = normalizeSmashProfile(rawProfile);
  if (!profile.history.length && profile.points <= 0) return '';
  const tier = smashRankForPoints(profile.points);
  const recent = profile.history.slice(-3);
  const parts = [`制作人在《初星大乱斗》目前排位段位是「${tier.name}」（${profile.points} 分，总战绩 ${profile.wins} 胜 ${profile.losses} 负）。`];
  for (const row of recent) {
    const when = row.day === day ? '今天' : (row.day === day - 1 ? '昨天/昨晚' : `第${row.day}日`);
    const outcome = row.result === 'win' ? '制作人赢了' : `${row.opponentName}赢了`;
    if (row.mode === 'friend') {
      parts.push(`${when}好友对战：制作人和${row.opponentName}打了一局（${row.score}，${outcome}）。`);
    } else if (row.matchedIdol) {
      const promo = row.promoted ? `，并顺势晋级到了「${row.rankAfter}」` : '';
      parts.push(`${when}排位赛偶遇同段位的${row.opponentName}（${row.opponentRank}），比分 ${row.score}，${outcome}${promo}。`);
    } else if (row.promoted) {
      parts.push(`${when}排位赛战胜线上对手（${row.score}），成功晋级到了「${row.rankAfter}」！`);
    } else {
      parts.push(`${when}排位赛对阵线上玩家${row.opponentName}（${row.score}，${row.result === 'win' ? '制作人获胜' : '制作人惜败'}）。`);
    }
  }
  const latestWithIdol = [...profile.history].reverse().find((row) => row.opponentId && row.opponentId === idolId);
  if (latestWithIdol) {
    parts.push(`如果话题自然聊到游戏，${idolId}会记得最近和制作人交手的结果（${latestWithIdol.score}，${latestWithIdol.result === 'win' ? '制作人赢了' : '她赢了'}）。`);
  }
  return `【初星大乱斗对战记录】${parts.join(' ')}`;
}
