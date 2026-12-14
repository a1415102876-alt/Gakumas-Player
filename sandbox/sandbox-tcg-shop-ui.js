/**
 * 自由沙盒「初星牌店」界面控制器：抽卡包（100币/10张/1% SSR）、组卡（30张）、图鉴收藏。
 */
import {
  TCG_CARDS,
  TCG_CARD_ART,
  TCG_COMMANDERS,
  TCG_DECK_SIZE,
  TCG_PACK_PRICE,
  TCG_PACK_SIZE,
  TCG_SSR_RATE,
  tcgCardById,
  tcgCardsForCommander,
  tcgCopyLimit,
} from './sandbox-tcg-shop.js?v=20261213-cardduel-v1';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function cardArtHtml(card) {
  const src = TCG_CARD_ART[card.id] || '';
  if (src) {
    if (/\.(mp4|webm)(\?.*)?$/i.test(src)) {
      return `<video src="${src}" autoplay loop muted playsinline class="tcgs-art-media"></video>`;
    }
    return `<img src="${src}" alt="${esc(card.name)}" class="tcgs-art-media" loading="lazy">`;
  }
  const cls = card.ssr ? 'is-ssr' : `is-${card.faction || 'neutral'}`;
  return `<div class="tcgs-art-ph ${cls}"><span>${esc(card.tag || '')}</span><b>${esc(card.name.slice(0, 2))}</b></div>`;
}

function cardHtml(card, {
  owned = 0,
  used = 0,
  limit = 0,
  isNew = false,
  dimmed = false,
  actionAttr = '',
  footerHtml = '',
} = {}) {
  const frameCls = card.ssr ? 'is-ssr' : (card.type === 'prop' ? 'is-prop' : `is-${card.faction}`);
  return `<div class="tcgs-card ${frameCls}${dimmed ? ' is-dim' : ''}" ${actionAttr}>
    <div class="tcgs-art">${cardArtHtml(card)}</div>
    <div class="tcgs-card-top">
      <span class="tcgs-cost"><i>${card.cost}</i></span>
      <span class="tcgs-tag${card.ssr ? ' is-ssr' : ''}">${card.ssr ? 'SSR·' : ''}${card.type === 'prop' ? '道具' : '技能'}</span>
    </div>
    ${isNew ? '<span class="tcgs-new">NEW!</span>' : ''}
    ${owned > 0 && !isNew ? `<span class="tcgs-own">×${owned}</span>` : ''}
    <div class="tcgs-card-info">
      <strong>${esc(card.name)}</strong>
      <p>${esc(card.desc)}</p>
      ${footerHtml || (limit ? `<div class="tcgs-card-foot"><span>编入 ${used}/${limit}</span></div>` : '')}
    </div>
  </div>`;
}

export function createCardShopModal({
  modalEl,
  getState,
  onBuyPacks,
  onSetDeckCard,
  onAutoFill,
  onClearDeck,
  onSelectCommander,
} = {}) {
  let tab = 'packs';        // packs | deck | collection
  let filter = 'all';       // all | kotone | saki | hiro | neutral | ssr
  let lastPull = null;      // { cards, ssrCount, packCount, totalCost }
  let openAnim = null;      // { packs, packIdx, phase: 'rip' | 'reveal', revealed: Set<string>, ssrTotal }
  let ripTimers = [];
  let notice = '';

  function clearRipTimers() {
    while (ripTimers.length) clearTimeout(ripTimers.pop());
  }

  function open(initialTab = 'packs') {
    if (!modalEl) return;
    clearRipTimers();
    openAnim = null;
    tab = initialTab;
    notice = '';
    modalEl.hidden = false;
    render();
  }

  function close() {
    if (!modalEl) return;
    clearRipTimers();
    openAnim = null;
    modalEl.hidden = true;
  }

  function startPackOpening(res) {
    clearRipTimers();
    const packs = [];
    for (let i = 0; i < res.cards.length; i += TCG_PACK_SIZE) {
      packs.push(res.cards.slice(i, i + TCG_PACK_SIZE));
    }
    openAnim = {
      packs,
      packIdx: 0,
      phase: 'rip',
      revealed: new Set(),
      ssrTotal: res.ssrCount,
    };
    render();
    // 自动在 280ms 后撕开卡包，1020ms 后展开 10 张卡排开
    ripTimers.push(setTimeout(() => {
      const packEl = modalEl?.querySelector('.tcgs-booster');
      if (packEl) packEl.classList.add('is-ripping');
    }, 260));
    ripTimers.push(setTimeout(() => {
      if (!openAnim || openAnim.phase !== 'rip') return;
      openAnim.phase = 'reveal';
      render();
    }, 980));
  }

  function flipKey(packIdx, cardIdx) {
    return `${packIdx}:${cardIdx}`;
  }

  function triggerSsrBurst(slotEl) {
    if (!slotEl) return;
    slotEl.classList.add('is-ssr-burst');
    const stage = modalEl?.querySelector('.tcgs-open-overlay');
    if (stage) {
      stage.classList.remove('is-ssr-flash');
      void stage.offsetWidth;
      stage.classList.add('is-ssr-flash');
    }
  }

  function flipOneSlot(cardIdx) {
    if (!openAnim || openAnim.phase !== 'reveal') return;
    const key = flipKey(openAnim.packIdx, cardIdx);
    if (openAnim.revealed.has(key)) return;
    openAnim.revealed.add(key);
    const slot = modalEl?.querySelector(`.tcgs-flip-slot[data-tcgs-flip="${cardIdx}"]`);
    if (slot) {
      slot.classList.add('is-flipped');
      const card = openAnim.packs[openAnim.packIdx]?.[cardIdx];
      if (card?.ssr) triggerSsrBurst(slot);
    }
    updateRevealCounter();
  }

  function revealAllInCurrentPack() {
    if (!openAnim || openAnim.phase !== 'reveal') return;
    clearRipTimers();
    const pack = openAnim.packs[openAnim.packIdx] || [];
    let delay = 0;
    pack.forEach((card, idx) => {
      const key = flipKey(openAnim.packIdx, idx);
      if (openAnim.revealed.has(key)) return;
      const stepDelay = delay;
      delay += card.ssr ? 150 : 65;
      ripTimers.push(setTimeout(() => {
        flipOneSlot(idx);
      }, stepDelay));
    });
  }

  function updateRevealCounter() {
    if (!openAnim) return;
    const pack = openAnim.packs[openAnim.packIdx] || [];
    const flipped = pack.filter((_, idx) => openAnim.revealed.has(flipKey(openAnim.packIdx, idx))).length;
    const label = modalEl?.querySelector('[data-tcgs-reveal-count]');
    if (label) label.textContent = `已翻开 ${flipped} / ${pack.length}`;
    const btn = modalEl?.querySelector('[data-tcgs-reveal-all]');
    if (btn) btn.disabled = flipped >= pack.length;
  }

  function renderOpenOverlay() {
    if (!openAnim) return '';
    const pack = openAnim.packs[openAnim.packIdx] || [];
    const packHasSsr = pack.some((c) => c.ssr);
    const packCount = openAnim.packs.length;

    if (openAnim.phase === 'rip') {
      return `<div class="tcgs-open-overlay is-rip-phase${packHasSsr ? ' has-ssr' : ''}">
        <div class="tcgs-rip-glow"></div>
        <div class="tcgs-booster${packHasSsr ? ' is-ssr-glow' : ''}" data-tcgs-skip-rip title="点击立即展开">
          <div class="tcgs-booster-top">
            <span>TEAR HERE · ✂</span>
          </div>
          <div class="tcgs-booster-body">
            <div class="tcgs-booster-emblem">✦</div>
            <small>HATSUBOSHI IDOL DUEL</small>
            <strong>初星标准补充包</strong>
            <em>10 CARDS INSIDE</em>
          </div>
        </div>
        <p class="tcgs-rip-hint">${packHasSsr ? '✨ 卡包边缘透出耀眼的金色光芒……' : '正在撕开初星卡包……'}</p>
      </div>`;
    }

    const packTabs = packCount > 1
      ? `<div class="tcgs-pack-switcher">${openAnim.packs.map((pk, idx) => {
          const hasSsr = pk.some((c) => c.ssr);
          return `<button type="button" class="tcgs-pack-pill${idx === openAnim.packIdx ? ' is-active' : ''}${hasSsr ? ' has-ssr' : ''}" data-tcgs-pack-idx="${idx}">第 ${idx + 1} 包${hasSsr ? ' ★SSR' : ''}</button>`;
        }).join('')}</div>`
      : '';

    const flippedCount = pack.filter((_, idx) => openAnim.revealed.has(flipKey(openAnim.packIdx, idx))).length;
    const slotsHtml = pack.map((card, idx) => {
      const isFlipped = openAnim.revealed.has(flipKey(openAnim.packIdx, idx));
      return `<div class="tcgs-flip-slot${card.ssr ? ' is-ssr-slot' : ''}${isFlipped ? ' is-flipped' : ''}" style="--i:${idx}" data-tcgs-flip="${idx}">
        <div class="tcgs-flip-inner">
          <div class="tcgs-card-back${card.ssr ? ' is-ssr-back' : ''}">
            <div class="tcgs-back-ring"><span>✦</span></div>
            <small>HATSUBOSHI</small>
            <b>${card.ssr ? '★ SSR 预兆 ★' : '点击翻开'}</b>
          </div>
          <div class="tcgs-card-front">
            ${cardHtml(card, { isNew: card.isNew })}
          </div>
        </div>
      </div>`;
    }).join('');

    const hasNextPack = openAnim.packIdx < packCount - 1;
    return `<div class="tcgs-open-overlay is-reveal-phase">
      <div class="tcgs-open-head">
        <div>
          <span class="tcgs-eyebrow">PACK OPENING // ${packCount > 1 ? `第 ${openAnim.packIdx + 1} / ${packCount} 包` : '10 连开包'}</span>
          <h3>${packHasSsr ? '✨ 金光闪耀！本包出现 SSR 王牌卡！' : '点击卡牌逐张翻开，或一键全部翻开'}</h3>
        </div>
        <span class="tcgs-reveal-count" data-tcgs-reveal-count>已翻开 ${flippedCount} / ${pack.length}</span>
      </div>
      ${packTabs}
      <div class="tcgs-reveal-grid">${slotsHtml}</div>
      <div class="tcgs-open-actions">
        <button type="button" class="tcgs-btn-primary" data-tcgs-reveal-all${flippedCount >= pack.length ? ' disabled' : ''}>✨ 全部翻开</button>
        ${hasNextPack ? `<button type="button" class="tcgs-btn-accent" data-tcgs-pack-idx="${openAnim.packIdx + 1}">下一包（第 ${openAnim.packIdx + 2} 包）→</button>` : ''}
        <button type="button" class="tcgs-btn-ghost" data-tcgs-finish-open>收进卡册</button>
      </div>
    </div>`;
  }

  function renderPacksTab(state) {
    const tcg = state.tcg || { collection: {}, packsOpened: 0 };
    const coins = Number(state.coins) || 0;
    const ownedKinds = Object.keys(tcg.collection || {}).length;

    const pullHtml = lastPull
      ? `<section class="tcgs-pull-box">
          <div class="tcgs-pull-head">
            <strong>开包结果（${lastPull.packCount} 包 · ${lastPull.cards.length} 张）</strong>
            <span>${lastPull.ssrCount > 0 ? `✨ 爆出 ${lastPull.ssrCount} 张 SSR！！` : '继续抽包集齐卡组吧'}</span>
          </div>
          <div class="tcgs-grid is-pull">
            ${lastPull.cards.map((c) => cardHtml(c, { isNew: c.isNew })).join('')}
          </div>
        </section>`
      : `<div class="tcgs-empty-hint">
          <strong>欢迎光临初星牌店！</strong>
          <p>每包 ${TCG_PACK_PRICE} 初星币，内含 ${TCG_PACK_SIZE} 张卡牌，单张出 SSR 王牌卡概率为 ${Math.round(TCG_SSR_RATE * 100)}%。抽到的卡牌会自动存入收藏，可在「组卡」页编入 30 张卡组。</p>
        </div>`;

    return `
      <section class="tcgs-pack-hero">
        <div class="tcgs-pack-visual">
          <span>HATSUBOSHI TCG</span>
          <strong>初星偶像对决<br>补充包</strong>
          <em>10 CARDS · SSR 1%</em>
        </div>
        <div class="tcgs-pack-meta">
          <h3>初星偶像对决 · 标准补充包</h3>
          <p>收录藤田琴音、花海咲季、筱泽广及中立通用全套 ${TCG_CARDS.length} 种卡牌（含 5 张 SSR 王牌卡）。</p>
          <div class="tcgs-pack-stats">
            <span>累计开包 <b>${tcg.packsOpened || 0}</b></span>
            <span>图鉴进度 <b>${ownedKinds}/${TCG_CARDS.length}</b></span>
            <span>当前初星币 <b>${coins.toLocaleString('zh-CN')}</b></span>
          </div>
          <div class="tcgs-pack-actions">
            <button type="button" class="tcgs-btn-primary" data-tcgs-buy="1"${coins < TCG_PACK_PRICE ? ' disabled' : ''}>购买 1 包（${TCG_PACK_PRICE} 币 / 10 张）</button>
            <button type="button" class="tcgs-btn-accent" data-tcgs-buy="5"${coins < TCG_PACK_PRICE * 5 ? ' disabled' : ''}>连开 5 包（${TCG_PACK_PRICE * 5} 币 / 50 张）</button>
          </div>
        </div>
      </section>
      ${pullHtml}
    `;
  }

  function renderDeckTab(state) {
    const tcg = state.tcg || { collection: {}, decks: {}, activeCommander: 'kotone' };
    const cid = TCG_COMMANDERS[tcg.activeCommander] ? tcg.activeCommander : 'kotone';
    const deck = Array.isArray(tcg.decks?.[cid]) ? tcg.decks[cid] : [];
    const counts = {};
    for (const id of deck) counts[id] = (counts[id] || 0) + 1;

    const cmdButtons = Object.values(TCG_COMMANDERS).map((c) => `
      <button type="button" class="tcgs-cmd-btn${cid === c.id ? ' is-active' : ''}" style="--cmd:${c.accent}" data-tcgs-cmd="${c.id}">
        <b>${esc(c.name)}</b>
        <small>${esc(c.roleTag)} · ${(tcg.decks?.[c.id] || []).length}/${TCG_DECK_SIZE}</small>
      </button>
    `).join('');

    const deckChips = Object.entries(counts)
      .map(([id, n]) => ({ card: tcgCardById(id), n }))
      .filter((r) => r.card)
      .sort((a, b) => a.card.cost - b.card.cost || (b.card.ssr ? 1 : 0) - (a.card.ssr ? 1 : 0))
      .map(({ card, n }) => `
        <button type="button" class="tcgs-deck-chip${card.ssr ? ' is-ssr' : ''}" data-tcgs-deck-remove="${esc(card.id)}" title="点击移出 1 张">
          <span class="tcgs-chip-cost">${card.cost}</span>
          <span>${esc(card.name)}</span>
          <b>×${n}</b>
        </button>
      `).join('');

    const eligible = tcgCardsForCommander(cid);
    const cardsHtml = eligible.map((card) => {
      const owned = Number(tcg.collection?.[card.id]) || 0;
      const used = counts[card.id] || 0;
      const limit = tcgCopyLimit(card);
      const canAdd = owned > used && used < limit && deck.length < TCG_DECK_SIZE;
      const footer = `<div class="tcgs-card-foot">
        <span>编入 ${used}/${limit}</span>
        <span class="tcgs-foot-btns">
          ${used > 0 ? `<button type="button" data-tcgs-deck-remove="${esc(card.id)}">−</button>` : ''}
          ${canAdd ? `<button type="button" data-tcgs-deck-add="${esc(card.id)}">+</button>` : ''}
        </span>
      </div>`;
      return cardHtml(card, {
        owned,
        used,
        limit,
        dimmed: owned === 0,
        actionAttr: canAdd ? `data-tcgs-card-add="${esc(card.id)}"` : '',
        footerHtml: owned === 0 ? '<div class="tcgs-card-foot"><span>未拥有（抽卡包获取）</span></div>' : footer,
      });
    }).join('');

    return `
      <div class="tcgs-cmd-row">${cmdButtons}</div>
      <section class="tcgs-deck-bar">
        <div class="tcgs-deck-bar-head">
          <div>
            <strong>${esc(TCG_COMMANDERS[cid].name)} 卡组：<em>${deck.length} / ${TCG_DECK_SIZE}</em> 张</strong>
            <small>规则：普通卡最多 2 张，SSR 最多 1 张；点击下方已拥有卡牌可加入卡组</small>
          </div>
          <div class="tcgs-deck-tools">
            <button type="button" class="tcgs-btn-ghost" data-tcgs-autofill="${cid}">一键自动组卡</button>
            <button type="button" class="tcgs-btn-ghost" data-tcgs-clear="${cid}">清空</button>
          </div>
        </div>
        <div class="tcgs-deck-chips">${deckChips || '<span class="tcgs-muted">卡组还是空的，点击下方已拥有卡牌编入卡组，或点「一键自动组卡」。</span>'}</div>
      </section>
      <div class="tcgs-grid">${cardsHtml}</div>
    `;
  }

  function renderCollectionTab(state) {
    const tcg = state.tcg || { collection: {} };
    const filters = [
      ['all', '全部'],
      ['kotone', '藤田琴音'],
      ['saki', '花海咲季'],
      ['hiro', '筱泽广'],
      ['neutral', '中立'],
      ['ssr', 'SSR 王牌'],
    ];
    const list = TCG_CARDS.filter((c) => {
      if (filter === 'all') return true;
      if (filter === 'ssr') return c.ssr;
      return c.faction === filter;
    });
    return `
      <div class="tcgs-filter-row">
        ${filters.map(([id, label]) => `<button type="button" class="tcgs-filter-btn${filter === id ? ' is-active' : ''}" data-tcgs-filter="${id}">${label}</button>`).join('')}
      </div>
      <div class="tcgs-grid">
        ${list.map((card) => {
          const owned = Number(tcg.collection?.[card.id]) || 0;
          return cardHtml(card, {
            owned,
            dimmed: owned === 0,
            footerHtml: `<div class="tcgs-card-foot"><span>${owned > 0 ? `已持有 ${owned} 张` : '尚未获得'}</span></div>`,
          });
        }).join('')}
      </div>
    `;
  }

  function render() {
    if (!modalEl || modalEl.hidden) return;
    const state = getState?.();
    if (!state) return;
    const coins = Number(state.coins) || 0;
    const tcg = state.tcg || { collection: {}, packsOpened: 0 };
    const ownedKinds = Object.keys(tcg.collection || {}).length;

    let bodyHtml = '';
    if (tab === 'deck') bodyHtml = renderDeckTab(state);
    else if (tab === 'collection') bodyHtml = renderCollectionTab(state);
    else bodyHtml = renderPacksTab(state);

    modalEl.innerHTML = `<div class="tcgs-dialog" role="dialog" aria-modal="true" aria-label="初星牌店">
      <header class="tcgs-header">
        <div class="tcgs-brand">
          <span class="tcgs-badge">HATSUBOSHI CARD SHOP</span>
          <h2>初星牌店</h2>
          <small>100 币 / 10 张 · SSR 1% · 图鉴 ${ownedKinds}/${TCG_CARDS.length}</small>
        </div>
        <div class="tcgs-header-right">
          <span class="tcgs-coin-chip">🪙 <b>${coins.toLocaleString('zh-CN')}</b> 币</span>
          <button type="button" class="tcgs-close" data-tcgs-close>关闭</button>
        </div>
      </header>
      <nav class="tcgs-tabs" role="tablist">
        <button type="button" role="tab" class="${tab === 'packs' ? 'is-active' : ''}" data-tcgs-tab="packs">购买卡包</button>
        <button type="button" role="tab" class="${tab === 'deck' ? 'is-active' : ''}" data-tcgs-tab="deck">组卡（30张）</button>
        <button type="button" role="tab" class="${tab === 'collection' ? 'is-active' : ''}" data-tcgs-tab="collection">卡牌图鉴</button>
      </nav>
      ${notice ? `<div class="tcgs-notice">${esc(notice)}</div>` : ''}
      <div class="tcgs-body">${bodyHtml}</div>
      ${renderOpenOverlay()}
    </div>`;
  }

  modalEl?.addEventListener('click', (event) => {
    if (event.target === modalEl || event.target.closest('[data-tcgs-close]')) {
      close();
      return;
    }
    const tabBtn = event.target.closest('[data-tcgs-tab]');
    if (tabBtn) {
      tab = tabBtn.dataset.tcgsTab || 'packs';
      notice = '';
      render();
      return;
    }
    const buyBtn = event.target.closest('[data-tcgs-buy]');
    if (buyBtn) {
      const count = Number(buyBtn.dataset.tcgsBuy) || 1;
      const res = onBuyPacks?.(count);
      if (res?.ok) {
        lastPull = { cards: res.cards, ssrCount: res.ssrCount, packCount: res.packCount, totalCost: res.totalCost };
        notice = res.summary || '';
        startPackOpening(res);
      } else if (res?.reason) {
        notice = res.reason;
        render();
      }
      return;
    }
    if (event.target.closest('[data-tcgs-skip-rip]') && openAnim?.phase === 'rip') {
      clearRipTimers();
      openAnim.phase = 'reveal';
      render();
      return;
    }
    const flipSlot = event.target.closest('[data-tcgs-flip]');
    if (flipSlot) {
      flipOneSlot(Number(flipSlot.dataset.tcgsFlip));
      return;
    }
    if (event.target.closest('[data-tcgs-reveal-all]')) {
      revealAllInCurrentPack();
      return;
    }
    const packIdxBtn = event.target.closest('[data-tcgs-pack-idx]');
    if (packIdxBtn && openAnim) {
      clearRipTimers();
      openAnim.packIdx = Math.max(0, Math.min(openAnim.packs.length - 1, Number(packIdxBtn.dataset.tcgsPackIdx) || 0));
      openAnim.phase = 'reveal';
      render();
      return;
    }
    if (event.target.closest('[data-tcgs-finish-open]')) {
      clearRipTimers();
      openAnim = null;
      render();
      return;
    }
    const cmdBtn = event.target.closest('[data-tcgs-cmd]');
    if (cmdBtn) {
      onSelectCommander?.(cmdBtn.dataset.tcgsCmd);
      notice = '';
      render();
      return;
    }
    const rmBtn = event.target.closest('[data-tcgs-deck-remove]');
    if (rmBtn) {
      const state = getState?.();
      const cid = state?.tcg?.activeCommander || 'kotone';
      const res = onSetDeckCard?.(cid, rmBtn.dataset.tcgsDeckRemove, -1);
      if (res && !res.ok && res.reason) notice = res.reason;
      else notice = '';
      render();
      return;
    }
    const addBtn = event.target.closest('[data-tcgs-deck-add]') || event.target.closest('[data-tcgs-card-add]');
    if (addBtn) {
      const state = getState?.();
      const cid = state?.tcg?.activeCommander || 'kotone';
      const cardId = addBtn.dataset.tcgsDeckAdd || addBtn.dataset.tcgsCardAdd;
      const res = onSetDeckCard?.(cid, cardId, 1);
      if (res && !res.ok && res.reason) notice = res.reason;
      else notice = '';
      render();
      return;
    }
    const autoBtn = event.target.closest('[data-tcgs-autofill]');
    if (autoBtn) {
      const res = onAutoFill?.(autoBtn.dataset.tcgsAutofill);
      if (res?.summary) notice = res.summary;
      render();
      return;
    }
    const clearBtn = event.target.closest('[data-tcgs-clear]');
    if (clearBtn) {
      onClearDeck?.(clearBtn.dataset.tcgsClear);
      notice = '已清空当前卡组。';
      render();
      return;
    }
    const fBtn = event.target.closest('[data-tcgs-filter]');
    if (fBtn) {
      filter = fBtn.dataset.tcgsFilter || 'all';
      render();
    }
  });

  return { open, close, render };
}
