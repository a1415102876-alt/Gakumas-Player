/**
 * 初星大乱斗（Hatsuboshi Smash）——Canvas 渲染、音效与交互外壳。
 * 支持「排位赛（升段 + 偶遇同段位偶像）」与「好友对战（拉担当一起玩）」。
 * 可作为沙盒内置主机小游戏挂载到 #sandboxGameDialog（白天时段/夜晚公寓自由游玩），也可在 sandbox-smash.html 独立试玩。
 */
import {
  FIGHTER_LIST,
  IDOL_SMASH_PROFILES,
  SMASH_FIGHTERS,
  SMASH_STAGES,
  SMASH_WORLD,
  STAGE_LIST,
  createSmashMatch,
  getIdolSmashProfile,
  normalizeSmashProfile,
  recordSmashMatch,
  rollRankedOpponent,
  smashRankForPoints,
  stepSmashMatch,
} from './sandbox-smash-engine.js?v=20261204-smash-v2';

const CELL_W = 192;
const CELL_H = 128;
const FX_CELL = 160;
const FX_ROW = Object.freeze({ light: 0, heavy: 1, ko: 2, guard: 3 });

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createSmashAudio() {
  let ctx = null;
  const ensure = () => {
    if (ctx) return ctx;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return null;
    try { ctx = new AudioCtx(); } catch { return null; }
    return ctx;
  };
  const beep = ({ freq = 240, endFreq = 120, duration = 0.08, type = 'square', gain = 0.08 } = {}) => {
    const c = ensure();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  };
  return {
    unlock: () => { ensure()?.resume?.().catch(() => {}); },
    playEvent(ev) {
      if (!ev) return;
      if (ev.type === 'jump') beep({ freq: ev.upB ? 340 : 260, endFreq: ev.upB ? 780 : 520, duration: 0.11, type: 'triangle', gain: 0.07 });
      else if (ev.type === 'hit') beep({ freq: 210, endFreq: 72, duration: 0.08, type: 'sawtooth', gain: 0.10 });
      else if (ev.type === 'smash') {
        beep({ freq: 180, endFreq: 48, duration: 0.16, type: 'sawtooth', gain: 0.14 });
        beep({ freq: 520, endFreq: 190, duration: 0.11, type: 'square', gain: 0.07 });
      } else if (ev.type === 'proj') beep({ freq: 620, endFreq: 320, duration: 0.08, type: 'sine', gain: 0.06 });
      else if (ev.type === 'armor') beep({ freq: 440, endFreq: 310, duration: 0.09, type: 'square', gain: 0.07 });
      else if (ev.type === 'dodge') beep({ freq: 480, endFreq: 760, duration: 0.07, type: 'sine', gain: 0.05 });
      else if (ev.type === 'ko') {
        beep({ freq: 240, endFreq: 42, duration: 0.32, type: 'sawtooth', gain: 0.16 });
        beep({ freq: 660, endFreq: 110, duration: 0.24, type: 'triangle', gain: 0.10 });
      }
    },
  };
}

function loadSpriteSheets(assetBase) {
  const map = new Map();
  for (const fighter of FIGHTER_LIST) {
    const img = new Image();
    img.src = `${assetBase}${fighter.sprite}`;
    map.set(fighter.id, img);
  }
  const fxImg = new Image();
  fxImg.src = `${assetBase}fx.png`;
  map.set('__fx', fxImg);
  const bgImg = new Image();
  bgImg.src = `${assetBase}bg-starlight.png`;
  map.set('__bg', bgImg);
  return map;
}

function drawPreviewIcon(canvas, img) {
  if (!canvas || !img?.complete || !img.naturalWidth) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, CELL_W, CELL_H, -12, -8, canvas.width + 24, canvas.height + 16);
}

function resolveSpriteFrame(fighter) {
  if (fighter.state === 'attack') {
    const def = SMASH_FIGHTERS[fighter.fighterId];
    const move = def?.moves?.[fighter.moveId];
    const row = move?.row ?? 2;
    const total = Math.max(0.12, (move?.startup || 0.1) + (move?.active || 0.1) + (move?.recovery || 0.1));
    const col = Math.min(3, Math.floor((fighter.moveElapsed / total) * 4));
    return { row, col };
  }
  if (fighter.state === 'hitstun') return { row: 4, col: 0 };
  if (fighter.state === 'run') return { row: 1, col: Math.floor(fighter.animTime * 11) % 4 };
  if (fighter.state === 'jump') return { row: fighter.vy < 0 ? 4 : 1, col: fighter.vy < 0 ? 1 : 2 };
  return { row: 0, col: Math.floor(fighter.animTime * 5) % 4 };
}

function damageColor(pct) {
  if (pct >= 110) return '#ff3b5c';
  if (pct >= 70) return '#ff8a2a';
  if (pct >= 35) return '#ffe047';
  return '#f8fafc';
}

function drawStar(ctx, x, y, r, rot, fill, glow) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.shadowColor = glow;
  ctx.shadowBlur = 14;
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const rad = i % 2 === 0 ? r : r * 0.48;
    const a = (Math.PI * i) / 5 - Math.PI / 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function renderMatchFrame(ctx, match, sprites) {
  const W = SMASH_WORLD.width;
  const H = SMASH_WORLD.height;
  const stage = SMASH_STAGES[match.stageId];

  ctx.save();
  if (match.shakeTime > 0 && match.shakePower > 0) {
    const sx = (Math.random() - 0.5) * 2 * match.shakePower;
    const sy = (Math.random() - 0.5) * 2 * match.shakePower;
    ctx.translate(sx, sy);
  }

  const bgImg = sprites.get('__bg');
  if (bgImg?.complete && bgImg.naturalWidth > 0) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    const scale = Math.max((W + 64) / bgImg.naturalWidth, (H + 40) / bgImg.naturalHeight);
    const dw = bgImg.naturalWidth * scale;
    const dh = bgImg.naturalHeight * scale;
    const drift = Math.sin(match.time * 0.14) * 18;
    ctx.drawImage(bgImg, (W - dw) / 2 + drift, (H - dh) / 2, dw, dh);
    if (stage.theme !== 'starlight') {
      const tint = ctx.createLinearGradient(0, 0, 0, H);
      tint.addColorStop(0, 'rgba(38, 22, 72, 0.24)');
      tint.addColorStop(0.65, 'rgba(130, 52, 118, 0.28)');
      tint.addColorStop(1, 'rgba(214, 102, 134, 0.36)');
      ctx.fillStyle = tint;
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }
    ctx.restore();
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    if (stage.theme === 'starlight') {
      grad.addColorStop(0, '#0c1029');
      grad.addColorStop(0.55, '#1f1645');
      grad.addColorStop(1, '#3b1d5e');
    } else {
      grad.addColorStop(0, '#1e3a6d');
      grad.addColorStop(0.55, '#4c4688');
      grad.addColorStop(1, '#b85a7c');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(-20, -20, W + 40, H + 40);
  }

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 28; i += 1) {
    const px = ((i * 173 + match.time * (i % 3 === 0 ? 8 : 3)) % (W + 40)) - 20;
    const py = (i * 89) % (H * 0.72);
    const sz = (i % 3) + 1.5;
    ctx.fillRect(px, py, sz, sz);
  }

  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#ffe08a';
  ctx.beginPath();
  ctx.moveTo(W * 0.22, 0);
  ctx.lineTo(W * 0.42, H);
  ctx.lineTo(W * 0.12, H);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W * 0.78, 0);
  ctx.lineTo(W * 0.88, H);
  ctx.lineTo(W * 0.58, H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  for (const plat of stage.platforms) {
    const pg = ctx.createLinearGradient(plat.x, plat.y, plat.x, plat.y + plat.h);
    pg.addColorStop(0, '#ff9cd2');
    pg.addColorStop(1, '#7c3aed');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.roundRect(plat.x, plat.y, plat.w, plat.h, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(plat.x + 8, plat.y + 2, plat.w - 16, 3);
  }

  const m = stage.main;
  const mg = ctx.createLinearGradient(m.x, m.y, m.x, m.y + m.h + 44);
  mg.addColorStop(0, '#334155');
  mg.addColorStop(0.45, '#1e293b');
  mg.addColorStop(1, '#0f172a');
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.moveTo(m.x, m.y);
  ctx.lineTo(m.x + m.w, m.y);
  ctx.lineTo(m.x + m.w - 28, m.y + m.h + 36);
  ctx.lineTo(m.x + 28, m.y + m.h + 36);
  ctx.closePath();
  ctx.fill();

  const topGrad = ctx.createLinearGradient(m.x, m.y, m.x + m.w, m.y);
  topGrad.addColorStop(0, '#ff5e9c');
  topGrad.addColorStop(0.5, '#ffe047');
  topGrad.addColorStop(1, '#38bdf8');
  ctx.fillStyle = topGrad;
  ctx.fillRect(m.x, m.y, m.w, 6);

  for (const p of match.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.imageSmoothingEnabled = false;
  for (const fighter of match.fighters) {
    if (fighter.state === 'dead') continue;
    const def = SMASH_FIGHTERS[fighter.fighterId];
    const sheet = sprites.get(fighter.fighterId);

    if (fighter.x >= m.x - 10 && fighter.x <= m.x + m.w + 10 && fighter.y <= m.y + 4) {
      const hDist = Math.max(0, m.y - fighter.y);
      const shadowW = Math.max(12, 34 - hDist * 0.08);
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(fighter.x, m.y + 3, shadowW, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const activeMove = fighter.state === 'attack' ? def.moves[fighter.moveId] : null;
    const armored = Boolean(
      activeMove?.superArmor
      && fighter.moveElapsed >= 0.04
      && fighter.moveElapsed <= activeMove.startup + activeMove.active,
    );

    ctx.save();
    ctx.translate(fighter.x, fighter.y);
    if (fighter.invuln > 0 && Math.floor(match.time * 18) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    if (armored) {
      ctx.strokeStyle = '#ffe047';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#ff9c3b';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(0, -34, 42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (fighter.state === 'dodge') ctx.globalAlpha = 0.55;
    if (fighter.facing < 0) ctx.scale(-1, 1);

    if (sheet?.complete && sheet.naturalWidth > 0) {
      const { row, col } = resolveSpriteFrame(fighter);
      const drawW = 132;
      const drawH = 88;
      ctx.drawImage(sheet, col * CELL_W, row * CELL_H, CELL_W, CELL_H, -drawW / 2, -drawH + 6, drawW, drawH);
      if (fighter.flashTimer > 0) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(-drawW / 2, -drawH, drawW, drawH + 10);
      }
    } else {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.arc(0, -32, 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    const tagY = fighter.y - 78;
    const tagColor = fighter.slot === 0 ? '#38bdf8' : '#ff5e9c';
    ctx.fillStyle = tagColor;
    ctx.beginPath();
    ctx.moveTo(fighter.x, tagY + 10);
    ctx.lineTo(fighter.x - 7, tagY);
    ctx.lineTo(fighter.x + 7, tagY);
    ctx.closePath();
    ctx.fill();
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(fighter.slot === 0 ? 'P1' : 'CPU', fighter.x, tagY - 4);
    ctx.restore();

    if (fighter.x < 18 || fighter.x > W - 18 || fighter.y < 18 || fighter.y > H - 18) {
      const bx = Math.max(26, Math.min(W - 26, fighter.x));
      const by = Math.max(26, Math.min(H - 26, fighter.y));
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = fighter.slot === 0 ? '#38bdf8' : '#ff5e9c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bx, by, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(fighter.damage)}%`, bx, by + 4);
      ctx.restore();
    }
  }

  for (const p of match.projectiles) {
    if (p.kind === 'star') {
      drawStar(ctx, p.x, p.y, p.radius + 3, p.rot, p.color, p.glow);
    } else {
      ctx.save();
      ctx.shadowColor = p.glow;
      ctx.shadowBlur = 16;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 打击 / 重击 / KO / 防御格挡像素特效帧动画
  const fxSheet = sprites.get('__fx');
  if (fxSheet?.complete && fxSheet.naturalWidth > 0 && Array.isArray(match.fx)) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (const fx of match.fx) {
      const row = FX_ROW[fx.kind] ?? 0;
      const col = Math.min(3, Math.floor((fx.age / Math.max(0.01, fx.duration)) * 4));
      const size = Math.round(118 * (fx.scale || 1));
      ctx.save();
      if (fx.kind === 'light' || fx.kind === 'ko' || fx.kind === 'guard') {
        ctx.globalCompositeOperation = 'lighter';
      }
      ctx.drawImage(
        fxSheet,
        col * FX_CELL,
        row * FX_CELL,
        FX_CELL,
        FX_CELL,
        fx.x - size / 2,
        fx.y - size / 2,
        size,
        size,
      );
      ctx.restore();
    }
    ctx.restore();
  }

  if (match.koFlash > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.65, match.koFlash * 2.4)})`;
    ctx.fillRect(-20, -20, W + 40, H + 40);
  }
  ctx.restore();

  for (let i = 0; i < 2; i += 1) {
    const f = match.fighters[i];
    const def = SMASH_FIGHTERS[f.fighterId];
    const cardW = 260;
    const cardH = 74;
    const cx = i === 0 ? 144 : W - 144 - cardW;
    const cy = H - cardH - 12;

    ctx.save();
    ctx.fillStyle = 'rgba(12, 16, 36, 0.84)';
    ctx.strokeStyle = i === 0 ? 'rgba(56, 189, 248, 0.7)' : 'rgba(255, 94, 156, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${f.label} · ${def.name}`, cx + 14, cy + 23);

    for (let s = 0; s < f.maxStocks; s += 1) {
      ctx.beginPath();
      ctx.arc(cx + 22 + s * 20, cy + 48, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = s < f.stocks ? def.color : 'rgba(255,255,255,0.16)';
      ctx.fill();
    }

    const jx = f.flashTimer > 0 ? (Math.random() - 0.5) * 6 : 0;
    const jy = f.flashTimer > 0 ? (Math.random() - 0.5) * 6 : 0;
    ctx.fillStyle = damageColor(f.damage);
    ctx.font = '900 34px "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(f.damage)}%`, cx + cardW - 14 + jx, cy + 56 + jy);
    ctx.restore();
  }

  if (match.banner?.timer > 0 && match.banner.text) {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 30, 0.62)';
    ctx.fillRect(0, H * 0.36, W, 72);
    ctx.fillStyle = '#ffe047';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 6;
    ctx.font = '900 40px "Noto Sans SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeText(match.banner.text, W / 2, H * 0.36 + 50);
    ctx.fillText(match.banner.text, W / 2, H * 0.36 + 50);
    ctx.restore();
  }
}

export function mountSmashGame(container, {
  idolId = '藤田琴音',
  idolLabel = '',
  day = 1,
  stocks = 2,
  assetBase = './assets/smash/',
  allowIdolSelect = false,
  freePlay = false,
  initialMode = '',
  smashProfile = null,
  onMatchComplete = null,
  onFinish = null,
  onClose = null,
} = {}) {
  const sprites = loadSpriteSheets(assetBase);
  const audio = createSmashAudio();

  let currentIdolId = idolId;
  let profileState = normalizeSmashProfile(smashProfile);
  let mode = initialMode === 'ranked' || initialMode === 'friend'
    ? initialMode
    : (freePlay ? 'ranked' : 'friend');
  let selectedFighter = 'hatsumi';
  let selectedStage = 'battlefield';
  let activeOpponent = null;
  let match = null;
  let rafId = 0;
  let lastTs = 0;
  let accum = 0;
  let destroyed = false;
  let finishedNotified = false;

  const keys = {
    left: false, right: false, up: false, down: false,
    jump: false, attack: false, special: false, dodge: false,
  };
  const touch = { ...keys };

  const readInput = () => ({
    left: keys.left || touch.left,
    right: keys.right || touch.right,
    up: keys.up || touch.up,
    down: keys.down || touch.down,
    jump: keys.jump || touch.jump,
    attack: keys.attack || touch.attack,
    special: keys.special || touch.special,
    dodge: keys.dodge || touch.dodge,
  });

  const onKey = (down) => (event) => {
    if (!match || match.done) return;
    const code = event.code;
    let handled = true;
    if (code === 'KeyA' || code === 'ArrowLeft') keys.left = down;
    else if (code === 'KeyD' || code === 'ArrowRight') keys.right = down;
    else if (code === 'KeyW' || code === 'ArrowUp') { keys.up = down; keys.jump = down; }
    else if (code === 'Space') keys.jump = down;
    else if (code === 'KeyS' || code === 'ArrowDown') keys.down = down;
    else if (code === 'KeyJ' || code === 'KeyZ') keys.attack = down;
    else if (code === 'KeyK' || code === 'KeyX') keys.special = down;
    else if (code === 'KeyL' || code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyC') keys.dodge = down;
    else handled = false;
    if (handled) {
      event.preventDefault();
      if (down) audio.unlock();
    }
  };

  const handleKeyDown = onKey(true);
  const handleKeyUp = onKey(false);
  window.addEventListener('keydown', handleKeyDown, { passive: false });
  window.addEventListener('keyup', handleKeyUp, { passive: false });

  function renderSetup() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    match = null;
    finishedNotified = false;
    const idolProfile = getIdolSmashProfile(currentIdolId);
    const friendName = idolLabel && !allowIdolSelect ? idolLabel : currentIdolId;
    const aiDef = SMASH_FIGHTERS[idolProfile.preferredFighter] || SMASH_FIGHTERS.hatsumi;
    const tier = smashRankForPoints(profileState.points);
    const progressPct = tier.nextPoints
      ? Math.min(100, Math.round(((profileState.points - tier.minPoints) / Math.max(1, tier.nextPoints - tier.minPoints)) * 100))
      : 100;

    const idolPickerHtml = allowIdolSelect && mode === 'friend'
      ? `<label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#cbd5e1;">
           好友偶像：
           <select data-smash-idol style="background:#1e293b;color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:8px;padding:4px 8px;">
             ${Object.keys(IDOL_SMASH_PROFILES).map((name) => `<option value="${escapeHtml(name)}" ${name === currentIdolId ? 'selected' : ''}>${escapeHtml(name)}（${escapeHtml(IDOL_SMASH_PROFILES[name].rank)}）</option>`).join('')}
           </select>
         </label>`
      : '';

    const modeTabsHtml = freePlay
      ? `<div class="smash-mode-tabs">
           <button type="button" class="smash-mode-tab${mode === 'ranked' ? ' is-active' : ''}" data-smash-mode="ranked">
             <strong>🏆 线上排位赛</strong>
             <small>赢局上分升段 · 有概率偶遇同段位偶像</small>
           </button>
           <button type="button" class="smash-mode-tab${mode === 'friend' ? ' is-active' : ''}" data-smash-mode="friend">
             <strong>🎮 好友对战 · ${escapeHtml(friendName)}</strong>
             <small>拉自己的担当开房间切磋 · 赛后会被记住</small>
           </button>
         </div>`
      : '';

    const modeBannerHtml = mode === 'ranked'
      ? `<div class="smash-rank-card">
           <div class="smash-rank-card-head">
             <strong>当前段位：${escapeHtml(tier.name)}（${profileState.points} RP）</strong>
             <span>${profileState.wins}胜 ${profileState.losses}负${profileState.streak >= 2 ? ` · ${profileState.streak}连胜` : ''}${tier.nextPoints ? ` · 距下一段位还差 ${Math.max(0, tier.nextPoints - profileState.points)} 分` : ' · 已登顶最高段位！'}</span>
           </div>
           <div class="smash-rank-bar"><i style="width:${progressPct}%"></i></div>
           <div class="smash-rank-meta">本段位可能偶遇的学园偶像：${escapeHtml(tier.idols.join('、'))}</div>
         </div>`
      : `<p class="smash-setup-intro">${escapeHtml(friendName)}（${escapeHtml(idolProfile.rank)} · ${escapeHtml(idolProfile.styleLabel)} · 常用${escapeHtml(aiDef.name)}）：${escapeHtml(idolProfile.intro)}</p>`;

    container.innerHTML = `
      <div class="smash-shell">
        <div class="smash-topbar">
          <div class="smash-title">初星大乱斗 <small>${mode === 'ranked' ? '排位赛' : '好友对战'}</small></div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${idolPickerHtml}
            <span class="smash-rank-pill">我的段位：${escapeHtml(tier.name)} · ${profileState.points} RP</span>
            ${freePlay && onClose ? '<button type="button" class="smash-secondary-btn" data-smash-close>收起手柄</button>' : ''}
          </div>
        </div>
        <div class="smash-setup">
          ${modeTabsHtml}
          ${modeBannerHtml}
          <div>
            <div class="smash-section-label">选择你的出战角色</div>
            <div class="smash-fighter-grid">
              ${FIGHTER_LIST.map((f) => `
                <button type="button" class="smash-fighter-card${f.id === selectedFighter ? ' is-selected' : ''}" data-smash-fighter="${f.id}">
                  <canvas class="smash-fighter-preview" width="96" height="72" data-preview="${f.id}"></canvas>
                  <strong>${escapeHtml(f.name)}</strong>
                  <small>${escapeHtml(f.title)}</small>
                  <small>${escapeHtml(f.specialDesc)}</small>
                </button>
              `).join('')}
            </div>
          </div>
          <div>
            <div class="smash-section-label">选择对战场地</div>
            <div class="smash-stage-row">
              ${STAGE_LIST.map((s) => `
                <button type="button" class="smash-stage-btn${s.id === selectedStage ? ' is-selected' : ''}" data-smash-stage="${s.id}">
                  <strong>${escapeHtml(s.name)}</strong>
                  <small>${escapeHtml(s.desc)}</small>
                </button>
              `).join('')}
            </div>
          </div>
          <div class="smash-setup-footer">
            <div class="smash-key-legend">
              移动 <kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> · 二段跳 <kbd>W</kbd>/<kbd>Space</kbd> · 普攻/横击/空攻 <kbd>J</kbd>/<kbd>Z</kbd><br>
              招牌必杀 <kbd>K</kbd>/<kbd>X</kbd> · 返场技 <kbd>W</kbd>+<kbd>K</kbd> · 闪避 <kbd>L</kbd>/<kbd>Shift</kbd>
            </div>
            <button type="button" class="smash-primary-btn" data-smash-start>${mode === 'ranked' ? '开始排位匹配！' : `邀请${escapeHtml(friendName)}开战！`}</button>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('canvas[data-preview]').forEach((cvs) => {
      const id = cvs.dataset.preview;
      const img = sprites.get(id);
      if (img?.complete) drawPreviewIcon(cvs, img);
      else img?.addEventListener('load', () => drawPreviewIcon(cvs, img), { once: true });
    });
  }

  function startBattle() {
    audio.unlock();
    const friendName = idolLabel && !allowIdolSelect ? idolLabel : currentIdolId;
    if (mode === 'ranked') {
      activeOpponent = rollRankedOpponent(profileState);
    } else {
      const p = getIdolSmashProfile(currentIdolId);
      activeOpponent = {
        mode: 'friend',
        matchedIdol: true,
        opponentId: currentIdolId,
        opponentName: friendName,
        opponentRank: p.rank,
        styleLabel: p.styleLabel,
        aiFighter: p.preferredFighter,
        aiProfile: p,
        intro: `${friendName}加入了好友房间！`,
      };
    }

    match = createSmashMatch({
      playerFighter: selectedFighter,
      aiFighter: activeOpponent.aiFighter,
      idolId: activeOpponent.opponentId || currentIdolId,
      idolLabel: activeOpponent.opponentName,
      aiProfile: activeOpponent.aiProfile,
      stageId: selectedStage,
      stocks,
    });
    finishedNotified = false;
    Object.keys(keys).forEach((k) => { keys[k] = false; touch[k] = false; });

    container.innerHTML = `
      <div class="smash-shell">
        <div class="smash-topbar">
          <div class="smash-title">初星大乱斗 <small>${mode === 'ranked' ? '排位赛' : '好友对战'} · ${escapeHtml(SMASH_STAGES[selectedStage].name)}</small></div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="smash-rank-pill">${escapeHtml(activeOpponent.opponentName)} · ${escapeHtml(activeOpponent.opponentRank)}（${escapeHtml(activeOpponent.styleLabel)}）</span>
            ${freePlay ? '<button type="button" class="smash-secondary-btn" data-smash-back>返回大厅</button>' : ''}
          </div>
        </div>
        ${mode === 'ranked' ? `<p class="smash-match-notice">${escapeHtml(activeOpponent.intro)}</p>` : ''}
        <div class="smash-stage-wrap">
          <canvas class="smash-canvas" width="${SMASH_WORLD.width}" height="${SMASH_WORLD.height}"></canvas>
          <div class="smash-result-overlay" hidden>
            <h3 data-smash-win-title></h3>
            <div data-smash-promo hidden></div>
            <p data-smash-win-detail></p>
            <div class="smash-result-actions">
              ${freePlay ? '<button type="button" class="smash-secondary-btn" data-smash-back>换模式 / 换人</button>' : ''}
              ${freePlay ? `<button type="button" class="smash-primary-btn" data-smash-rematch>${mode === 'ranked' ? '继续排位' : '再来一局'}</button>` : '<button type="button" class="smash-primary-btn" data-smash-done>结束对战</button>'}
              ${freePlay && onClose ? '<button type="button" class="smash-secondary-btn" data-smash-close>收起手柄</button>' : ''}
            </div>
          </div>
        </div>
        <div class="smash-controls">
          <div class="smash-pad">
            <button type="button" class="smash-btn" data-pad="left">◀</button>
            <button type="button" class="smash-btn" data-pad="right">▶</button>
            <button type="button" class="smash-btn" data-pad="down">▼下台</button>
            <button type="button" class="smash-btn" data-pad="jump">▲跳</button>
          </div>
          <div class="smash-pad">
            <button type="button" class="smash-btn is-attack" data-pad="attack">A 攻击</button>
            <button type="button" class="smash-btn is-special" data-pad="special">B 必杀</button>
            <button type="button" class="smash-btn is-special" data-pad="upB">上+B 返场</button>
            <button type="button" class="smash-btn" data-pad="dodge">闪避</button>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-pad]').forEach((btn) => {
      const kind = btn.dataset.pad;
      const setPad = (active) => {
        btn.classList.toggle('is-down', active);
        if (kind === 'upB') { touch.up = active; touch.special = active; }
        else { touch[kind] = active; }
        if (active) audio.unlock();
      };
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); setPad(true); });
      btn.addEventListener('pointerup', () => setPad(false));
      btn.addEventListener('pointerleave', () => setPad(false));
      btn.addEventListener('pointercancel', () => setPad(false));
    });

    const canvas = container.querySelector('.smash-canvas');
    const ctx = canvas.getContext('2d');
    const overlay = container.querySelector('.smash-result-overlay');
    const winTitle = container.querySelector('[data-smash-win-title]');
    const promoEl = container.querySelector('[data-smash-promo]');
    const winDetail = container.querySelector('[data-smash-win-detail]');

    lastTs = performance.now();
    accum = 0;

    const loop = (ts) => {
      if (destroyed || !match) return;
      const frameDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      accum += frameDt;
      while (accum >= SMASH_WORLD.fixedDt) {
        stepSmashMatch(match, readInput(), SMASH_WORLD.fixedDt);
        for (const ev of match.events) audio.playEvent(ev);
        accum -= SMASH_WORLD.fixedDt;
      }
      renderMatchFrame(ctx, match, sprites);

      if (match.done && !finishedNotified) {
        finishedNotified = true;
        const pWins = match.koRounds.filter((r) => r.result === 'win').length;
        const iWins = match.koRounds.filter((r) => r.result === 'lose').length;
        const score = `${pWins}:${iWins}`;
        const result = match.winner === 'player' ? 'win' : 'lose';
        const settled = recordSmashMatch(profileState, {
          day,
          mode,
          opponentId: activeOpponent.opponentId,
          opponentName: activeOpponent.opponentName,
          opponentRank: activeOpponent.opponentRank,
          matchedIdol: activeOpponent.matchedIdol,
          playerFighter: selectedFighter,
          opponentFighter: activeOpponent.aiFighter,
          result,
          score,
        });
        profileState = settled.profile;
        onMatchComplete?.(settled);

        winTitle.textContent = result === 'win' ? 'VICTORY! 制作人获胜！' : `${activeOpponent.opponentName} 获胜！`;
        if (settled.promoted) {
          promoEl.hidden = false;
          promoEl.innerHTML = `<span class="smash-promo-badge">🎉 晋级成功：${escapeHtml(settled.rankAfter.name)}！</span>`;
        } else {
          promoEl.hidden = true;
        }
        const rpLine = mode === 'ranked'
          ? ` · 排位积分 ${settled.entry.rpDelta >= 0 ? `+${settled.entry.rpDelta}` : settled.entry.rpDelta}（当前 ${profileState.points} RP · ${settled.rankAfter.name}）`
          : ' · 好友战绩已记入档案';
        winDetail.textContent = `最终击飞比分 ${score}${rpLine}`;
        overlay.hidden = false;
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  const onClick = (event) => {
    const btn = event.target.closest('button');
    if (!btn) return;
    if (btn.dataset.smashMode) {
      mode = btn.dataset.smashMode === 'ranked' ? 'ranked' : 'friend';
      renderSetup();
    } else if (btn.dataset.smashFighter) {
      selectedFighter = btn.dataset.smashFighter;
      renderSetup();
    } else if (btn.dataset.smashStage) {
      selectedStage = btn.dataset.smashStage;
      renderSetup();
    } else if (btn.dataset.smashStart !== undefined || btn.dataset.smashRematch !== undefined) {
      startBattle();
    } else if (btn.dataset.smashBack !== undefined) {
      renderSetup();
    } else if (btn.dataset.smashClose !== undefined) {
      destroy();
      onClose?.(profileState);
    } else if (btn.dataset.smashDone !== undefined) {
      const rounds = match?.koRounds?.length
        ? match.koRounds.map(({ player, idol, result }) => ({ player, idol, result }))
        : [{ player: 'attack', idol: 'throw', result: 'win' }, { player: 'attack', idol: 'throw', result: 'win' }];
      destroy();
      onFinish?.(rounds, match, profileState);
    }
  };

  const onChange = (event) => {
    if (event.target?.matches?.('[data-smash-idol]')) {
      currentIdolId = event.target.value;
      renderSetup();
    }
  };

  container.addEventListener('click', onClick);
  container.addEventListener('change', onChange);
  renderSetup();

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    container.removeEventListener('click', onClick);
    container.removeEventListener('change', onChange);
  }

  return { destroy };
}
