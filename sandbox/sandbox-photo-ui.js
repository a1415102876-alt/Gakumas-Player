/**
 * 自由沙盒「3D 摄影棚 + Ins/拍立得修图编辑器」前端控制器。
 */
import {
  PHOTO_EFFECTS,
  PHOTO_FACES,
  PHOTO_FILTERS,
  PHOTO_FRAMES,
  PHOTO_LOOKS,
  PHOTO_POSES,
  PHOTO_SHOTS,
  PHOTO_STICKER_CATEGORIES,
  PHOTO_STICKERS,
} from './sandbox-photo-core.js?v=20261213-photo-layers-v5';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const BRUSH_COLORS = ['#ff5a87', '#f37f1c', '#ffffff', '#2b2420', '#38bdf8', '#fbbf24'];

const stickerImageCache = new Map();
function getStickerImage(src, onLoad) {
  if (!src) return null;
  let rec = stickerImageCache.get(src);
  if (!rec) {
    const img = new Image();
    rec = { img, loaded: false };
    img.onload = () => {
      rec.loaded = true;
      onLoad?.();
    };
    img.src = src;
    stickerImageCache.set(src, rec);
  }
  return rec.loaded ? rec.img : null;
}

export function createPhotoModeController({
  studioEl,
  editorModalEl,
  flashEl,
  getContext,       // () => { presentIdols: [{ id, name, short, costumeLabel }], locationLabel, timeLabel, day }
  onEnterStudio,    // () => void (hide dialogue chrome)
  onExitStudio,     // () => void (restore dialogue chrome)
  onApplyPose,      // (poseConfig) => Promise<void> | void
  getCameraTransform,   // (idolId) => { x, y, z, rx, ry, rz } | null
  applyCameraTransform, // (idolId, { x, y, z, rx, ry, rz }) => void
  onCaptureFrame,   // () => Promise<HTMLImageElement | null>
  onPublishPhoto,   // ({ photoDataUrl, meta, caption }) => Promise<{ ok, reaction, comments, postId, reason }>
  onOpenPhoneSns,   // () => void
} = {}) {
  let studioState = null;
  let editorState = null;
  const pressedKeys = new Set();
  let camLoopId = 0;
  let lastFrameTs = 0;
  let rmbDrag = null; // { lastX, lastY }

  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

  function syncCamInputs() {
    if (!studioEl || !studioState?.cam) return;
    const c = studioState.cam;
    const setIfNotFocused = (id, val) => {
      const el = studioEl.querySelector(`#${id}`);
      if (el && document.activeElement !== el) el.value = String(val);
    };
    setIfNotFocused('fpCamX', round2(c.x));
    setIfNotFocused('fpCamY', round2(c.y));
    setIfNotFocused('fpCamZ', round2(c.z));
    setIfNotFocused('fpRotX', round1(c.rx));
    setIfNotFocused('fpRotY', round1(c.ry));
    setIfNotFocused('fpRotZ', round1(c.rz));
  }

  function pushCameraToStage() {
    if (!studioState?.cam) return;
    applyCameraTransform?.(studioState.idolId, studioState.cam);
  }

  function stepFreeCamera(ts) {
    if (!studioState || editorState || !studioEl || studioEl.hidden) {
      camLoopId = 0;
      return;
    }
    const dt = lastFrameTs ? Math.min(0.05, (ts - lastFrameTs) / 1000) : 0.016;
    lastFrameTs = ts;
    if (studioState.cam && pressedKeys.size) {
      const fast = pressedKeys.has('shift') ? 2.4 : 1;
      const moveSpeed = 1.25 * fast * dt;
      const yaw = (studioState.cam.ry * Math.PI) / 180;
      const pitch = (studioState.cam.rx * Math.PI) / 180;
      // Forward vector in Three.js YXZ Euler space
      const fx = -Math.sin(yaw) * Math.cos(pitch);
      const fy = Math.sin(pitch);
      const fz = -Math.cos(yaw) * Math.cos(pitch);
      // Right vector
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);

      let moved = false;
      if (pressedKeys.has('w')) {
        studioState.cam.x += fx * moveSpeed;
        studioState.cam.y += fy * moveSpeed;
        studioState.cam.z += fz * moveSpeed;
        moved = true;
      }
      if (pressedKeys.has('s')) {
        studioState.cam.x -= fx * moveSpeed;
        studioState.cam.y -= fy * moveSpeed;
        studioState.cam.z -= fz * moveSpeed;
        moved = true;
      }
      if (pressedKeys.has('a')) {
        studioState.cam.x -= rx * moveSpeed;
        studioState.cam.z -= rz * moveSpeed;
        moved = true;
      }
      if (pressedKeys.has('d')) {
        studioState.cam.x += rx * moveSpeed;
        studioState.cam.z += rz * moveSpeed;
        moved = true;
      }
      if (pressedKeys.has('e')) {
        studioState.cam.y += moveSpeed * 0.85;
        moved = true;
      }
      if (pressedKeys.has('q')) {
        studioState.cam.y -= moveSpeed * 0.85;
        moved = true;
      }
      if (moved) {
        studioState.camDirty = true;
        pushCameraToStage();
        syncCamInputs();
      }
    }
    camLoopId = requestAnimationFrame(stepFreeCamera);
  }

  function startCameraLoop() {
    if (camLoopId) return;
    lastFrameTs = 0;
    camLoopId = requestAnimationFrame(stepFreeCamera);
  }

  function stopCameraLoop() {
    pressedKeys.clear();
    if (camLoopId) {
      cancelAnimationFrame(camLoopId);
      camLoopId = 0;
    }
  }

  function onKeyDown(e) {
    const tag = String(document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (editorState && !editorState.result && editorModalEl && !editorModalEl.hidden) {
      if ((e.key === 'Delete' || e.key === 'Backspace') && editorState.selectedLayerUid) {
        e.preventDefault();
        editorState.layers = editorState.layers.filter((l) => l.uid !== editorState.selectedLayerUid);
        editorState.selectedLayerUid = editorState.layers.length ? editorState.layers[editorState.layers.length - 1].uid : 0;
        renderEditor();
      }
      return;
    }
    if (!studioState || editorState || !studioEl || studioEl.hidden) return;
    const key = String(e.key || '').toLowerCase();
    if (['w', 'a', 's', 'd', 'q', 'e', 'shift'].includes(key)) {
      e.preventDefault();
      pressedKeys.add(key);
    }
  }

  function onKeyUp(e) {
    const key = String(e.key || '').toLowerCase();
    pressedKeys.delete(key);
  }

  function onWheel(e) {
    if (!studioState?.cam || editorState || !studioEl || studioEl.hidden) return;
    if (e.target.closest('.fphoto-dock')) return;
    e.preventDefault();
    const delta = Math.sign(e.deltaY) * 0.14;
    const yaw = (studioState.cam.ry * Math.PI) / 180;
    const pitch = (studioState.cam.rx * Math.PI) / 180;
    const fx = -Math.sin(yaw) * Math.cos(pitch);
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * Math.cos(pitch);
    studioState.cam.x -= fx * delta;
    studioState.cam.y -= fy * delta;
    studioState.cam.z -= fz * delta;
    studioState.camDirty = true;
    pushCameraToStage();
    syncCamInputs();
  }

  function onMouseDown(e) {
    if (e.button !== 2) return;
    if (!studioState?.cam || editorState || !studioEl || studioEl.hidden) return;
    if (e.target.closest('.fphoto-dock')) return;
    e.preventDefault();
    rmbDrag = { lastX: e.clientX, lastY: e.clientY };
  }

  function onMouseMove(e) {
    if (!rmbDrag || !studioState?.cam || editorState || !studioEl || studioEl.hidden) return;
    const dx = e.clientX - rmbDrag.lastX;
    const dy = e.clientY - rmbDrag.lastY;
    rmbDrag.lastX = e.clientX;
    rmbDrag.lastY = e.clientY;
    const sens = 0.22;
    studioState.cam.ry = (studioState.cam.ry - dx * sens + 540) % 360 - 180;
    studioState.cam.rx = Math.max(-80, Math.min(80, studioState.cam.rx - dy * sens));
    studioState.camDirty = true;
    pushCameraToStage();
    syncCamInputs();
  }

  function onMouseUp(e) {
    if (e.button === 2) rmbDrag = null;
  }

  function onContextMenu(e) {
    if (!studioState || editorState || !studioEl || studioEl.hidden) return;
    if (e.target.closest('.fphoto-dock')) return;
    e.preventDefault();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('contextmenu', onContextMenu);

  function openStudio(preferredIdolId = '') {
    const ctx = getContext?.();
    if (!ctx || !ctx.presentIdols?.length) return;
    const chosen = ctx.presentIdols.find((i) => i.id === preferredIdolId) || ctx.presentIdols[0];
    studioState = {
      idolId: chosen.id,
      poseId: PHOTO_POSES[0].id,
      faceId: PHOTO_FACES[0].id,
      lookId: PHOTO_LOOKS[0].id,
      effectId: '',
      baseCam: null,
      cam: null,
      camDirty: false,
    };
    onEnterStudio?.();
    if (studioEl) studioEl.hidden = false;
    renderStudio();
    startCameraLoop();
    void applyCurrentPose({ initCamera: true });
  }

  function closeStudio() {
    stopCameraLoop();
    studioState = null;
    if (studioEl) {
      studioEl.hidden = true;
      studioEl.replaceChildren();
    }
    onExitStudio?.();
  }

  async function applyCurrentPose({ initCamera = false } = {}) {
    if (!studioState) return;
    const pose = PHOTO_POSES.find((p) => p.id === studioState.poseId) || PHOTO_POSES[0];
    await onApplyPose?.({
      idolId: studioState.idolId,
      cue: pose.cue,
      face: studioState.faceId,
      look: studioState.lookId,
      effect: studioState.effectId,
      shot: 'medium',
      camera: 'medium_bust',
    });
    if (!studioState) return;
    if (initCamera || !studioState.cam) {
      const live = getCameraTransform?.(studioState.idolId);
      if (live) {
        studioState.baseCam = { ...live };
        studioState.cam = { ...live };
        syncCamInputs();
      }
    } else if (studioState.camDirty) {
      pushCameraToStage();
    }
  }

  function renderStudio() {
    if (!studioEl || !studioState) return;
    const ctx = getContext?.() || { presentIdols: [], locationLabel: '学园', timeLabel: '白天' };
    const subjectRow = ctx.presentIdols.length > 1
      ? `<div class="fphoto-ctrl-row">
          <span class="fphoto-ctrl-label">对象</span>
          ${ctx.presentIdols.map((i) => `<button type="button" class="fphoto-chip${i.id === studioState.idolId ? ' is-active' : ''}" data-fp-set="idolId" data-fp-val="${esc(i.id)}">${esc(i.short)}</button>`).join('')}
        </div>`
      : '';

    const activeIdol = ctx.presentIdols.find((i) => i.id === studioState.idolId) || ctx.presentIdols[0];
    studioEl.innerHTML = `
      <div class="fphoto-vf-grid" aria-hidden="true"></div>
      <div class="fphoto-top">
        <span class="fphoto-badge"><i class="fphoto-rec-dot"></i>3D 摄影模式 · ${esc(activeIdol?.name || '')} · ${esc(ctx.locationLabel)}</span>
        <button type="button" class="fphoto-exit-btn" data-fp-exit>退出拍照</button>
      </div>
      <div class="fphoto-dock">
        ${subjectRow}
        <div class="fphoto-ctrl-row">
          <span class="fphoto-ctrl-label">Pose</span>
          ${PHOTO_POSES.map((p) => `<button type="button" class="fphoto-chip${p.id === studioState.poseId ? ' is-active' : ''}" data-fp-set="poseId" data-fp-val="${p.id}">${esc(p.label)}</button>`).join('')}
        </div>
        <div class="fphoto-ctrl-row">
          <span class="fphoto-ctrl-label">表情</span>
          ${PHOTO_FACES.map((f) => `<button type="button" class="fphoto-chip${f.id === studioState.faceId ? ' is-active' : ''}" data-fp-set="faceId" data-fp-val="${f.id}">${esc(f.label)}</button>`).join('')}
        </div>
        <div class="fphoto-ctrl-row">
          <span class="fphoto-ctrl-label">视线</span>
          ${PHOTO_LOOKS.map((l) => `<button type="button" class="fphoto-chip${l.id === studioState.lookId ? ' is-active' : ''}" data-fp-set="lookId" data-fp-val="${l.id}">${esc(l.label)}</button>`).join('')}
          <span class="fphoto-ctrl-label" style="margin-left:8px;">特效</span>
          ${PHOTO_EFFECTS.map((e) => `<button type="button" class="fphoto-chip${e.id === studioState.effectId ? ' is-active' : ''}" data-fp-set="effectId" data-fp-val="${e.id}">${esc(e.label)}</button>`).join('')}
        </div>
        <div class="fphoto-cam-bar">
          <div class="fphoto-cam-group">
            <span>位置</span>
            <label class="fphoto-xyz-field">X<input id="fpCamX" type="number" step="0.05" value="${round2(studioState.cam?.x || 0)}"></label>
            <label class="fphoto-xyz-field">Y<input id="fpCamY" type="number" step="0.05" value="${round2(studioState.cam?.y || 1.2)}"></label>
            <label class="fphoto-xyz-field">Z<input id="fpCamZ" type="number" step="0.05" value="${round2(studioState.cam?.z || 2.2)}"></label>
          </div>
          <div class="fphoto-cam-group">
            <span>方向°</span>
            <label class="fphoto-xyz-field">X<input id="fpRotX" type="number" step="1" value="${round1(studioState.cam?.rx || 0)}"></label>
            <label class="fphoto-xyz-field">Y<input id="fpRotY" type="number" step="1" value="${round1(studioState.cam?.ry || 0)}"></label>
            <label class="fphoto-xyz-field">Z<input id="fpRotZ" type="number" step="1" value="${round1(studioState.cam?.rz || 0)}"></label>
          </div>
          <button type="button" class="fphoto-chip" data-fp-reset-cam>↺ 重置机位</button>
          <span class="fphoto-wasd-tip">WASD 移动 · Q/E 升降 · 右键拖动改方向 · 滚轮缩放</span>
        </div>
        <div class="fphoto-shutter-bar">
          <span class="fphoto-shutter-tip">用 WASD 和方向 XYZ 自由构图，按下快门进入 Ins / 拍立得修图器</span>
          <button type="button" class="fphoto-shutter-btn" data-fp-shutter>📷 咔嚓！拍一张</button>
        </div>
      </div>
    `;
  }

  async function takeShutter() {
    if (!studioState) return;
    if (flashEl) {
      flashEl.classList.remove('is-flashing');
      void flashEl.offsetWidth;
      flashEl.classList.add('is-flashing');
    }
    const img = await onCaptureFrame?.();
    if (!img) return;
    const ctx = getContext?.() || { presentIdols: [], locationLabel: '初星学园', timeLabel: '白天', day: 1 };
    const idol = ctx.presentIdols.find((i) => i.id === studioState.idolId) || ctx.presentIdols[0] || { id: '', name: '偶像', costumeLabel: '日常服装' };
    const pose = PHOTO_POSES.find((p) => p.id === studioState.poseId) || PHOTO_POSES[0];
    const face = PHOTO_FACES.find((f) => f.id === studioState.faceId) || PHOTO_FACES[0];
    const look = PHOTO_LOOKS.find((l) => l.id === studioState.lookId) || PHOTO_LOOKS[0];
    const eff = PHOTO_EFFECTS.find((e) => e.id === studioState.effectId) || PHOTO_EFFECTS[0];
    const c = studioState.cam;
    const shotDesc = c
      ? (c.rx > 8 ? '俯拍自由机位' : (c.rx < -8 ? '仰拍自由机位' : (Math.abs(c.ry) > 15 ? '侧角自由机位' : '自由构图人像')))
      : '自由构图人像';

    editorState = {
      sourceImg: img,
      idolId: idol.id,
      idolName: idol.name,
      costumeLabel: idol.costumeLabel || '日常服装',
      locationLabel: ctx.locationLabel || '初星学园',
      timeLabel: ctx.timeLabel || '白天',
      day: ctx.day || 1,
      poseLabel: pose.desc,
      faceLabel: face.desc,
      lookLabel: look.desc,
      effectLabel: eff.desc,
      shotLabel: shotDesc,
      frameId: 'polaroid',
      filterId: 'polaroid',
      stickerCat: 'head',
      layers: [],          // PS-style unified layers: { uid, kind: 'sticker'|'text', label, src?, baseW, baseH, text?, color?, x, y, scale, rotation, opacity }
      selectedLayerUid: 0,
      strokes: [],         // { color, width, points: [{x, y}] }
      drawMode: false,
      brushColor: BRUSH_COLORS[0],
      textColor: '#2b2420',
      caption: '',
      publishing: false,
      result: null,        // { photoDataUrl, reaction, comments }
      uidSeq: 1,
    };
    if (studioEl) studioEl.hidden = true;
    if (editorModalEl) editorModalEl.hidden = false;
    renderEditor();
  }

  function closeEditor({ returnToStudio = false } = {}) {
    editorState = null;
    if (editorModalEl) {
      editorModalEl.hidden = true;
      editorModalEl.replaceChildren();
    }
    if (returnToStudio && studioState && studioEl) {
      studioEl.hidden = false;
      startCameraLoop();
      if (studioState.camDirty) pushCameraToStage();
    } else {
      closeStudio();
    }
  }

  function layerHalfSize(layer, ctx) {
    if (layer.kind === 'text') {
      const sz = layer.baseSize || 34;
      let w = Math.max(80, String(layer.text || '').length * sz * 0.92);
      if (ctx) {
        ctx.save();
        ctx.font = `800 ${sz}px "KaiTi", "STKaiti", "Segoe Script", cursive`;
        w = Math.max(60, ctx.measureText(layer.text || '').width + 18);
        ctx.restore();
      }
      return { hw: (w * layer.scale) / 2, hh: ((sz + 14) * layer.scale) / 2 };
    }
    return {
      hw: ((layer.baseW || 120) * layer.scale) / 2,
      hh: ((layer.baseH || 90) * layer.scale) / 2,
    };
  }

  function layerHandles(layer, ctx) {
    const { hw, hh } = layerHalfSize(layer, ctx);
    const rad = ((layer.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const toWorld = (lx, ly) => ({
      x: layer.x + lx * cos - ly * sin,
      y: layer.y + lx * sin + ly * cos,
    });
    return {
      hw,
      hh,
      rotate: toWorld(0, -hh - 26),
      scale: toWorld(hw + 4, hh + 4),
      del: toWorld(hw + 4, -hh - 4),
    };
  }

  function drawEditorCanvas(canvas, { forExport = false } = {}) {
    if (!canvas || !editorState) return;
    const W = 600;
    const H = editorState.frameId === 'polaroid' ? 760 : (editorState.frameId === 'ins' ? 740 : 750);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    // Frame layout box
    let px = 0; let py = 0; let pw = W; let ph = H;
    if (editorState.frameId === 'polaroid') {
      ctx.fillStyle = '#fffdf8';
      ctx.fillRect(0, 0, W, H);
      px = 34; py = 36; pw = W - 68; ph = 560;
    } else if (editorState.frameId === 'ins') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      px = 20; py = 64; pw = W - 40; ph = 560;
    } else if (editorState.frameId === 'magazine') {
      ctx.fillStyle = '#fff8ef';
      ctx.fillRect(0, 0, W, H);
      px = 18; py = 18; pw = W - 36; ph = H - 36;
    }

    // Draw filtered source image (center cover crop)
    const img = editorState.sourceImg;
    const flt = PHOTO_FILTERS.find((f) => f.id === editorState.filterId) || PHOTO_FILTERS[0];
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py, pw, ph);
    ctx.clip();

    ctx.filter = flt.css || 'none';
    const imgRatio = img.width / Math.max(1, img.height);
    const boxRatio = pw / ph;
    let sx = 0; let sy = 0; let sw = img.width; let sh = img.height;
    if (imgRatio > boxRatio) {
      sw = img.height * boxRatio;
      sx = (img.width - sw) / 2;
    } else {
      sh = img.width / boxRatio;
      sy = (img.height - sh) * 0.25;
    }
    ctx.drawImage(img, sx, sy, sw, sh, px, py, pw, ph);
    ctx.filter = 'none';

    if (flt.tint) {
      ctx.fillStyle = flt.tint;
      ctx.fillRect(px, py, pw, ph);
    }
    if (flt.vignette > 0) {
      const grad = ctx.createRadialGradient(px + pw / 2, py + ph / 2, pw * 0.25, px + pw / 2, py + ph / 2, pw * 0.85);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(20,12,8,${flt.vignette})`);
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, pw, ph);
    }
    ctx.restore();

    // Frame chrome & typography
    if (editorState.frameId === 'polaroid') {
      ctx.strokeStyle = 'rgba(43,36,32,0.12)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px, py, pw, ph);
      ctx.fillStyle = '#4a3e36';
      ctx.font = '700 22px "Segoe Script", "KaiTi", "STKaiti", cursive';
      ctx.fillText(`${editorState.idolName} · ${editorState.locationLabel}`, px + 6, py + ph + 56);
      ctx.fillStyle = '#9a897b';
      ctx.font = '700 15px monospace';
      ctx.fillText(`DAY ${editorState.day}  ${editorState.timeLabel}  //  HATSUBOSHI`, px + 6, py + ph + 94);
    } else if (editorState.frameId === 'ins') {
      ctx.fillStyle = '#f37f1c';
      ctx.beginPath();
      ctx.arc(44, 34, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '900 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★', 44, 40);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#2b2420';
      ctx.font = '800 17px sans-serif';
      ctx.fillText(editorState.idolName, 70, 32);
      ctx.fillStyle = '#8c7a6c';
      ctx.font = '600 13px sans-serif';
      ctx.fillText(`${editorState.locationLabel} · ${editorState.timeLabel}`, 70, 50);
      ctx.fillStyle = '#2b2420';
      ctx.font = '700 22px sans-serif';
      ctx.fillText('♥   💬   ✈', 28, py + ph + 44);
      ctx.fillStyle = '#5c4e44';
      ctx.font = '600 15px sans-serif';
      const cap = editorState.caption ? editorState.caption.slice(0, 26) : `${editorState.idolName} 的日常抓拍 ✨`;
      ctx.fillText(cap, 28, py + ph + 80);
    } else if (editorState.frameId === 'magazine') {
      ctx.strokeStyle = '#f37f1c';
      ctx.lineWidth = 4;
      ctx.strokeRect(px, py, pw, ph);
      ctx.fillStyle = 'rgba(243, 127, 28, 0.92)';
      ctx.fillRect(px, py, pw, 62);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 32px Impact, Arial Black, sans-serif';
      ctx.fillText('HATSUBOSHI WEEKLY', px + 18, py + 44);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(px + 16, py + ph - 78, 250, 58);
      ctx.fillStyle = '#e5640d';
      ctx.font = '900 24px sans-serif';
      ctx.fillText(editorState.idolName, px + 28, py + ph - 44);
      ctx.fillStyle = '#5c4e44';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(`SPECIAL SNAP // ${editorState.locationLabel}`, px + 28, py + ph - 26);
    }

    // Freehand doodle strokes
    for (const s of editorState.strokes) {
      if (s.points.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i += 1) ctx.lineTo(s.points[i].x, s.points[i].y);
      ctx.stroke();
      ctx.restore();
    }

    // Unified PS-style layers (stickers + handwritten texts, bottom -> top)
    for (const layer of editorState.layers) {
      ctx.save();
      ctx.translate(layer.x, layer.y);
      ctx.rotate(((layer.rotation || 0) * Math.PI) / 180);
      ctx.scale(layer.scale || 1, layer.scale || 1);
      ctx.globalAlpha = layer.opacity ?? 1;
      if (layer.kind === 'sticker') {
        const simg = getStickerImage(layer.src, () => {
          const cur = editorModalEl?.querySelector('#fphotoCanvas');
          if (cur) drawEditorCanvas(cur);
        });
        const bw = layer.baseW || 120;
        const bh = layer.baseH || 90;
        if (simg) {
          ctx.drawImage(simg, -bw / 2, -bh / 2, bw, bh);
        } else {
          ctx.strokeStyle = 'rgba(243,127,28,0.5)';
          ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
        }
      } else if (layer.kind === 'text') {
        const sz = layer.baseSize || 34;
        ctx.font = `800 ${sz}px "KaiTi", "STKaiti", "Segoe Script", cursive`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 6;
        ctx.strokeStyle = layer.color === '#ffffff' ? 'rgba(43,36,32,0.78)' : 'rgba(255,255,255,0.92)';
        ctx.strokeText(layer.text, 0, 0);
        ctx.fillStyle = layer.color || '#2b2420';
        ctx.fillText(layer.text, 0, 0);
      }
      ctx.restore();
    }

    // PS-style transform selection box & handles (omitted when exporting)
    if (!forExport && !editorState.drawMode && editorState.selectedLayerUid) {
      const sel = editorState.layers.find((l) => l.uid === editorState.selectedLayerUid);
      if (sel) {
        const { hw, hh, rotate, scale, del } = layerHandles(sel, ctx);
        ctx.save();
        ctx.translate(sel.x, sel.y);
        ctx.rotate(((sel.rotation || 0) * Math.PI) / 180);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.strokeRect(-hw - 4, -hh - 4, (hw + 4) * 2, (hh + 4) * 2);
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = '#f37f1c';
        ctx.lineWidth = 2;
        ctx.strokeRect(-hw - 4, -hh - 4, (hw + 4) * 2, (hh + 4) * 2);
        ctx.setLineDash([]);
        // Connector line to rotate handle
        ctx.beginPath();
        ctx.moveTo(0, -hh - 4);
        ctx.lineTo(0, -hh - 26);
        ctx.strokeStyle = '#0ea5e9';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();

        // Draw circular handles in screen space
        const drawHandle = (pt, fill, label) => {
          ctx.save();
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 12, 0, Math.PI * 2);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = '900 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, pt.x, pt.y + 0.5);
          ctx.restore();
        };
        drawHandle(rotate, '#0ea5e9', '↻');
        drawHandle(scale, '#f37f1c', '⤢');
        drawHandle(del, '#e11d48', '×');
      }
    }
  }

  function exportCompressedPhoto(canvas) {
    drawEditorCanvas(canvas, { forExport: true });
    // Resize to max width 480px JPEG (0.82) so localStorage stays lean (~35KB/photo)
    const maxW = 480;
    const scale = Math.min(1, maxW / canvas.width);
    const out = document.createElement('canvas');
    out.width = Math.round(canvas.width * scale);
    out.height = Math.round(canvas.height * scale);
    out.getContext('2d').drawImage(canvas, 0, 0, out.width, out.height);
    drawEditorCanvas(canvas, { forExport: false });
    return out.toDataURL('image/jpeg', 0.82);
  }

  function syncLayerSliderUI(layer) {
    if (!editorModalEl || !layer) return;
    const sc = editorModalEl.querySelector('#feLayerScale');
    const scVal = editorModalEl.querySelector('#feLayerScaleVal');
    if (sc) sc.value = String(Math.round((layer.scale || 1) * 100));
    if (scVal) scVal.textContent = `${Math.round((layer.scale || 1) * 100)}%`;
    const rt = editorModalEl.querySelector('#feLayerRot');
    const rtVal = editorModalEl.querySelector('#feLayerRotVal');
    if (rt) rt.value = String(Math.round(layer.rotation || 0));
    if (rtVal) rtVal.textContent = `${Math.round(layer.rotation || 0)}°`;
  }

  function bindCanvasInteractions(canvas) {
    if (!canvas || !editorState) return;
    let activeOp = null; // { mode: 'move'|'scale'|'rotate', layer, ... }
    let activeStroke = null;
    const ctx = canvas.getContext('2d');

    const toCanvasPt = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * canvas.height,
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!editorState) return;
      const pt = toCanvasPt(e);
      canvas.setPointerCapture?.(e.pointerId);
      if (editorState.drawMode) {
        activeStroke = { color: editorState.brushColor, width: 6, points: [pt] };
        editorState.strokes.push(activeStroke);
        drawEditorCanvas(canvas);
        return;
      }

      // 1. Check handles of currently selected layer first
      if (editorState.selectedLayerUid) {
        const sel = editorState.layers.find((l) => l.uid === editorState.selectedLayerUid);
        if (sel) {
          const h = layerHandles(sel, ctx);
          if (Math.hypot(pt.x - h.del.x, pt.y - h.del.y) <= 16) {
            editorState.layers = editorState.layers.filter((l) => l.uid !== sel.uid);
            editorState.selectedLayerUid = editorState.layers.length ? editorState.layers[editorState.layers.length - 1].uid : 0;
            renderEditor();
            return;
          }
          if (Math.hypot(pt.x - h.rotate.x, pt.y - h.rotate.y) <= 16) {
            const startAng = Math.atan2(pt.y - sel.y, pt.x - sel.x);
            activeOp = { mode: 'rotate', layer: sel, startAng, baseRot: sel.rotation || 0 };
            return;
          }
          if (Math.hypot(pt.x - h.scale.x, pt.y - h.scale.y) <= 16) {
            const startDist = Math.max(12, Math.hypot(pt.x - sel.x, pt.y - sel.y));
            activeOp = { mode: 'scale', layer: sel, startDist, baseScale: sel.scale || 1 };
            return;
          }
        }
      }

      // 2. Hit test layers topmost -> bottom (accounting for rotation)
      for (let i = editorState.layers.length - 1; i >= 0; i -= 1) {
        const layer = editorState.layers[i];
        const { hw, hh } = layerHalfSize(layer, ctx);
        const rad = -((layer.rotation || 0) * Math.PI) / 180;
        const dx = pt.x - layer.x;
        const dy = pt.y - layer.y;
        const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
        if (Math.abs(lx) <= hw + 10 && Math.abs(ly) <= hh + 10) {
          const changed = editorState.selectedLayerUid !== layer.uid;
          editorState.selectedLayerUid = layer.uid;
          activeOp = { mode: 'move', layer, dx: layer.x - pt.x, dy: layer.y - pt.y };
          if (changed) {
            // Re-render panel only on pointerup so drag stays smooth; redraw canvas now
            drawEditorCanvas(canvas);
            syncLayerSliderUI(layer);
          }
          return;
        }
      }

      // 3. Clicked empty background -> deselect
      if (editorState.selectedLayerUid) {
        editorState.selectedLayerUid = 0;
        renderEditor();
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!editorState) return;
      if (activeStroke) {
        activeStroke.points.push(toCanvasPt(e));
        drawEditorCanvas(canvas);
      } else if (activeOp) {
        const pt = toCanvasPt(e);
        const layer = activeOp.layer;
        if (activeOp.mode === 'move') {
          layer.x = pt.x + activeOp.dx;
          layer.y = pt.y + activeOp.dy;
        } else if (activeOp.mode === 'scale') {
          const dist = Math.max(12, Math.hypot(pt.x - layer.x, pt.y - layer.y));
          layer.scale = Math.max(0.25, Math.min(3.0, activeOp.baseScale * (dist / activeOp.startDist)));
          syncLayerSliderUI(layer);
        } else if (activeOp.mode === 'rotate') {
          const ang = Math.atan2(pt.y - layer.y, pt.x - layer.x);
          let deg = activeOp.baseRot + ((ang - activeOp.startAng) * 180) / Math.PI;
          deg = ((deg + 180) % 360 + 360) % 360 - 180;
          layer.rotation = Math.round(deg);
          syncLayerSliderUI(layer);
        }
        drawEditorCanvas(canvas);
      }
    });

    const endPtr = () => {
      const hadOp = Boolean(activeOp);
      activeOp = null;
      activeStroke = null;
      if (hadOp) renderEditor();
    };
    canvas.addEventListener('pointerup', endPtr);
    canvas.addEventListener('pointercancel', endPtr);
  }

  function renderEditor() {
    if (!editorModalEl || !editorState) return;
    if (editorState.result) {
      const r = editorState.result;
      editorModalEl.innerHTML = `<div class="fphoto-editor">
        <header class="fphoto-editor-head">
          <div>
            <h2>✨ 已发布到初星圈！</h2>
            <small>${esc(editorState.idolName)} 的新动态已上线，好感 +2</small>
          </div>
          <button type="button" class="fphoto-exit-btn" data-fe-close>关闭</button>
        </header>
        <div class="fphoto-result-box">
          <img class="fphoto-result-img" src="${r.photoDataUrl}" alt="成图预览">
          <div>
            <div class="fphoto-reaction-card">
              <strong>💬 ${esc(editorState.idolName)} 看到成图后的反应</strong>
              <p>${esc(r.reaction)}</p>
            </div>
            <h3 style="margin:0 0 8px;font-size:13px;color:#c8440a;">初星圈网友热评（${r.comments.length}）</h3>
            <ul class="fphoto-comments-list">
              ${r.comments.map((c) => `<li><b>${esc(c.author)}</b>${esc(c.text)}</li>`).join('')}
            </ul>
          </div>
        </div>
        <footer class="fphoto-pub-bar">
          <button type="button" class="fphoto-btn-ghost" data-fe-retake>再拍一张</button>
          <button type="button" class="fphoto-btn-primary" data-fe-open-sns>📱 打开手机初星圈查看</button>
        </footer>
      </div>`;
      return;
    }

    const selLayer = editorState.layers.find((l) => l.uid === editorState.selectedLayerUid) || null;
    const catStickers = PHOTO_STICKERS.filter((s) => s.cat === editorState.stickerCat);
    const layersPanelHtml = editorState.layers.length
      ? `
        ${selLayer ? `<div class="fphoto-layer-sliders">
          <div class="fphoto-slider-row"><span>缩放</span><input id="feLayerScale" type="range" min="25" max="280" value="${Math.round((selLayer.scale || 1) * 100)}"><em id="feLayerScaleVal">${Math.round((selLayer.scale || 1) * 100)}%</em></div>
          <div class="fphoto-slider-row"><span>旋转</span><input id="feLayerRot" type="range" min="-180" max="180" value="${Math.round(selLayer.rotation || 0)}"><em id="feLayerRotVal">${Math.round(selLayer.rotation || 0)}°</em></div>
          <div class="fphoto-slider-row"><span>透明</span><input id="feLayerAlpha" type="range" min="20" max="100" value="${Math.round((selLayer.opacity ?? 1) * 100)}"><em id="feLayerAlphaVal">${Math.round((selLayer.opacity ?? 1) * 100)}%</em></div>
        </div>` : ''}
        <div class="fphoto-layers-list">
          ${[...editorState.layers].reverse().map((l) => `
            <div class="fphoto-layer-row${l.uid === editorState.selectedLayerUid ? ' is-selected' : ''}" data-fe-select-layer="${l.uid}">
              <span class="fphoto-layer-thumb">${l.kind === 'sticker' ? `<img src="${l.src}" alt="">` : 'T'}</span>
              <span class="fphoto-layer-name">${esc(l.label)}</span>
              <span class="fphoto-layer-btns">
                <button type="button" data-fe-layer-up="${l.uid}" title="上移一层">▲</button>
                <button type="button" data-fe-layer-down="${l.uid}" title="下移一层">▼</button>
                <button type="button" class="is-del" data-fe-layer-del="${l.uid}" title="删除图层">✕</button>
              </span>
            </div>
          `).join('')}
        </div>`
      : '<span style="font-size:11.5px;color:#8c7a6c;">点击上方贴纸或添加文字即可创建图层（画布支持直接拖动、缩放、旋转与删除）</span>';

    editorModalEl.innerHTML = `<div class="fphoto-editor">
      <header class="fphoto-editor-head">
        <div>
          <h2>🎞️ Ins / 拍立得修图编辑器</h2>
          <small>${esc(editorState.idolName)} · ${esc(editorState.locationLabel)} · ${esc(editorState.poseLabel)} / ${esc(editorState.faceLabel)}</small>
        </div>
        <button type="button" class="fphoto-exit-btn" data-fe-retake>重拍</button>
      </header>
      <div class="fphoto-editor-body">
        <div class="fphoto-canvas-pane">
          <canvas id="fphotoCanvas" class="fphoto-canvas${editorState.drawMode ? ' is-drawing' : ''}"></canvas>
          <span class="fphoto-canvas-hint">${editorState.drawMode ? '✏️ 画笔涂鸦模式：直接在照片上拖动绘制' : '👆 图层模式：点击选中图层 · 拖拽移动 · ⤢缩放 · ↻旋转 · ×或Delete删除'}</span>
        </div>
        <div class="fphoto-tools-pane">
          <section class="fphoto-tool-sec">
            <h3>1. 相框 & 滤镜</h3>
            <div class="fphoto-opt-row">
              ${PHOTO_FRAMES.map((f) => `<button type="button" class="fphoto-opt-btn${f.id === editorState.frameId ? ' is-active' : ''}" data-fe-frame="${f.id}">${esc(f.label)}</button>`).join('')}
            </div>
            <div class="fphoto-opt-row">
              ${PHOTO_FILTERS.map((f) => `<button type="button" class="fphoto-opt-btn${f.id === editorState.filterId ? ' is-active' : ''}" data-fe-filter="${f.id}">${esc(f.label)}</button>`).join('')}
            </div>
          </section>
          <section class="fphoto-tool-sec">
            <h3>2. 自拍贴纸库（${PHOTO_STICKERS.length} 款透明素材，点击添加图层）</h3>
            <div class="fphoto-sticker-tabs">
              ${PHOTO_STICKER_CATEGORIES.map((c) => `<button type="button" class="fphoto-opt-btn${c.id === editorState.stickerCat ? ' is-active' : ''}" data-fe-stcat="${c.id}">${esc(c.label)}</button>`).join('')}
            </div>
            <div class="fphoto-sticker-grid">
              ${catStickers.map((s) => `<button type="button" class="fphoto-sticker-tile" data-fe-sticker="${s.id}" title="${esc(s.label)}"><img src="${s.src}" alt="${esc(s.label)}" loading="lazy"><span>${esc(s.label)}</span></button>`).join('')}
            </div>
          </section>
          <section class="fphoto-tool-sec">
            <h3>3. 图层与变换（${editorState.layers.length} 个图层）</h3>
            ${layersPanelHtml}
          </section>
          <section class="fphoto-tool-sec">
            <h3>4. 手写体文字 & 自由画笔</h3>
            <div class="fphoto-input-row">
              <input id="fphotoDoodleText" type="text" maxlength="20" placeholder="输入手写涂鸦，如：今天也很努力！">
              <button type="button" class="fphoto-opt-btn is-active" data-fe-add-text>添加文字图层</button>
            </div>
            <div class="fphoto-opt-row" style="align-items:center;">
              <button type="button" class="fphoto-opt-btn${editorState.drawMode ? ' is-active' : ''}" data-fe-toggle-draw>${editorState.drawMode ? '✏️ 画笔中（点此切回图层）' : '✏️ 自由画笔'}</button>
              ${BRUSH_COLORS.map((col) => `<button type="button" class="fphoto-color-dot${col === editorState.brushColor ? ' is-active' : ''}" style="background:${col}" data-fe-color="${col}" aria-label="颜色"></button>`).join('')}
              ${editorState.strokes.length ? '<button type="button" class="fphoto-opt-btn" data-fe-undo-stroke>撤销一笔</button>' : ''}
            </div>
          </section>
          <section class="fphoto-tool-sec">
            <h3>5. 初星圈配文</h3>
            <textarea id="fphotoCaption" class="fphoto-caption-input" maxlength="140" placeholder="写一句配文发到初星圈，例如：训练结束后的小憩。">${esc(editorState.caption)}</textarea>
          </section>
        </div>
      </div>
      <footer class="fphoto-pub-bar">
        <button type="button" class="fphoto-btn-ghost" data-fe-download>💾 保存原图</button>
        <button type="button" class="fphoto-btn-ghost" data-fe-close>放弃</button>
        <button type="button" class="fphoto-btn-primary" data-fe-publish${editorState.publishing ? ' disabled' : ''}>${editorState.publishing ? '✨ 正在发布并生成偶像吐槽与热评…' : '✨ 发布到初星圈'}</button>
      </footer>
    </div>`;

    const canvas = editorModalEl.querySelector('#fphotoCanvas');
    drawEditorCanvas(canvas);
    bindCanvasInteractions(canvas);
    editorModalEl.querySelector('#fphotoCaption')?.addEventListener('input', (e) => {
      if (!editorState) return;
      editorState.caption = e.target.value;
      if (editorState.frameId === 'ins') drawEditorCanvas(canvas);
    });
    const bindSlider = (id, valId, fn) => {
      editorModalEl.querySelector(`#${id}`)?.addEventListener('input', (e) => {
        if (!editorState) return;
        const layer = editorState.layers.find((l) => l.uid === editorState.selectedLayerUid);
        if (!layer) return;
        const txt = fn(layer, Number(e.target.value));
        const ve = editorModalEl.querySelector(`#${valId}`);
        if (ve) ve.textContent = txt;
        drawEditorCanvas(canvas);
      });
    };
    bindSlider('feLayerScale', 'feLayerScaleVal', (l, v) => { l.scale = v / 100; return `${v}%`; });
    bindSlider('feLayerRot', 'feLayerRotVal', (l, v) => { l.rotation = v; return `${v}°`; });
    bindSlider('feLayerAlpha', 'feLayerAlphaVal', (l, v) => { l.opacity = v / 100; return `${v}%`; });
  }

  studioEl?.addEventListener('click', (e) => {
    if (e.target.closest('[data-fp-exit]')) {
      closeStudio();
      return;
    }
    if (e.target.closest('[data-fp-shutter]')) {
      void takeShutter();
      return;
    }
    if (e.target.closest('[data-fp-reset-cam]') && studioState?.baseCam) {
      studioState.cam = { ...studioState.baseCam };
      studioState.camDirty = false;
      pushCameraToStage();
      syncCamInputs();
      return;
    }
    const chip = e.target.closest('[data-fp-set]');
    if (chip && studioState) {
      const field = chip.dataset.fpSet;
      studioState[field] = chip.dataset.fpVal;
      renderStudio();
      void applyCurrentPose({ initCamera: field === 'idolId' });
    }
  });

  studioEl?.addEventListener('input', (e) => {
    if (!studioState) return;
    const id = e.target?.id;
    if (!['fpCamX', 'fpCamY', 'fpCamZ', 'fpRotX', 'fpRotY', 'fpRotZ'].includes(id)) return;
    if (!studioState.cam) {
      const live = getCameraTransform?.(studioState.idolId) || { x: 0, y: 1.2, z: 2.2, rx: 0, ry: 0, rz: 0 };
      studioState.cam = { ...live };
      studioState.baseCam = studioState.baseCam || { ...live };
    }
    const val = Number(e.target.value);
    if (!Number.isFinite(val)) return;
    if (id === 'fpCamX') studioState.cam.x = val;
    if (id === 'fpCamY') studioState.cam.y = val;
    if (id === 'fpCamZ') studioState.cam.z = val;
    if (id === 'fpRotX') studioState.cam.rx = val;
    if (id === 'fpRotY') studioState.cam.ry = val;
    if (id === 'fpRotZ') studioState.cam.rz = val;
    studioState.camDirty = true;
    pushCameraToStage();
  });

  editorModalEl?.addEventListener('click', async (e) => {
    if (!editorState) return;
    if (e.target.closest('[data-fe-close]')) {
      closeEditor({ returnToStudio: false });
      return;
    }
    if (e.target.closest('[data-fe-retake]')) {
      closeEditor({ returnToStudio: true });
      return;
    }
    if (e.target.closest('[data-fe-open-sns]')) {
      closeEditor({ returnToStudio: false });
      onOpenPhoneSns?.();
      return;
    }
    const frameBtn = e.target.closest('[data-fe-frame]');
    if (frameBtn) {
      editorState.frameId = frameBtn.dataset.feFrame;
      renderEditor();
      return;
    }
    const filterBtn = e.target.closest('[data-fe-filter]');
    if (filterBtn) {
      editorState.filterId = filterBtn.dataset.feFilter;
      renderEditor();
      return;
    }
    const stCatBtn = e.target.closest('[data-fe-stcat]');
    if (stCatBtn) {
      editorState.stickerCat = stCatBtn.dataset.feStcat || 'head';
      renderEditor();
      return;
    }
    const stBtn = e.target.closest('[data-fe-sticker]');
    if (stBtn) {
      const def = PHOTO_STICKERS.find((s) => s.id === stBtn.dataset.feSticker);
      if (def) {
        editorState.drawMode = false;
        const maxSide = def.cat === 'head' ? 185 : (def.cat === 'text' ? 210 : 120);
        const ratio = Math.min(maxSide / Math.max(1, def.w), maxSide / Math.max(1, def.h));
        const uid = editorState.uidSeq++;
        editorState.layers.push({
          uid,
          kind: 'sticker',
          stickerId: def.id,
          label: def.label,
          src: def.src,
          baseW: Math.round(def.w * ratio),
          baseH: Math.round(def.h * ratio),
          x: def.cat === 'head' ? 300 : 210 + (editorState.layers.length % 4) * 55,
          y: def.cat === 'head' ? 175 : 240 + (editorState.layers.length % 3) * 65,
          scale: 1,
          rotation: 0,
          opacity: 1,
        });
        editorState.selectedLayerUid = uid;
        renderEditor();
      }
      return;
    }
    const delLayerBtn = e.target.closest('[data-fe-layer-del]');
    if (delLayerBtn) {
      const uid = Number(delLayerBtn.dataset.feLayerDel);
      editorState.layers = editorState.layers.filter((l) => l.uid !== uid);
      if (editorState.selectedLayerUid === uid) {
        editorState.selectedLayerUid = editorState.layers.length ? editorState.layers[editorState.layers.length - 1].uid : 0;
      }
      renderEditor();
      return;
    }
    const upLayerBtn = e.target.closest('[data-fe-layer-up]');
    if (upLayerBtn) {
      const uid = Number(upLayerBtn.dataset.feLayerUp);
      const idx = editorState.layers.findIndex((l) => l.uid === uid);
      if (idx !== -1 && idx < editorState.layers.length - 1) {
        [editorState.layers[idx], editorState.layers[idx + 1]] = [editorState.layers[idx + 1], editorState.layers[idx]];
        renderEditor();
      }
      return;
    }
    const downLayerBtn = e.target.closest('[data-fe-layer-down]');
    if (downLayerBtn) {
      const uid = Number(downLayerBtn.dataset.feLayerDown);
      const idx = editorState.layers.findIndex((l) => l.uid === uid);
      if (idx > 0) {
        [editorState.layers[idx], editorState.layers[idx - 1]] = [editorState.layers[idx - 1], editorState.layers[idx]];
        renderEditor();
      }
      return;
    }
    const selLayerRow = e.target.closest('[data-fe-select-layer]');
    if (selLayerRow) {
      editorState.drawMode = false;
      editorState.selectedLayerUid = Number(selLayerRow.dataset.feSelectLayer) || 0;
      renderEditor();
      return;
    }
    if (e.target.closest('[data-fe-add-text]')) {
      const inp = editorModalEl.querySelector('#fphotoDoodleText');
      const val = String(inp?.value || '').trim();
      if (val) {
        editorState.drawMode = false;
        const uid = editorState.uidSeq++;
        editorState.layers.push({
          uid,
          kind: 'text',
          label: `文字「${val}」`,
          text: val,
          color: editorState.brushColor,
          baseSize: 34,
          x: 300,
          y: 500 - (editorState.layers.length % 3) * 48,
          scale: 1,
          rotation: 0,
          opacity: 1,
        });
        editorState.selectedLayerUid = uid;
        renderEditor();
      }
      return;
    }
    if (e.target.closest('[data-fe-toggle-draw]')) {
      editorState.drawMode = !editorState.drawMode;
      renderEditor();
      return;
    }
    const colBtn = e.target.closest('[data-fe-color]');
    if (colBtn) {
      editorState.brushColor = colBtn.dataset.feColor;
      renderEditor();
      return;
    }
    if (e.target.closest('[data-fe-undo-stroke]')) {
      editorState.strokes.pop();
      renderEditor();
      return;
    }
    if (e.target.closest('[data-fe-download]')) {
      const canvas = editorModalEl.querySelector('#fphotoCanvas');
      if (canvas) {
        drawEditorCanvas(canvas, { forExport: true });
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `hatsuboshi_${editorState.idolId || 'snap'}_day${editorState.day}.png`;
        a.click();
        drawEditorCanvas(canvas, { forExport: false });
      }
      return;
    }
    if (e.target.closest('[data-fe-publish]') && !editorState.publishing) {
      const canvas = editorModalEl.querySelector('#fphotoCanvas');
      if (!canvas) return;
      editorState.publishing = true;
      const photoDataUrl = exportCompressedPhoto(canvas);
      const frame = PHOTO_FRAMES.find((f) => f.id === editorState.frameId) || PHOTO_FRAMES[0];
      const flt = PHOTO_FILTERS.find((f) => f.id === editorState.filterId) || PHOTO_FILTERS[0];
      const stickerLayers = editorState.layers.filter((l) => l.kind === 'sticker');
      const textLayers = editorState.layers.filter((l) => l.kind === 'text');
      const meta = {
        idolId: editorState.idolId,
        idolName: editorState.idolName,
        locationLabel: editorState.locationLabel,
        timeLabel: editorState.timeLabel,
        day: editorState.day,
        costumeLabel: editorState.costumeLabel,
        poseLabel: editorState.poseLabel,
        faceLabel: editorState.faceLabel,
        lookLabel: editorState.lookLabel,
        effectLabel: editorState.effectLabel,
        shotLabel: editorState.shotLabel,
        frameLabel: frame.label,
        filterLabel: flt.label,
        stickerLabels: [...new Set(stickerLayers.map((s) => s.label))],
        doodleTexts: textLayers.map((t) => t.text),
        hasFreehandDoodle: editorState.strokes.length > 0,
        caption: editorState.caption.trim(),
      };
      renderEditor();
      try {
        const res = await onPublishPhoto?.({ photoDataUrl, meta, caption: meta.caption });
        if (editorState) {
          editorState.publishing = false;
          editorState.result = {
            photoDataUrl,
            reaction: res?.reaction || '拍得还不错嘛！',
            comments: Array.isArray(res?.comments) ? res.comments : [],
          };
          renderEditor();
        }
      } catch {
        if (editorState) {
          editorState.publishing = false;
          renderEditor();
        }
      }
    }
  });

  return { openStudio, closeStudio, isActive: () => Boolean(studioState || editorState) };
}
