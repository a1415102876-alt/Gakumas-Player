/**
 * 「星选商城」手机网购应用（Amazon 风格界面 + 真实商品/背包/加成系统）。
 */
import {
  PHONE_SHOP_CATALOG,
  PHONE_SHOP_CATEGORIES,
  activePerfumeBuff,
  shopItemById,
} from './sandbox-shop-items.js?v=20261212-shop-items-v1';

export { PHONE_SHOP_CATALOG, PHONE_SHOP_CATEGORIES };

const SVG = Object.freeze({
  search: '<circle cx="11" cy="11" r="6.8"/><path d="m19.5 19.5-3.8-3.8"/>',
  pin: '<path d="M12 21s-6.2-5.7-6.2-10.6a6.2 6.2 0 1 1 12.4 0C18.2 15.3 12 21 12 21z"/><circle cx="12" cy="10.4" r="2.2"/>',
  home: '<path d="M3.5 10.8 12 4l8.5 6.8V19.5a1 1 0 0 1-1 1h-5v-5.5h-5v5.5h-5a1 1 0 0 1-1-1z"/>',
  cart: '<circle cx="9.2" cy="19.2" r="1.5"/><circle cx="17.2" cy="19.2" r="1.5"/><path d="M3 4.5h2.6l2.1 10.4a1 1 0 0 0 1 .8h8.7a1 1 0 0 0 1-.8l1.4-6.9H6.5"/>',
  box: '<path d="M12 3 4 7.3v9.4L12 21l8-4.3V7.3z"/><path d="M4 7.3 12 11.6l8-4.3M12 11.6V21"/>',
  user: '<circle cx="12" cy="8.2" r="3.6"/><path d="M5 19.6a7 7 0 0 1 14 0"/>',
  heart: '<path d="M12 20.2s-7-4.5-7-10a4.2 4.2 0 0 1 7-3.1A4.2 4.2 0 0 1 19 10.2c0 5.5-7 10-7 10z"/>',
  gift: '<rect x="3.5" y="9" width="17" height="11" rx="1.5"/><path d="M3.5 12.8h17M12 9v11"/><path d="M12 9H8.2a2.1 2.1 0 1 1 0-4.2C10.5 4.8 12 9 12 9zm0 0h3.8a2.1 2.1 0 1 0 0-4.2C13.5 4.8 12 9 12 9z"/>',
  tag: '<path d="M20.2 11.6 12.4 3.8H5.5v6.9l7.8 7.8a1.8 1.8 0 0 0 2.5 0l4.4-4.4a1.8 1.8 0 0 0 0-2.5z"/><circle cx="8.8" cy="8.2" r="1.1"/>',
  spark: '<path d="m12 3 1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6-5.6-1.9 5.6-1.9z"/>',
  bolt: '<path d="M13 3 5.5 13.2H11l-1 7.8 7.5-10.2H12z"/>',
  book: '<path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h12v17H7a2.5 2.5 0 0 0-2.5 2.5z"/><path d="M4.5 5.5v14.5M7 3v17"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  smile: '<path d="M4 13.5c4.6 3.6 11.2 3.8 16 .4"/><path d="m17.4 12.6 3 .7-.8 2.9"/>',
});

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const icon = (name, cls = '') => `<svg class="amz-ico${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" aria-hidden="true">${SVG[name] || ''}</svg>`;

function starsHtml(rating) {
  const full = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  return `<span class="amz-stars" aria-label="${Number(rating || 0).toFixed(1)}星">${'★'.repeat(full)}${'☆'.repeat(5 - full)}</span>`;
}

/**
 * @param {object} [options]
 * @param {() => {coins?:number, energy?:number, maxEnergy?:number, day?:number, producerName?:string, address?:string}} [options.getStatus]
 * @param {() => object} [options.getShopState]
 * @param {() => Array<object>} [options.getCatalog]
 * @param {(items: Array<{item:object, qty:number}>) => {ok:boolean, summary?:string, reason?:string}|boolean|string|void} [options.onPurchase]
 * @param {(itemId:string) => {ok:boolean, summary?:string, reason?:string}|boolean|string|void} [options.onUseItem]
 */
export function createOnlineShopApp({
  getStatus = () => ({}),
  getShopState = () => ({}),
  getCatalog = null,
  onPurchase = null,
  onUseItem = null,
} = {}) {
  let tab = 'home';       // home | cart | orders | account
  let detailId = '';
  let detailQty = 1;
  let category = 'all';
  let query = '';
  let toast = '';
  let body = null;

  /** @type {Map<string, number>} */
  const cart = new Map();
  /** @type {Set<string>} */
  const wishlist = new Set();

  const statusNow = () => ({
    coins: 0,
    energy: 100,
    maxEnergy: 100,
    day: 1,
    producerName: '制作人',
    address: '制作人公寓 · 初星学园前',
    ...(getStatus() || {}),
  });

  const shopNow = () => {
    const raw = typeof getShopState === 'function' ? getShopState() : {};
    return {
      inventory: raw?.inventory || {},
      ownedManuals: Array.isArray(raw?.ownedManuals) ? raw.ownedManuals : [],
      activeBuffs: raw?.activeBuffs || {},
      orders: Array.isArray(raw?.orders) ? raw.orders : [],
    };
  };

  const catalogNow = () => {
    const list = typeof getCatalog === 'function' ? getCatalog() : PHONE_SHOP_CATALOG;
    return Array.isArray(list) ? list : PHONE_SHOP_CATALOG;
  };

  function findItem(id) {
    return catalogNow().find((item) => item.id === id) || shopItemById(id);
  }

  function isManualOwned(item, shop) {
    return Boolean(item?.unique && shop.ownedManuals.includes(item.id));
  }

  function bagCount(shop) {
    return Object.values(shop.inventory || {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
  }

  function cartCount() {
    let total = 0;
    for (const qty of cart.values()) total += qty;
    return total;
  }

  function cartEntries() {
    const rows = [];
    for (const [id, qty] of cart.entries()) {
      const item = findItem(id);
      if (item && qty > 0) rows.push({ item, qty });
    }
    return rows;
  }

  function filteredItems() {
    const q = query.trim().toLowerCase();
    return catalogNow().filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      const hay = `${item.name || ''} ${item.brand || ''} ${item.desc || ''} ${item.badge || ''} ${item.effectLabel || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function topHeaderHtml(status, shop) {
    const perfume = activePerfumeBuff(shop, status.day);
    return `<header class="amz-header">
      <div class="amz-brand-row">
        <button type="button" class="amz-logo" data-amz-tab="home" aria-label="星选商城首页">
          <span class="amz-logo-text">hatsuboshi<b>.jp</b></span>
          <svg class="amz-logo-smile" viewBox="0 0 24 18" aria-hidden="true">${SVG.smile}</svg>
        </button>
        <div class="amz-head-pills">
          <span class="amz-energy-pill" title="当前体力">${icon('bolt')}<b>${status.energy}</b></span>
          <span class="amz-coin-pill" title="当前初星币"><b>${Number(status.coins || 0).toLocaleString('zh-CN')}</b><small>币</small></span>
        </div>
      </div>
      <div class="amz-search-row">
        <div class="amz-search-box">
          <input type="search" class="amz-search-input" data-amz-search value="${esc(query)}" placeholder="搜索体力药、礼物、训练秘籍、香水…" autocomplete="off">
          ${query ? `<button type="button" class="amz-search-clear" data-amz-clear aria-label="清空搜索">${icon('close')}</button>` : ''}
          <button type="button" class="amz-search-btn" data-amz-search-go aria-label="搜索">${icon('search')}</button>
        </div>
      </div>
      <div class="amz-deliver-bar">
        ${icon('pin')}
        <span>配送至 <b>${esc(status.address)}</b></span>
        ${perfume ? '<em class="amz-buff-tag">✨ 香水生效中</em>' : ''}
      </div>
    </header>`;
  }

  function cardHtml(item, shop) {
    const owned = isManualOwned(item, shop);
    const invQty = Number(shop.inventory[item.id]) || 0;
    const discount = item.originalPrice && item.originalPrice > item.price
      ? Math.round((1 - item.price / item.originalPrice) * 100)
      : 0;
    return `<article class="amz-card${owned ? ' is-owned' : ''}">
      <button type="button" class="amz-card-hit" data-amz-open="${esc(item.id)}">
        <div class="amz-thumb" style="background:${esc(item.tone || '#f3f4f6')};--accent:${esc(item.accent || '#e47911')}">
          ${item.badge ? `<span class="amz-badge">${esc(item.badge)}</span>` : ''}
          ${owned ? '<span class="amz-owned-tag">已拥有</span>' : (discount ? `<span class="amz-off">-${discount}%</span>` : '')}
          <span class="amz-thumb-ico">${icon(item.icon || 'box')}</span>
          ${invQty > 0 ? `<em class="amz-draft-tag">背包 ×${invQty}</em>` : ''}
        </div>
        <div class="amz-card-info">
          <strong class="amz-card-title">${esc(item.name)}</strong>
          <div class="amz-rating-row">${starsHtml(item.rating)}<span>(${Number(item.reviews || 0)})</span></div>
          <div class="amz-price-row">
            <span class="amz-price"><small>币</small><b>${Number(item.price || 0).toLocaleString('zh-CN')}</b></span>
            ${item.originalPrice ? `<del>${Number(item.originalPrice).toLocaleString('zh-CN')}</del>` : ''}
          </div>
          <div class="amz-meta-row">
            ${item.prime ? '<span class="amz-prime"><i>✓</i>prime</span>' : ''}
            <span class="amz-ship">${esc(item.delivery || '即时入包')}</span>
          </div>
        </div>
      </button>
      ${owned
        ? '<button type="button" class="amz-add-btn is-owned" disabled>已生效</button>'
        : `<button type="button" class="amz-add-btn" data-amz-add="${esc(item.id)}">加入购物车</button>`}
    </article>`;
  }

  function homeHtml(shop) {
    const items = filteredItems();
    const cats = PHONE_SHOP_CATEGORIES.map((c) => `
      <button type="button" class="amz-cat${category === c.id ? ' is-active' : ''}" data-amz-cat="${esc(c.id)}">${esc(c.label)}</button>
    `).join('');

    const banner = !query && category === 'all' ? `
      <section class="amz-hero-banner">
        <div class="amz-hero-copy">
          <span class="amz-hero-kicker">HATSUBOSHI PRIME</span>
          <h3>制作人专享 · 星选商城</h3>
          <p>能量饮随时回体力、训练秘籍永久提分、男士香水拉满好感，还有 10 款礼物等你猜偶像喜好！</p>
        </div>
        <button type="button" class="amz-hero-art" data-amz-tab="account" title="打开我的背包">${icon('box')}</button>
      </section>
    ` : '';

    const grid = items.length
      ? `<div class="amz-grid">${items.map((item) => cardHtml(item, shop)).join('')}</div>`
      : `<div class="amz-empty">${icon('search')}<strong>没有找到匹配商品</strong><span>换个关键词或切换分类试试。</span></div>`;

    return `
      <nav class="amz-cats" aria-label="商品分类">${cats}</nav>
      <div class="amz-scroll">
        ${banner}
        <div class="amz-section-head">
          <span>${query ? `“${esc(query)}” 的结果` : (PHONE_SHOP_CATEGORIES.find((c) => c.id === category)?.label || '推荐商品')}</span>
          <small>${items.length} 件</small>
        </div>
        ${grid}
        <p class="amz-foot-note">买完体力药与香水可在右下角「我的」背包使用；礼物可在主界面偶像标签点「送礼」。</p>
      </div>
    `;
  }

  function detailHtml(item, shop) {
    const wished = wishlist.has(item.id);
    const inCart = cart.get(item.id) || 0;
    const owned = isManualOwned(item, shop);
    const invQty = Number(shop.inventory[item.id]) || 0;
    return `<div class="amz-scroll amz-detail-scroll">
      <div class="amz-detail-top">
        <button type="button" class="amz-crumb" data-amz-back-list>← 返回商品列表</button>
        <button type="button" class="amz-wish-btn${wished ? ' is-wished' : ''}" data-amz-wish="${esc(item.id)}" aria-label="收藏商品">${icon('heart')}</button>
      </div>
      <div class="amz-detail-stage" style="background:${esc(item.tone || '#f3f4f6')};--accent:${esc(item.accent || '#e47911')}">
        ${item.badge ? `<span class="amz-badge">${esc(item.badge)}</span>` : ''}
        <span class="amz-detail-ico">${icon(item.icon || 'box')}</span>
        ${invQty > 0 ? `<em class="amz-draft-tag">背包已有 ×${invQty}</em>` : ''}
      </div>
      <section class="amz-detail-card">
        <span class="amz-brand-link">品牌：${esc(item.brand || 'Hatsuboshi')}</span>
        <h3 class="amz-detail-title">${esc(item.name)}</h3>
        <div class="amz-rating-row">${starsHtml(item.rating)}<span>${Number(item.rating || 0).toFixed(1)} · ${Number(item.reviews || 0)} 条评价</span></div>
        <div class="amz-detail-price">
          <span class="amz-price is-lg"><small>初星币</small><b>${Number(item.price || 0).toLocaleString('zh-CN')}</b></span>
          ${item.originalPrice ? `<del>${Number(item.originalPrice).toLocaleString('zh-CN')} 币</del>` : ''}
        </div>
        ${item.effectLabel ? `<p class="amz-effect-pill">${esc(item.effectLabel)}</p>` : ''}
        <div class="amz-detail-delivery">
          ${item.prime ? '<span class="amz-prime"><i>✓</i>prime</span>' : ''}
          <span>免运费 · <b>${esc(item.delivery || '即时入包')}</b></span>
        </div>
        <p class="amz-stock">${owned ? '已拥有该秘籍 · 永久生效中' : '有货 · 下单立即生效 / 入背包'}</p>
        ${owned ? '' : `
          ${item.unique ? '' : `<div class="amz-qty-row">
            <span>数量</span>
            <div class="amz-stepper">
              <button type="button" data-amz-dqty="-1" aria-label="减少">−</button>
              <b>${detailQty}</b>
              <button type="button" data-amz-dqty="1" aria-label="增加">+</button>
            </div>
            ${inCart ? `<small class="amz-incart-hint">购物车已有 ${inCart} 件</small>` : ''}
          </div>`}
          <div class="amz-buy-actions">
            <button type="button" class="amz-btn-yellow" data-amz-add-detail="${esc(item.id)}">加入购物车</button>
            <button type="button" class="amz-btn-orange" data-amz-buy-now="${esc(item.id)}">立即购买（${(item.price * (item.unique ? 1 : detailQty)).toLocaleString('zh-CN')} 币）</button>
          </div>
        `}
      </section>
      <section class="amz-detail-card">
        <h4>商品介绍</h4>
        <p class="amz-detail-desc">${esc(item.desc || '暂无介绍。')}</p>
        ${Array.isArray(item.specs) && item.specs.length ? `<ul class="amz-spec-list">${item.specs.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      </section>
    </div>`;
  }

  function cartHtml() {
    const rows = cartEntries();
    const subtotal = rows.reduce((sum, r) => sum + (Number(r.item.price) || 0) * r.qty, 0);
    const totalQty = rows.reduce((sum, r) => sum + r.qty, 0);
    if (!rows.length) {
      return `<div class="amz-scroll">
        <div class="amz-empty">
          ${icon('cart')}
          <strong>你的星选购物车还是空的</strong>
          <span>逛逛首页，挑点体力药、秘籍或礼物放进来吧。</span>
          <button type="button" class="amz-btn-yellow is-compact" data-amz-tab="home">去首页逛逛</button>
        </div>
      </div>`;
    }
    const list = rows.map(({ item, qty }) => `
      <div class="amz-cart-item">
        <button type="button" class="amz-cart-thumb" data-amz-open="${esc(item.id)}" style="background:${esc(item.tone || '#f3f4f6')};--accent:${esc(item.accent || '#e47911')}">
          ${icon(item.icon || 'box')}
        </button>
        <div class="amz-cart-main">
          <button type="button" class="amz-cart-title" data-amz-open="${esc(item.id)}">${esc(item.name)}</button>
          <div class="amz-price-row"><span class="amz-price"><small>币</small><b>${Number(item.price || 0).toLocaleString('zh-CN')}</b></span></div>
          <p class="amz-stock">有货${item.prime ? ' · Prime 免运费' : ''}</p>
          <div class="amz-cart-ctrl">
            ${item.unique ? '<span class="amz-muted">限购 1 本</span>' : `<div class="amz-stepper is-sm">
              <button type="button" data-amz-cqty="${esc(item.id)}" data-delta="-1" aria-label="减少">−</button>
              <b>${qty}</b>
              <button type="button" data-amz-cqty="${esc(item.id)}" data-delta="1" aria-label="增加">+</button>
            </div>`}
            <button type="button" class="amz-link-btn" data-amz-remove="${esc(item.id)}">删除</button>
          </div>
        </div>
      </div>
    `).join('');
    return `<div class="amz-scroll">
      <div class="amz-cart-summary">
        <div class="amz-subtotal">小计 (${totalQty} 件)：<b>${subtotal.toLocaleString('zh-CN')}</b> <small>初星币</small></div>
        <button type="button" class="amz-btn-yellow" data-amz-checkout>立即结算 (${subtotal.toLocaleString('zh-CN')} 币)</button>
      </div>
      <div class="amz-cart-list">${list}</div>
    </div>`;
  }

  function ordersHtml(shop) {
    const orders = shop.orders || [];
    if (!orders.length) {
      return `<div class="amz-scroll">
        <div class="amz-empty">
          ${icon('box')}
          <strong>还没有网购订单</strong>
          <span>下单后购买记录会保存在这里。</span>
        </div>
      </div>`;
    }
    const list = orders.slice().reverse().map((order) => `
      <div class="amz-order-card">
        <div class="amz-order-head">
          <span>第 ${Number(order.day || 1)} 日下单</span>
          <b>${esc(order.status || '已签收')}</b>
        </div>
        <div class="amz-order-body">
          <strong>${esc(order.title || '星选订单')}</strong>
          <small>合计 ${Number(order.total || 0).toLocaleString('zh-CN')} 币</small>
        </div>
      </div>
    `).join('');
    return `<div class="amz-scroll"><div class="amz-order-list">${list}</div></div>`;
  }

  function accountHtml(status, shop) {
    const perfume = activePerfumeBuff(shop, status.day);
    const invEntries = Object.entries(shop.inventory || {})
      .map(([id, qty]) => ({ item: findItem(id), qty: Number(qty) || 0 }))
      .filter((r) => r.item && r.qty > 0);
    const manuals = (shop.ownedManuals || []).map(findItem).filter(Boolean);
    const wishedItems = [...wishlist].map(findItem).filter(Boolean);

    const bagBlock = invEntries.length
      ? `<div class="amz-bag-list">${invEntries.map(({ item, qty }) => {
        const usable = item.kind === 'stamina' || item.kind === 'charm';
        return `<div class="amz-bag-row">
          <span class="amz-wish-ico" style="background:${esc(item.tone || '#f3f4f6')};--accent:${esc(item.accent || '#e47911')}">${icon(item.icon || 'box')}</span>
          <div class="amz-bag-info">
            <strong>${esc(item.name)} <em>×${qty}</em></strong>
            <small>${esc(item.effectLabel || '')}</small>
          </div>
          ${usable
            ? `<button type="button" class="amz-use-btn" data-amz-use="${esc(item.id)}">${item.kind === 'charm' ? '喷洒' : '饮用'}</button>`
            : '<span class="amz-bag-hint">界面送礼</span>'}
        </div>`;
      }).join('')}</div>`
      : '<p class="amz-muted">背包还是空的，去首页买点体力药、香水或礼物吧。</p>';

    const buffLines = [];
    if (perfume) {
      const left = Math.max(1, perfume.untilDay - status.day + 1);
      buffLines.push(`<li><b>✨ ${esc(perfume.name)}</b>：好感 +${Math.round((perfume.mult - 1) * 100)}%${perfume.giftBonus ? `、送礼 +${perfume.giftBonus}` : ''}（剩余 ${left} 天）</li>`);
    }
    for (const m of manuals) {
      buffLines.push(`<li><b>📘 ${esc(m.name)}</b>：${esc(m.effectLabel)}</li>`);
    }

    const wishBlock = wishedItems.length
      ? `<div class="amz-wish-list">${wishedItems.map((item) => `
          <button type="button" class="amz-wish-row" data-amz-open="${esc(item.id)}">
            <span class="amz-wish-ico" style="background:${esc(item.tone || '#f3f4f6')};--accent:${esc(item.accent || '#e47911')}">${icon(item.icon || 'box')}</span>
            <span class="amz-wish-info"><strong>${esc(item.name)}</strong><small>${Number(item.price || 0).toLocaleString('zh-CN')} 币</small></span>
          </button>`).join('')}</div>`
      : '<p class="amz-muted">还没有收藏的商品。</p>';

    return `<div class="amz-scroll">
      <section class="amz-account-hero">
        <div class="amz-account-avatar">${esc(Array.from(status.producerName || 'P')[0] || 'P')}</div>
        <div>
          <strong>${esc(status.producerName || '制作人')}</strong>
          <span class="amz-prime"><i>✓</i>prime 会员 · 学园即时送达</span>
        </div>
      </section>
      <div class="amz-account-stats">
        <div><small>初星币</small><b>${Number(status.coins || 0).toLocaleString('zh-CN')}</b></div>
        <div><small>背包物品</small><b>${bagCount(shop)}</b></div>
        <div><small>训练秘籍</small><b>${manuals.length}</b></div>
      </div>
      <section class="amz-detail-card">
        <h4>我的背包（体力药 / 香水 / 礼物）</h4>
        ${bagBlock}
      </section>
      <section class="amz-detail-card">
        <h4>生效中的加成</h4>
        ${buffLines.length ? `<ul class="amz-buff-list">${buffLines.join('')}</ul>` : '<p class="amz-muted">当前暂无生效中的秘籍或香水加成。</p>'}
      </section>
      <section class="amz-detail-card">
        <h4>我的心愿单 (${wishedItems.length})</h4>
        ${wishBlock}
      </section>
    </div>`;
  }

  function bottomNavHtml(shop) {
    const count = cartCount();
    const bag = bagCount(shop);
    const tabs = [
      { id: 'home', label: '首页', icon: 'home' },
      { id: 'cart', label: '购物车', icon: 'cart', badge: count },
      { id: 'orders', label: '订单', icon: 'box' },
      { id: 'account', label: '我的', icon: 'user', badge: bag },
    ];
    return `<nav class="amz-nav" role="tablist">
      ${tabs.map((t) => `<button type="button" role="tab" class="${!detailId && tab === t.id ? 'is-active' : ''}" data-amz-tab="${t.id}">
        <span class="amz-nav-ico">${icon(t.icon)}${t.badge ? `<em>${t.badge > 99 ? '99+' : t.badge}</em>` : ''}</span>
        <b>${t.label}</b>
      </button>`).join('')}
    </nav>`;
  }

  function draw() {
    if (!body) return;
    const status = statusNow();
    const shop = shopNow();
    const detailItem = detailId ? findItem(detailId) : null;
    if (detailId && !detailItem) detailId = '';

    let mainHtml = '';
    if (detailItem) mainHtml = detailHtml(detailItem, shop);
    else if (tab === 'cart') mainHtml = cartHtml();
    else if (tab === 'orders') mainHtml = ordersHtml(shop);
    else if (tab === 'account') mainHtml = accountHtml(status, shop);
    else mainHtml = homeHtml(shop);

    const prevInput = body.querySelector('[data-amz-search]');
    const wasFocused = prevInput && document.activeElement === prevInput;
    const selStart = wasFocused ? prevInput.selectionStart : null;
    const selEnd = wasFocused ? prevInput.selectionEnd : null;

    body.innerHTML = `<div class="amz-app">
      ${topHeaderHtml(status, shop)}
      <div class="amz-main">${mainHtml}</div>
      ${toast ? `<div class="amz-toast" role="status">${esc(toast)}</div>` : ''}
      ${bottomNavHtml(shop)}
    </div>`;

    if (wasFocused) {
      const nextInput = body.querySelector('[data-amz-search]');
      if (nextInput) {
        nextInput.focus();
        try { if (selStart !== null) nextInput.setSelectionRange(selStart, selEnd ?? selStart); } catch {}
      }
    }
  }

  let toastTimer = null;
  function showToast(message) {
    toast = String(message || '').trim();
    if (toastTimer) clearTimeout(toastTimer);
    draw();
    if (toast) {
      toastTimer = setTimeout(() => {
        toast = '';
        toastTimer = null;
        draw();
      }, 2400);
    }
  }

  function addToCart(id, qty = 1) {
    const item = findItem(id);
    if (!item) return;
    const shop = shopNow();
    if (isManualOwned(item, shop)) {
      showToast('已拥有该训练秘籍，无需重复购买。');
      return;
    }
    if (item.unique) {
      cart.set(id, 1);
      showToast(`已将「${item.name}」加入购物车`);
      return;
    }
    cart.set(id, Math.min(99, (cart.get(id) || 0) + Math.max(1, qty)));
    showToast(`已加入购物车（共 ${cartCount()} 件）`);
  }

  function handleCheckout(entries, clearFromCart = false) {
    if (!entries.length) return;
    const res = typeof onPurchase === 'function' ? onPurchase(entries) : null;
    if (res && typeof res === 'object' && res.ok) {
      if (clearFromCart) {
        for (const { item } of entries) cart.delete(item.id);
      }
      detailId = '';
      showToast(res.summary || '购买成功！');
      return;
    }
    if (res === true) {
      if (clearFromCart) {
        for (const { item } of entries) cart.delete(item.id);
      }
      detailId = '';
      showToast('购买成功！');
      return;
    }
    const reason = (res && typeof res === 'object' ? res.reason : (typeof res === 'string' ? res : '')) || '购买失败。';
    showToast(reason);
  }

  function onInput(event) {
    const search = event.target.closest('[data-amz-search]');
    if (!search) return;
    query = search.value;
    if (detailId) detailId = '';
    if (tab !== 'home') tab = 'home';
    draw();
  }

  function onClick(event) {
    const tabBtn = event.target.closest('[data-amz-tab]');
    if (tabBtn) {
      tab = tabBtn.dataset.amzTab || 'home';
      detailId = '';
      draw();
      return;
    }
    const clearBtn = event.target.closest('[data-amz-clear]');
    if (clearBtn) { query = ''; draw(); return; }
    const searchBtn = event.target.closest('[data-amz-search-go]');
    if (searchBtn) { detailId = ''; tab = 'home'; draw(); return; }
    const catBtn = event.target.closest('[data-amz-cat]');
    if (catBtn) { category = catBtn.dataset.amzCat || 'all'; detailId = ''; draw(); return; }
    const openBtn = event.target.closest('[data-amz-open]');
    if (openBtn) { detailId = openBtn.dataset.amzOpen || ''; detailQty = 1; draw(); return; }
    if (event.target.closest('[data-amz-back-list]')) { detailId = ''; draw(); return; }
    const addBtn = event.target.closest('[data-amz-add]');
    if (addBtn) { addToCart(addBtn.dataset.amzAdd, 1); return; }
    const addDetailBtn = event.target.closest('[data-amz-add-detail]');
    if (addDetailBtn) { addToCart(addDetailBtn.dataset.amzAddDetail, detailQty); return; }
    const buyNowBtn = event.target.closest('[data-amz-buy-now]');
    if (buyNowBtn) {
      const item = findItem(buyNowBtn.dataset.amzBuyNow);
      if (item) handleCheckout([{ item, qty: item.unique ? 1 : detailQty }], false);
      return;
    }
    const dqtyBtn = event.target.closest('[data-amz-dqty]');
    if (dqtyBtn) {
      detailQty = Math.max(1, Math.min(99, detailQty + (Number(dqtyBtn.dataset.amzDqty) || 0)));
      draw();
      return;
    }
    const cqtyBtn = event.target.closest('[data-amz-cqty]');
    if (cqtyBtn) {
      const id = cqtyBtn.dataset.amzCqty;
      const next = (cart.get(id) || 0) + (Number(cqtyBtn.dataset.delta) || 0);
      if (next <= 0) cart.delete(id);
      else cart.set(id, Math.min(99, next));
      draw();
      return;
    }
    const removeBtn = event.target.closest('[data-amz-remove]');
    if (removeBtn) { cart.delete(removeBtn.dataset.amzRemove); draw(); return; }
    if (event.target.closest('[data-amz-checkout]')) { handleCheckout(cartEntries(), true); return; }
    const useBtn = event.target.closest('[data-amz-use]');
    if (useBtn) {
      const res = typeof onUseItem === 'function' ? onUseItem(useBtn.dataset.amzUse) : null;
      if (res && typeof res === 'object') showToast(res.ok ? (res.summary || '已使用！') : (res.reason || '无法使用'));
      else draw();
      return;
    }
    const wishBtn = event.target.closest('[data-amz-wish]');
    if (wishBtn) {
      const id = wishBtn.dataset.amzWish;
      if (wishlist.has(id)) { wishlist.delete(id); showToast('已从心愿单移除'); }
      else { wishlist.add(id); showToast('已加入心愿单'); }
    }
  }

  return {
    id: 'shop',
    name: '星选商城',
    label: '购',
    theme: 'linear-gradient(135deg, #232f3e, #131921)',
    title() {
      if (detailId) return '商品详情';
      if (tab === 'cart') return '购物车';
      if (tab === 'orders') return '我的订单';
      if (tab === 'account') return '我的背包与账户';
      return '星选商城';
    },
    mount(container) {
      if (body !== container) {
        body?.removeEventListener('click', onClick);
        body?.removeEventListener('input', onInput);
        body = container;
        body.addEventListener('click', onClick);
        body.addEventListener('input', onInput);
      }
      detailId = '';
      toast = '';
      draw();
    },
    openTab(nextTab = 'home') {
      tab = nextTab;
      detailId = '';
      draw();
    },
    openCategory(nextCat = 'all') {
      category = nextCat;
      tab = 'home';
      detailId = '';
      draw();
    },
    refresh: draw,
    back() {
      if (detailId) { detailId = ''; draw(); return true; }
      if (tab !== 'home') { tab = 'home'; draw(); return true; }
      return false;
    },
  };
}
