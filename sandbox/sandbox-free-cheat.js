/**
 * 自由沙盒「状态修改器」（演示 / 调试工具）。
 * 入口在左下角菜单，方便录视频与测试时即时调整资源、时间、地点、偶像数值/关系、卡组与商城道具。
 */
import { SANDBOX_LOCATIONS } from './sandbox-world.js?v=20261213-debut-v2';
import { PHONE_SHOP_CATALOG } from './sandbox-shop-items.js?v=20261212-shop-items-v1';
import { SHOP_ITEMS } from './sandbox-shop-catalog.js?v=20261203-misuzu-v1';
import { TCG_CARDS, TCG_COMMANDERS } from './sandbox-tcg-shop.js?v=20261213-cardduel-v1';
import { freeBondRanks } from './sandbox-free-bond.js?v=20261210-free-bond-v1';
import {
  FREE_SANDBOX_CAST,
  MAX_COMPANIONS,
  autoFillTcgDeck,
  clampMinutes,
  parseClockText,
  scheduleIdolMeeting,
} from './sandbox-free-core.js?v=20261213-debut-v2';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function injectCheatStyles() {
  if (document.getElementById('freeCheatStyles')) return;
  const style = document.createElement('style');
  style.id = 'freeCheatStyles';
  style.textContent = `
    .fcheat-modal {
      position: fixed; inset: 0; z-index: 170; display: grid; place-items: center; padding: 14px;
      background: rgba(34, 26, 22, .56); backdrop-filter: blur(6px);
    }
    .fcheat-modal[hidden] { display: none; }
    .fcheat-dialog {
      width: min(860px, 100%); max-height: min(90vh, 820px); display: flex; flex-direction: column;
      border-radius: 20px; border: 2px solid #f0b468; overflow: hidden;
      background: linear-gradient(180deg, #fff 0%, #fffbf5 100%); color: #2b2420;
      box-shadow: 0 24px 60px rgba(30, 18, 10, .35);
    }
    .fcheat-head {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 12px 18px; color: #fff;
      background: linear-gradient(90deg, #f68a24, #ee4e7e);
    }
    .fcheat-head h2 { margin: 0; font-size: 16px; font-weight: 900; }
    .fcheat-head small { display: block; font-size: 11px; opacity: .88; font-weight: 600; }
    .fcheat-close {
      border: 1px solid rgba(255,255,255,.55); background: rgba(255,255,255,.18); color: #fff;
      border-radius: 999px; padding: 5px 14px; font-size: 12px; font-weight: 800; cursor: pointer;
    }
    .fcheat-close:hover { background: rgba(255,255,255,.32); }
    .fcheat-notice {
      padding: 7px 18px; background: #fff4e8; border-bottom: 1px solid #f0b468;
      color: #c8440a; font-size: 12px; font-weight: 800;
    }
    .fcheat-body {
      flex: 1; overflow-y: auto; padding: 14px 18px 18px; display: grid; gap: 14px;
    }
    .fcheat-sec {
      padding: 12px 14px; border-radius: 14px; background: #fff;
      border: 1px solid rgba(240, 180, 104, .55); display: grid; gap: 10px;
    }
    .fcheat-sec h3 {
      margin: 0; font-size: 13px; font-weight: 900; color: #c8440a;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    .fcheat-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 10px;
    }
    .fcheat-field { display: grid; gap: 4px; font-size: 12px; }
    .fcheat-field label { font-weight: 800; color: #5c4e44; }
    .fcheat-field input, .fcheat-field select {
      width: 100%; box-sizing: border-box; padding: 6px 9px; border-radius: 9px;
      border: 1px solid #e2d3c3; background: #fffdf9; color: #2b2420; font: inherit; font-weight: 700;
    }
    .fcheat-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .fcheat-btn {
      border: 1px solid #f0b468; background: #fff8ef; color: #c8440a;
      border-radius: 999px; padding: 5px 11px; font: inherit; font-size: 11.5px; font-weight: 800; cursor: pointer;
    }
    .fcheat-btn:hover { background: #ffe8d1; }
    .fcheat-btn.is-primary {
      border: 0; background: linear-gradient(90deg, #f68a24, #f37f1c); color: #fff;
      padding: 6px 14px;
    }
    .fcheat-btn.is-accent {
      border: 0; background: linear-gradient(90deg, #f68a24, #ee4e7e); color: #fff;
      padding: 6px 14px;
    }
    .fcheat-idols { display: flex; flex-wrap: wrap; gap: 5px; }
    .fcheat-idol-pill {
      border: 1px solid #e5d8c8; background: #fff; color: #4a3e36;
      border-radius: 999px; padding: 4px 10px; font: inherit; font-size: 12px; font-weight: 800; cursor: pointer;
    }
    .fcheat-idol-pill.is-active { background: #f37f1c; border-color: #f37f1c; color: #fff; }
    .fcheat-checks { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12.5px; font-weight: 800; }
    .fcheat-checks label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
  `;
  document.head.append(style);
}

function minutesToHHMM(minutes) {
  const m = clampMinutes(minutes);
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function createStateModifierModal({
  modalEl,
  getState,
  getPresentIdolIds,
  onApplyState,
  onTeleport,
} = {}) {
  injectCheatStyles();
  let selectedIdolId = 'fktn';
  let notice = '';

  function open() {
    if (!modalEl) return;
    const state = getState?.();
    if (!state) return;
    const present = getPresentIdolIds?.() || [];
    if (present.length && state.roster?.[present[0]]) {
      selectedIdolId = present[0];
    } else if (!state.roster?.[selectedIdolId]) {
      selectedIdolId = FREE_SANDBOX_CAST[0].id;
    }
    notice = '';
    modalEl.hidden = false;
    render();
  }

  function close() {
    if (!modalEl) return;
    modalEl.hidden = true;
  }

  function commit(nextState, msg, { teleportLocationId = '', refreshStage = false } = {}) {
    onApplyState?.(nextState, { refreshStage });
    if (teleportLocationId) {
      onTeleport?.(teleportLocationId);
    }
    notice = msg || '已更新状态。';
    render();
  }

  function render() {
    if (!modalEl || modalEl.hidden) return;
    const state = getState?.();
    if (!state) return;
    const entry = state.roster?.[selectedIdolId] || {};
    const stats = entry.stats || { Vo: 0, Da: 0, Vi: 0 };

    const locOptions = SANDBOX_LOCATIONS.map((loc) => (
      `<option value="${esc(loc.id)}"${loc.id === state.currentLocationId ? ' selected' : ''}>${esc(loc.label)} (${esc(loc.id)})</option>`
    )).join('');

    const idolPills = FREE_SANDBOX_CAST.map((c) => {
      const e = state.roster?.[c.id];
      const mark = e?.cohabiting ? '🏠' : (e?.isLover ? '♥' : (e?.isProduced ? '★' : ''));
      return `<button type="button" class="fcheat-idol-pill${c.id === selectedIdolId ? ' is-active' : ''}" data-fc-idol="${c.id}">${esc(c.short)}${mark}</button>`;
    }).join('');

    modalEl.innerHTML = `<div class="fcheat-dialog">
      <header class="fcheat-head">
        <div>
          <h2>🎛️ 状态修改器（演示 / 调试）</h2>
          <small>所有改动立即写入当前存档并刷新画面，方便录屏演示与功能测试</small>
        </div>
        <button type="button" class="fcheat-close" data-fc-close>关闭</button>
      </header>
      ${notice ? `<div class="fcheat-notice">✓ ${esc(notice)}</div>` : ''}
      <div class="fcheat-body">
        <section class="fcheat-sec">
          <h3><span>全局资源 · 时间 · 地点</span></h3>
          <div class="fcheat-grid">
            <div class="fcheat-field">
              <label>初星币</label>
              <input id="fcCoins" type="number" min="0" max="9999999" value="${Math.round(Number(state.coins) || 0)}">
            </div>
            <div class="fcheat-field">
              <label>体力（上限 ${state.maxEnergy || 100}）</label>
              <input id="fcEnergy" type="number" min="0" max="${state.maxEnergy || 100}" value="${Math.round(Number(state.energy) || 0)}">
            </div>
            <div class="fcheat-field">
              <label>天数</label>
              <input id="fcDay" type="number" min="1" max="999" value="${Math.max(1, Number(state.day) || 1)}">
            </div>
            <div class="fcheat-field">
              <label>时间（HH:MM）</label>
              <input id="fcClock" type="text" value="${minutesToHHMM(state.clockMinutes)}" placeholder="09:00">
            </div>
            <div class="fcheat-field">
              <label>天气</label>
              <select id="fcWeather">
                <option value="sunny"${state.weather?.id === 'sunny' ? ' selected' : ''}>晴朗</option>
                <option value="cloudy"${state.weather?.id === 'cloudy' ? ' selected' : ''}>多云</option>
                <option value="rainy"${state.weather?.id === 'rainy' ? ' selected' : ''}>小雨</option>
              </select>
            </div>
            <div class="fcheat-field">
              <label>当前位置（支持瞬移）</label>
              <select id="fcLocation">${locOptions}</select>
            </div>
          </div>
          <div class="fcheat-row">
            <button type="button" class="fcheat-btn is-primary" data-fc-save-global>应用全局设置</button>
            <button type="button" class="fcheat-btn" data-fc-add-coins="1000">+1,000 币</button>
            <button type="button" class="fcheat-btn" data-fc-add-coins="10000">+10,000 币</button>
            <button type="button" class="fcheat-btn" data-fc-full-energy>体力回满</button>
          </div>
        </section>

        <section class="fcheat-sec">
          <h3><span>偶像数值与关系（${esc(entry.name || selectedIdolId)}）</span></h3>
          <div class="fcheat-idols">${idolPills}</div>
          <div class="fcheat-checks">
            <label><input id="fcMet" type="checkbox"${entry.met ? ' checked' : ''}> 已认识</label>
            <label><input id="fcProduced" type="checkbox"${entry.isProduced ? ' checked' : ''}> 正式担当</label>
            <label><input id="fcLover" type="checkbox"${entry.isLover ? ' checked' : ''}> 恋人</label>
            <label><input id="fcCohabiting" type="checkbox"${entry.cohabiting ? ' checked' : ''}> 同居</label>
          </div>
          <div class="fcheat-grid">
            <div class="fcheat-field">
              <label>好感度（0~100）</label>
              <input id="fcAffection" type="number" min="0" max="100" value="${Math.round(Number(entry.affection) || 0)}">
            </div>
            <div class="fcheat-field">
              <label>担当羁绊（0~100）</label>
              <input id="fcBond" type="number" min="0" max="100" value="${Math.round(Number(entry.bond) || 0)}">
            </div>
            <div class="fcheat-field">
              <label>Vo（声乐）</label>
              <input id="fcVo" type="number" min="0" max="2000" value="${Math.round(Number(stats.Vo) || 0)}">
            </div>
            <div class="fcheat-field">
              <label>Da（舞蹈）</label>
              <input id="fcDa" type="number" min="0" max="2000" value="${Math.round(Number(stats.Da) || 0)}">
            </div>
            <div class="fcheat-field">
              <label>Vi（表现力）</label>
              <input id="fcVi" type="number" min="0" max="2000" value="${Math.round(Number(stats.Vi) || 0)}">
            </div>
          </div>
          <div class="fcheat-row">
            <button type="button" class="fcheat-btn is-primary" data-fc-save-idol>保存 ${esc(entry.short || '')} 数值</button>
            <button type="button" class="fcheat-btn" data-fc-summon>📍 召唤到当前场景</button>
            <button type="button" class="fcheat-btn" data-fc-companion>🤝 设为同行</button>
            <button type="button" class="fcheat-btn" data-fc-preset-debut>⚡ 一键主打歌练满（可申请公演）</button>
            <button type="button" class="fcheat-btn is-accent" data-fc-preset-live-now>🎤 一键直达初 Live 登台</button>
            <button type="button" class="fcheat-btn" data-fc-preset-lover>💘 一键恋人同居</button>
          </div>
        </section>

        <section class="fcheat-sec">
          <h3><span>一键演示礼包（牌店 · 商城 · 换装）</span></h3>
          <div class="fcheat-row">
            <button type="button" class="fcheat-btn is-accent" data-fc-unlock-tcg>🃏 全卡牌 ×2 + 自动组满三套 30 张卡组</button>
            <button type="button" class="fcheat-btn" data-fc-unlock-shop>🎁 商城全礼物/体力药 +3 & 全秘籍/香水解锁</button>
            <button type="button" class="fcheat-btn" data-fc-unlock-outfits>👗 解锁全部服装</button>
            <button type="button" class="fcheat-btn" data-fc-meet-all>🌟 全校 13 位偶像已认识 + 好感 60</button>
          </div>
        </section>
      </div>
    </div>`;
  }

  modalEl?.addEventListener('click', (event) => {
    if (event.target === modalEl || event.target.closest('[data-fc-close]')) {
      close();
      return;
    }
    const state = getState?.();
    if (!state) return;

    const idolBtn = event.target.closest('[data-fc-idol]');
    if (idolBtn) {
      selectedIdolId = idolBtn.dataset.fcIdol || 'fktn';
      notice = '';
      render();
      return;
    }

    if (event.target.closest('[data-fc-save-global]')) {
      const coins = Math.max(0, Math.round(Number(modalEl.querySelector('#fcCoins')?.value) || 0));
      const maxE = Number(state.maxEnergy) || 100;
      const energy = Math.max(0, Math.min(maxE, Math.round(Number(modalEl.querySelector('#fcEnergy')?.value) || 0)));
      const day = Math.max(1, Math.round(Number(modalEl.querySelector('#fcDay')?.value) || 1));
      const parsedClock = parseClockText(modalEl.querySelector('#fcClock')?.value);
      const clockMinutes = parsedClock !== null ? parsedClock : clampMinutes(state.clockMinutes);
      const wId = modalEl.querySelector('#fcWeather')?.value || 'sunny';
      const wLabels = { sunny: '晴朗', cloudy: '多云', rainy: '小雨' };
      const locId = modalEl.querySelector('#fcLocation')?.value || state.currentLocationId;
      const moved = locId !== state.currentLocationId;
      const next = {
        ...state,
        coins,
        energy,
        day,
        clockMinutes,
        weather: { id: wId, label: wLabels[wId] || '晴朗' },
      };
      commit(next, `已更新全局状态（${coins} 币 · 体力 ${energy} · 第 ${day} 日 ${minutesToHHMM(clockMinutes)}）。`, {
        teleportLocationId: moved ? locId : '',
        refreshStage: !moved,
      });
      return;
    }

    const addCoinsBtn = event.target.closest('[data-fc-add-coins]');
    if (addCoinsBtn) {
      const delta = Number(addCoinsBtn.dataset.fcAddCoins) || 0;
      const next = { ...state, coins: Math.max(0, (Number(state.coins) || 0) + delta) };
      commit(next, `初星币 +${delta}（当前 ${next.coins}）。`);
      return;
    }

    if (event.target.closest('[data-fc-full-energy]')) {
      const maxE = Number(state.maxEnergy) || 100;
      commit({ ...state, energy: maxE }, `体力已回满至 ${maxE}/${maxE}。`);
      return;
    }

    if (event.target.closest('[data-fc-save-idol]')) {
      const entry = state.roster?.[selectedIdolId];
      if (!entry) return;
      const met = Boolean(modalEl.querySelector('#fcMet')?.checked);
      const isProduced = Boolean(modalEl.querySelector('#fcProduced')?.checked);
      const isLover = Boolean(modalEl.querySelector('#fcLover')?.checked);
      const cohabiting = Boolean(modalEl.querySelector('#fcCohabiting')?.checked);
      const affection = Math.max(0, Math.min(100, Math.round(Number(modalEl.querySelector('#fcAffection')?.value) || 0)));
      const bond = Math.max(0, Math.min(100, Math.round(Number(modalEl.querySelector('#fcBond')?.value) || 0)));
      const Vo = Math.max(0, Math.min(2000, Math.round(Number(modalEl.querySelector('#fcVo')?.value) || 0)));
      const Da = Math.max(0, Math.min(2000, Math.round(Number(modalEl.querySelector('#fcDa')?.value) || 0)));
      const Vi = Math.max(0, Math.min(2000, Math.round(Number(modalEl.querySelector('#fcVi')?.value) || 0)));
      const unlockedCap = Math.max(Number(entry.unlockedCap) || 20, affection, isLover || cohabiting ? 100 : 20);
      const bondCap = Math.max(Number(entry.bondCap) || 20, bond);
      const next = {
        ...state,
        roster: {
          ...state.roster,
          [selectedIdolId]: {
            ...entry,
            met: met || isProduced || isLover || cohabiting || affection > 0,
            isProduced,
            isLover: isLover || cohabiting,
            cohabiting,
            affection,
            unlockedCap,
            bond,
            bondCap,
            stats: { Vo, Da, Vi },
          },
        },
      };
      commit(next, `已更新 ${entry.name} 的数值与关系（好感 ${affection} · 羁绊 ${bond} · Vo ${Vo}/Da ${Da}/Vi ${Vi}）。`, { refreshStage: true });
      return;
    }

    if (event.target.closest('[data-fc-summon]')) {
      const entry = state.roster?.[selectedIdolId];
      if (!entry) return;
      const withMet = {
        ...state,
        roster: {
          ...state.roster,
          [selectedIdolId]: { ...entry, met: true },
        },
      };
      const sched = scheduleIdolMeeting(withMet, selectedIdolId, state.currentLocationId, {
        activity: '刚巧来到这里',
      });
      const next = sched.ok ? sched.state : withMet;
      commit(next, `已将 ${entry.name} 召唤到当前场景！`, { refreshStage: true });
      return;
    }

    if (event.target.closest('[data-fc-companion]')) {
      const entry = state.roster?.[selectedIdolId];
      if (!entry) return;
      const prev = (state.companions || []).filter((c) => c.idolId !== selectedIdolId);
      const nextCompanions = [{ idolId: selectedIdolId, sinceMinutes: clampMinutes(state.clockMinutes) }, ...prev].slice(0, MAX_COMPANIONS);
      const next = {
        ...state,
        companions: nextCompanions,
        roster: {
          ...state.roster,
          [selectedIdolId]: { ...entry, met: true },
        },
      };
      commit(next, `已将 ${entry.name} 设为当前同行伙伴！`, { refreshStage: true });
      return;
    }

    if (event.target.closest('[data-fc-preset-debut]')) {
      const entry = state.roster?.[selectedIdolId];
      if (!entry) return;
      const firstRankId = freeBondRanks(entry.name)[0]?.id;
      const seen = Array.isArray(entry.bondSeen) ? [...entry.bondSeen] : [];
      if (firstRankId && !seen.includes(firstRankId)) seen.push(firstRankId);
      const next = {
        ...state,
        roster: {
          ...state.roster,
          [selectedIdolId]: {
            ...entry,
            met: true,
            isProduced: true,
            affection: Math.max(Number(entry.affection) || 0, 55),
            unlockedCap: Math.max(Number(entry.unlockedCap) || 20, 70),
            bond: Math.max(Number(entry.bond) || 0, 45),
            bondCap: Math.max(Number(entry.bondCap) || 20, 70),
            bondSeen: seen,
            stats: {
              Vo: Math.max(Number(entry.stats?.Vo) || 0, 300),
              Da: Math.max(Number(entry.stats?.Da) || 0, 300),
              Vi: Math.max(Number(entry.stats?.Vi) || 0, 300),
            },
            song: {
              stage: 'practice',
              demo: entry.song?.demo || { arrangement: 'band', tempo: 'mid', mood: 'resolve', day: state.day || 1 },
              mastery: 100,
              milestonesSeen: [34, 67, 100],
              notes: Array.isArray(entry.song?.notes) ? entry.song.notes : [],
            },
          },
        },
      };
      commit(next, `${entry.name} 主打歌已练至 100% 完美（正式担当 · 三维 300 · 羁绊第一话已看），现在可去制作人科教室向亚纱里老师递交初 Live 申请！`, { refreshStage: true });
      return;
    }

    if (event.target.closest('[data-fc-preset-live-now]')) {
      const entry = state.roster?.[selectedIdolId];
      if (!entry) return;
      const firstRankId = freeBondRanks(entry.name)[0]?.id;
      const seen = Array.isArray(entry.bondSeen) ? [...entry.bondSeen] : [];
      if (firstRankId && !seen.includes(firstRankId)) seen.push(firstRankId);
      const today = Math.max(1, Number(state.day) || 1);
      const stageOutfit = SHOP_ITEMS.find((item) => item.category === 'outfit' && item.group === 'cstm' && item.idols?.includes(entry.name)) || null;
      const ownedWardrobe = { ...(state.wardrobe?.owned || {}) };
      const wearingWardrobe = { ...(state.wardrobe?.wearing || {}) };
      if (stageOutfit) {
        ownedWardrobe[stageOutfit.id] = true;
        wearingWardrobe[entry.name] = stageOutfit.id;
      }
      const next = {
        ...state,
        clockMinutes: 13 * 60, // 午场 14:00 的候场集合窗口
        wardrobe: {
          ...(state.wardrobe || { owned: {}, wearing: {}, worn: [] }),
          owned: ownedWardrobe,
          wearing: wearingWardrobe,
        },
        roster: {
          ...state.roster,
          [selectedIdolId]: {
            ...entry,
            met: true,
            isProduced: true,
            firstLiveCleared: false,
            affection: Math.max(Number(entry.affection) || 0, 65),
            unlockedCap: Math.max(Number(entry.unlockedCap) || 20, 70),
            bond: Math.max(Number(entry.bond) || 0, 50),
            bondCap: Math.max(Number(entry.bondCap) || 20, 70),
            bondSeen: seen,
            stats: {
              Vo: Math.max(Number(entry.stats?.Vo) || 0, 350),
              Da: Math.max(Number(entry.stats?.Da) || 0, 350),
              Vi: Math.max(Number(entry.stats?.Vi) || 0, 350),
            },
            song: {
              stage: 'practice',
              demo: entry.song?.demo || { arrangement: 'band', tempo: 'mid', mood: 'resolve', day: today },
              mastery: 100,
              milestonesSeen: [34, 67, 100],
              notes: Array.isArray(entry.song?.notes) ? entry.song.notes : [],
            },
            debutPlan: {
              stage: 'booked',
              theme: 'hello',
              day: today,
              slot: 'noon',
              costumeId: stageOutfit?.id || '',
              costumeName: stageOutfit?.name || '',
              rehearsed: true,
            },
          },
        },
      };
      commit(next, `已将 ${entry.name} 设为「今日 14:00 初 Live 就绪」${stageOutfit ? `（已配专属演出服「${stageOutfit.name}」）` : ''}并瞬移至候场室（13:00），关闭弹窗后可在后台换演出服并直接点「送她登台」！`, {
        teleportLocationId: 'hall_waiting',
      });
      return;
    }

    if (event.target.closest('[data-fc-preset-lover]')) {
      const entry = state.roster?.[selectedIdolId];
      if (!entry) return;
      const next = {
        ...state,
        roster: {
          ...state.roster,
          [selectedIdolId]: {
            ...entry,
            met: true,
            isProduced: true,
            isLover: true,
            cohabiting: true,
            affection: 100,
            unlockedCap: 100,
            bond: Math.max(Number(entry.bond) || 0, 80),
            bondCap: 100,
          },
        },
      };
      commit(next, `${entry.name} 已设为「恋人 + 同居 + 好感 100」。`, { refreshStage: true });
      return;
    }

    if (event.target.closest('[data-fc-unlock-tcg]')) {
      const collection = { ...(state.tcg?.collection || {}) };
      for (const card of TCG_CARDS) {
        collection[card.id] = Math.max(Number(collection[card.id]) || 0, 2);
      }
      let next = {
        ...state,
        tcg: { ...(state.tcg || {}), collection },
      };
      for (const cid of Object.keys(TCG_COMMANDERS)) {
        const res = autoFillTcgDeck(next, cid);
        if (res.ok) next = res.state;
      }
      commit(next, '已解锁全 38 张卡牌 ×2，并为琴音 / 咲季 / 广自动组满 30 张卡组！现在随时可向在场偶像发起「打牌」。', { refreshStage: true });
      return;
    }

    if (event.target.closest('[data-fc-unlock-shop]')) {
      const prevShop = state.shop || { inventory: {}, unlockedManuals: [], giftHistory: {}, dailyGiftCount: {}, perfumeBuff: null };
      const inventory = { ...(prevShop.inventory || {}) };
      const manuals = new Set(prevShop.unlockedManuals || []);
      for (const item of PHONE_SHOP_CATALOG) {
        if (item.category === 'manual') manuals.add(item.id);
        else inventory[item.id] = (Number(inventory[item.id]) || 0) + 3;
      }
      const next = {
        ...state,
        shop: { ...prevShop, inventory, unlockedManuals: [...manuals] },
      };
      commit(next, '已发放商城全礼物/体力药/香水各 +3，并永久解锁全部训练秘籍！');
      return;
    }

    if (event.target.closest('[data-fc-unlock-outfits]')) {
      const owned = new Set(state.wardrobe?.owned || []);
      for (const item of SHOP_ITEMS) owned.add(item.id);
      const next = {
        ...state,
        wardrobe: { ...(state.wardrobe || {}), owned: [...owned] },
      };
      commit(next, `已解锁全部 ${owned.size} 套服装！`);
      return;
    }

    if (event.target.closest('[data-fc-meet-all]')) {
      const nextRoster = { ...state.roster };
      for (const c of FREE_SANDBOX_CAST) {
        const e = nextRoster[c.id];
        if (!e) continue;
        nextRoster[c.id] = {
          ...e,
          met: true,
          affection: Math.max(Number(e.affection) || 0, 60),
          unlockedCap: Math.max(Number(e.unlockedCap) || 20, 70),
        };
      }
      commit({ ...state, roster: nextRoster }, '全校 13 位偶像已设为「已认识 + 好感 60」。', { refreshStage: true });
    }
  });

  return { open, close, render };
}
