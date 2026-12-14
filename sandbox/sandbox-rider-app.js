/**
 * 「初星速达 · 骑手端」小程序界面，挂在初星兼职 App 的外卖骑手岗位里。
 *
 * 接口（给 sandbox-phone-jobs.js 用）：{ id, title(), html(), click(event) -> 需要重绘?, back() -> 已处理? , reset() }
 * 存档读写和地图移动交给宿主：getState / setState / onNavigate。
 */
import {
  RIDER_OPEN, RIDER_VEHICLES, acceptRiderOrder, cancelRiderOrder, deliverRiderOrder, pickupRiderOrder,
  registerRider, riderAcceptBlock, riderBoard, riderLevel, riderNow, riderOpenNow, riderOrderTarget, riderPlaceLabel,
  riderShop, setRiderOnline, setRiderVehicle,
} from './sandbox-rider-core.js?v=20261210-rider-v1';
import { travelMinutesBetween } from './sandbox-free-core.js?v=20261210-rider-v1';

const ICONS = Object.freeze({
  outing_restaurant: '<path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10"/><path d="M16 3c-1.7 1.3-2.5 3.3-2.5 6 0 1.6.9 2.5 2.5 2.5V21"/>',
  outing_cafe: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5c-.8 1 .8 2-0 3M11.5 3.5c-.8 1 .8 2 0 3"/>',
  outing_sweets: '<path d="M4 20h16v-6.5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2z"/><path d="M4 15.5c1.3 1 2.7 1 4 0s2.7-1 4 0 2.7 1 4 0 2.7-1 4 0"/><path d="M12 11.5V8M12 5.6a1.2 1.2 0 1 0 0-2.4"/>',
  outing_burger: '<path d="M4.5 11a7.5 5.5 0 0 1 15 0z"/><path d="M3.5 14h17"/><path d="M5 17h14v.3A2.7 2.7 0 0 1 16.3 20H7.7A2.7 2.7 0 0 1 5 17.3z"/>',
  scooter: '<circle cx="6" cy="17" r="2.6"/><circle cx="18" cy="17" r="2.6"/><path d="M8.6 17h6.8M15.4 16.4 13.2 9h-2.6M13 9h3.6l2.4 5.4"/><rect x="2.6" y="8" width="5.6" height="5.2" rx="1.2"/>',
  bike: '<circle cx="6" cy="16" r="3.4"/><circle cx="18" cy="16" r="3.4"/><path d="M6 16l4-7h5l3 7M10 9 8.6 6.4H6.5M15 9l-3 7h-6"/>',
  pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.8V12l2.8 1.8"/>',
  star: '<path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"/>',
  bolt: '<path d="M13 3 5.5 13.2H11l-1 7.8 7.5-10.2H12z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.4 3.2 8.2 7.5 9.5 4.3-1.3 7.5-5.1 7.5-9.5V6z"/><path d="m8.8 12 2.2 2.2 4.4-4.4"/>',
  rain: '<path d="M7 15a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.5A3.3 3.3 0 0 1 17 15z"/><path d="m8 18-1 2.5M12 18l-1 2.5M16 18l-1 2.5"/>',
  nav: '<path d="m4 11 16-7-7 16-2-7z"/>',
  more: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>',
  close: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.6"/>',
});
const icon = (name, cls = '') => `<svg class="rd-icon${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * @param {object} options
 * @param {() => object|null} options.getState         自由沙盒存档
 * @param {(next:object, message?:string) => void} options.setState  写存档（并刷新 HUD）
 * @param {(locationId:string) => void} [options.onNavigate]          收起手机并在地图上移动
 * @param {() => boolean} [options.isRainy]
 * @param {(name:string) => string} [options.idolAvatar]
 * @param {() => void} [options.onExit]                               点胶囊按钮退出小程序
 */
export function createRiderMiniProgram({ getState, setState, onNavigate = null, isRainy = () => false, idolAvatar = () => '', onExit = null } = {}) {
  let tab = 'hall';
  let screen = '';           // '' = 按存档决定；'form' 注册表单；'done' 注册成功
  let draft = { name: '', vehicle: 'bike', agree: false };
  let toast = null;          // { text, tone }
  let confirmCancel = '';

  const state = () => getState?.() || null;
  const rider = () => state()?.rider || null;

  function say(text, tone = 'ok') { toast = { text, tone }; }

  function apply(result, { message = true } = {}) {
    if (!result.ok) { say(result.reason, 'bad'); return false; }
    setState(result.state, message ? result.summary : '');
    if (result.summary) say(result.summary, result.late ? 'warn' : 'ok');
    return true;
  }

  // ---------------------------------------------------------------- chrome
  function chrome(body, { tone = '' } = {}) {
    const t = toast;
    toast = null;
    return `<div class="rd-mp${tone ? ` is-${tone}` : ''}">
      <header class="rd-mp-bar">
        <span class="rd-mp-brand">${icon('scooter')}<b>初星速达</b><small>骑手端</small></span>
        <span class="rd-capsule"><button type="button" data-rd="more" aria-label="更多">${icon('more')}</button><i></i><button type="button" data-rd="exit" aria-label="退出小程序">${icon('close')}</button></span>
      </header>
      <div class="rd-mp-body">${body}</div>
      ${t ? `<p class="rd-toast is-${t.tone}" role="status">${esc(t.text)}</p>` : ''}
    </div>`;
  }

  // ---------------------------------------------------------------- register
  function welcomeHtml() {
    const perks = [
      ['clock', '时间自由', '想跑就上线，随时收工'],
      ['bolt', '日结到账', '每送一单立刻到账'],
      ['rain', '雨天加价', '下雨天配送费 ×1.3'],
    ].map(([ic, t, d]) => `<li>${icon(ic)}<div><b>${t}</b><small>${d}</small></div></li>`).join('');
    const shops = ['outing_restaurant', 'outing_cafe', 'outing_sweets', 'outing_burger'].map((id) => {
      const shop = riderShop(id);
      return `<span style="--tone:${shop.tone};--soft:${shop.soft}">${icon(id)}${shop.kind}</span>`;
    }).join('');
    return chrome(`<div class="rd-scroll">
      <section class="rd-hero">
        <small>HATSUBOSHI EXPRESS</small>
        <h3>骑手招募中</h3>
        <p>把学园周边的美味，送到每一位顾客手上。</p>
        <div class="rd-hero-art">${icon('scooter')}</div>
      </section>
      <ul class="rd-perks">${perks}</ul>
      <section class="rd-block"><h4>合作商家</h4><div class="rd-shop-chips">${shops}</div></section>
      <button type="button" class="rd-primary" data-rd="to-form">立即注册成为骑手</button>
      <p class="rd-fine">配送时段 ${hhmm(RIDER_OPEN[0])}–${hhmm(RIDER_OPEN[1])} · 服务区域：学园周边</p>
    </div>`);
  }

  function formHtml() {
    const s = state();
    if (!draft.name) draft.name = s?.producerProfile?.name || '制作人';
    const vehicles = Object.values(RIDER_VEHICLES).map((v) => `<button type="button" class="rd-vehicle${draft.vehicle === v.id ? ' is-on' : ''}" data-rd="vehicle" data-v="${v.id}">
        ${icon(v.id)}<b>${v.name}</b><small>体力 -${v.energy}/单</small><em>${esc(v.note)}</em>
      </button>`).join('');
    return chrome(`<div class="rd-scroll">
      <div class="rd-steps"><span class="is-on">1 填写资料</span><i></i><span>2 审核</span><i></i><span>3 开始接单</span></div>
      <label class="rd-field"><span>骑手昵称</span><input data-rd-input="name" maxlength="16" value="${esc(draft.name)}" placeholder="顾客会看到这个名字"></label>
      <div class="rd-field"><span>交通工具</span><div class="rd-vehicles">${vehicles}</div></div>
      <div class="rd-field"><span>服务区域</span><div class="rd-area">${icon('pin')}学园周边（商店街 · 车站 · 校内）</div></div>
      <label class="rd-agree"><input type="checkbox" data-rd-input="agree" ${draft.agree ? 'checked' : ''}><span>我已阅读并同意《初星速达骑手服务协议》，配送途中遵守交通规则。</span></label>
      <button type="button" class="rd-primary" data-rd="register">提交注册</button>
      <button type="button" class="rd-ghost" data-rd="to-welcome">返回</button>
    </div>`);
  }

  function doneHtml() {
    const r = rider();
    const v = RIDER_VEHICLES[r?.vehicle] || RIDER_VEHICLES.bike;
    return chrome(`<div class="rd-scroll rd-done">
      <div class="rd-done-badge">${icon('check')}</div>
      <h3>审核通过</h3>
      <p>欢迎加入初星速达！</p>
      <div class="rd-idcard">
        <div class="rd-idcard-top"><span>初星速达 · 骑手证</span><b>No.${String(1000 + (r?.registeredDay || 1) * 37).slice(-4)}</b></div>
        <div class="rd-idcard-main"><span class="rd-avatar">${esc((r?.name || '骑')[0])}</span><div><strong>${esc(r?.name)}</strong><small>${v.name} · 见习骑手</small></div></div>
        <div class="rd-idcard-foot">${icon('shield')}已开通配送保险</div>
      </div>
      <button type="button" class="rd-primary" data-rd="finish-register">开始接单</button>
    </div>`, { tone: 'blue' });
  }

  // ---------------------------------------------------------------- home
  function todayStats(s) {
    const today = (s.partTimeRecords || []).filter((rec) => rec.jobId === 'delivery' && rec.day === s.day);
    return { coins: today.reduce((sum, rec) => sum + rec.coins, 0), count: today.length };
  }

  function orderCard(order, s, block) {
    const shop = riderShop(order.shopId);
    const avatar = order.idol ? idolAvatar(order.recipient) : '';
    const rainy = isRainy();
    return `<article class="rd-order${order.idol ? ' is-idol' : ''}" style="--tone:${shop.tone};--soft:${shop.soft}">
      <header>
        <span class="rd-shop">${icon(shop.id)}<b>${esc(shop.name)}</b><small>${shop.kind}</small></span>
        <span class="rd-fee">${rainy ? `<i>${icon('rain')}雨天</i>` : ''}<b>${order.fee}</b><small>币</small></span>
      </header>
      <ol class="rd-route">
        <li><em>取</em><span>${esc(riderPlaceLabel(order.shopId))}</span><small>离你 ${travel(s, order.shopId)} 分钟</small></li>
        <li><em class="is-to">送</em><span>${esc(riderPlaceLabel(order.destId))}</span><small>路程 ${order.trip} 分钟</small></li>
      </ol>
      <div class="rd-order-meta">
        <span class="rd-items">${esc(order.items)}</span>
        ${order.tags.map((tag) => `<i class="rd-tag">${esc(tag)}</i>`).join('')}
      </div>
      <footer>
        <span class="rd-recipient">${avatar ? `<img src="${esc(avatar)}" alt="">` : ''}${order.idol ? '★ ' : ''}${esc(order.recipient)}${order.note ? `<small>「${esc(order.note)}」</small>` : ''}</span>
        <button type="button" class="rd-grab" data-rd="accept" data-id="${esc(order.id)}" ${block ? 'disabled' : ''}>抢单</button>
      </footer>
    </article>`;
  }

  const travel = (s, locationId) => travelMinutesBetween(s.currentLocationId, locationId);

  function hallHtml(s) {
    const r = s.rider;
    if (!r.online) {
      return `<div class="rd-empty">${icon('scooter', 'is-big')}<b>你现在处于离线状态</b><small>上线后就能看到附近的外卖单。</small><button type="button" class="rd-primary is-small" data-rd="online">上线接单</button></div>`;
    }
    if (!riderOpenNow(s)) {
      return `<div class="rd-empty">${icon('clock', 'is-big')}<b>现在没有外卖单</b><small>配送时段 ${hhmm(RIDER_OPEN[0])}–${hhmm(RIDER_OPEN[1])}，到时候再来吧。</small></div>`;
    }
    const board = riderBoard(s, { rainy: isRainy() });
    const block = riderAcceptBlock(s);
    const next = 60 - ((Number(s.clockMinutes) || 0) % 60);
    const head = `<div class="rd-hall-head"><span>附近 ${board.length} 单</span><small>${next} 分钟后刷新</small></div>
      ${block ? `<p class="rd-block-hint">${esc(block)}</p>` : ''}`;
    if (!board.length) return `${head}<div class="rd-empty">${icon('check', 'is-big')}<b>这一批单都被抢完了</b><small>等下一个整点刷新。</small></div>`;
    return `${head}<div class="rd-orders">${board.map((order) => orderCard(order, s, block)).join('')}</div>`;
  }

  function activeCard(order, s) {
    const shop = riderShop(order.shopId);
    const picked = order.status === 'picked';
    const target = riderOrderTarget(order);
    const here = s.currentLocationId === target;
    const left = order.deadline - riderNow(s);
    const steps = [['接单', true], ['取餐', picked], ['送达', false]]
      .map(([label, done], i) => `<li class="${done ? 'is-done' : ''}${(!picked && i === 1) || (picked && i === 2) ? ' is-now' : ''}"><i>${done ? icon('check') : i + 1}</i><span>${label}</span></li>`).join('');
    const action = here
      ? `<button type="button" class="rd-primary is-small" data-rd="${picked ? 'deliver' : 'pickup'}" data-id="${esc(order.id)}">${picked ? '确认送达' : '确认取餐'}</button>`
      : `<button type="button" class="rd-primary is-small is-nav" data-rd="nav" data-loc="${esc(target)}">${icon('nav')}导航前往${esc(riderPlaceLabel(target))}</button>`;
    const cancel = confirmCancel === order.id
      ? `<span class="rd-cancel-confirm">取消会扣评分，确定？<button type="button" data-rd="cancel" data-id="${esc(order.id)}">确定取消</button><button type="button" data-rd="cancel-no">再想想</button></span>`
      : `<button type="button" class="rd-link" data-rd="cancel-ask" data-id="${esc(order.id)}">取消订单</button>`;
    return `<article class="rd-active" style="--tone:${shop.tone};--soft:${shop.soft}">
      <header>
        <span class="rd-shop">${icon(shop.id)}<b>${esc(shop.name)}</b></span>
        <span class="rd-timer${left < 0 ? ' is-late' : left <= 5 ? ' is-warn' : ''}">${icon('clock')}${left < 0 ? `已超时 ${-left} 分钟` : `剩余 ${left} 分钟`}</span>
      </header>
      <ol class="rd-progress">${steps}</ol>
      <div class="rd-target">${icon('pin')}<div><small>${picked ? '送往' : '前往取餐'}</small><b>${esc(riderPlaceLabel(target))}</b>${here ? '<em>你已到达</em>' : ''}</div><span class="rd-fee"><b>${order.fee}</b><small>币</small></span></div>
      <p class="rd-active-info">${esc(order.items)} · 收件人 ${order.idol ? '★ ' : ''}${esc(order.recipient)}${order.note ? `「${esc(order.note)}」` : ''}</p>
      <footer>${action}${cancel}</footer>
    </article>`;
  }

  function activeHtml(s) {
    const list = s.rider.active || [];
    if (!list.length) return `<div class="rd-empty">${icon('scooter', 'is-big')}<b>没有配送中的订单</b><small>去抢单大厅接一单吧。</small><button type="button" class="rd-ghost is-small" data-rd="tab" data-tab="hall">去抢单</button></div>`;
    return `<div class="rd-orders">${list.map((order) => activeCard(order, s)).join('')}</div>`;
  }

  function mineHtml(s) {
    const r = s.rider;
    const level = riderLevel(r.completed);
    const total = r.onTime + r.late;
    const rate = total ? Math.round((r.onTime / total) * 100) : 100;
    const history = (s.partTimeRecords || []).filter((rec) => rec.jobId === 'delivery').slice(-8).reverse();
    const vehicles = Object.values(RIDER_VEHICLES).map((v) => `<button type="button" class="rd-seg${r.vehicle === v.id ? ' is-on' : ''}" data-rd="switch-vehicle" data-v="${v.id}">${icon(v.id)}${v.name}</button>`).join('');
    return `<section class="rd-me">
        <span class="rd-avatar is-big">${esc(r.name[0])}</span>
        <div><strong>${esc(r.name)}</strong><small>${level.name}${level.next ? ` · 再送 ${level.next - r.completed} 单升级` : ''}</small></div>
        <span class="rd-rating">${icon('star')}${r.rating.toFixed(2)}</span>
      </section>
      <div class="rd-stats">
        <div><small>累计收入</small><b>${r.earnings}</b></div>
        <div><small>完成单数</small><b>${r.completed}</b></div>
        <div><small>准时率</small><b>${rate}%</b></div>
      </div>
      <section class="rd-block"><h4>交通工具</h4><div class="rd-segs">${vehicles}</div><p class="rd-fine">${esc(RIDER_VEHICLES[r.vehicle].note)} · 体力 -${RIDER_VEHICLES[r.vehicle].energy}/单</p></section>
      <section class="rd-block"><h4>配送记录</h4>${history.length
        ? `<ul class="rd-history">${history.map((rec) => `<li><span>第${rec.day}日 · ${esc(rec.note)}</span><b>+${rec.coins}</b></li>`).join('')}</ul>`
        : '<p class="rd-fine">还没有完成的配送。</p>'}</section>
      <p class="rd-fine">超时只拿六成配送费，取消订单会扣评分。</p>`;
  }

  function homeHtml() {
    const s = state();
    const r = s.rider;
    const today = todayStats(s);
    const count = (r.active || []).length;
    const body = tab === 'active' ? activeHtml(s) : tab === 'mine' ? mineHtml(s) : hallHtml(s);
    return chrome(`<section class="rd-status${r.online ? ' is-online' : ''}">
        <div class="rd-status-top">
          <span class="rd-avatar">${esc(r.name[0])}</span>
          <div class="rd-status-name"><b>${esc(r.name)}</b><small>${r.online ? '接单中' : '已离线'} · ${icon('star')}${r.rating.toFixed(2)}</small></div>
          <button type="button" class="rd-switch${r.online ? ' is-on' : ''}" data-rd="${r.online ? 'offline' : 'online'}" aria-pressed="${r.online}"><i></i><span>${r.online ? '收工' : '上线'}</span></button>
        </div>
        <div class="rd-today">
          <div><small>今日收入</small><b>${today.coins}</b></div>
          <div><small>今日完成</small><b>${today.count}</b></div>
          <div><small>体力</small><b>${s.energy}<em>/${s.maxEnergy}</em></b></div>
        </div>
      </section>
      <nav class="rd-tabs">
        <button type="button" data-rd="tab" data-tab="hall" class="${tab === 'hall' ? 'is-on' : ''}">抢单大厅</button>
        <button type="button" data-rd="tab" data-tab="active" class="${tab === 'active' ? 'is-on' : ''}">配送中${count ? `<i>${count}</i>` : ''}</button>
        <button type="button" data-rd="tab" data-tab="mine" class="${tab === 'mine' ? 'is-on' : ''}">我的</button>
      </nav>
      <div class="rd-scroll rd-home-scroll">${body}</div>`);
  }

  // ---------------------------------------------------------------- api
  function html() {
    const s = state();
    if (!s) return chrome('<div class="rd-empty"><b>还没有存档</b></div>');
    if (screen === 'done' && s.rider?.registered) return doneHtml();
    if (!s.rider?.registered) return screen === 'form' ? formHtml() : welcomeHtml();
    return homeHtml();
  }

  function click(event) {
    const input = event.target.closest('[data-rd-input]');
    if (input) {
      if (input.dataset.rdInput === 'agree') draft.agree = input.checked;
      return false;
    }
    const btn = event.target.closest('[data-rd]');
    if (!btn || btn.disabled) return false;
    const act = btn.dataset.rd;
    const s = state();
    if (act === 'exit') { onExit?.(); return false; }
    if (act === 'more') { say('初星速达 v1.0 · 学园周边配送服务'); return true; }
    if (act === 'to-form') { screen = 'form'; return true; }
    if (act === 'to-welcome') { screen = ''; return true; }
    if (act === 'vehicle') { draft.vehicle = btn.dataset.v; return true; }
    if (act === 'register') {
      if (!draft.agree) { say('请先勾选同意骑手服务协议', 'bad'); return true; }
      const res = registerRider(s, draft);
      if (apply(res)) { screen = 'done'; toast = null; }
      return true;
    }
    if (act === 'finish-register') {
      screen = '';
      tab = 'hall';
      apply(setRiderOnline(state(), true), { message: false });
      say('已上线，开始接单吧！');
      return true;
    }
    if (act === 'online' || act === 'offline') {
      const online = act === 'online';
      if (apply(setRiderOnline(s, online), { message: false })) say(online ? '已上线，附近的订单会出现在抢单大厅。' : '已收工，辛苦啦。');
      return true;
    }
    if (act === 'tab') { tab = btn.dataset.tab; confirmCancel = ''; return true; }
    if (act === 'accept') {
      if (apply(acceptRiderOrder(s, btn.dataset.id, { rainy: isRainy() }))) tab = 'active';
      return true;
    }
    if (act === 'pickup') { apply(pickupRiderOrder(s, btn.dataset.id)); return true; }
    if (act === 'deliver') { apply(deliverRiderOrder(s, btn.dataset.id)); return true; }
    if (act === 'cancel-ask') { confirmCancel = btn.dataset.id; return true; }
    if (act === 'cancel-no') { confirmCancel = ''; return true; }
    if (act === 'cancel') { confirmCancel = ''; apply(cancelRiderOrder(s, btn.dataset.id)); return true; }
    if (act === 'switch-vehicle') { apply(setRiderVehicle(s, btn.dataset.v), { message: false }); return true; }
    if (act === 'nav') { onNavigate?.(btn.dataset.loc); return false; }
    return false;
  }

  function input(event) {
    const field = event.target.closest('[data-rd-input="name"]');
    if (field) draft.name = field.value;
  }

  return {
    id: 'delivery',
    title: () => '初星速达',
    html,
    click,
    input,
    back() {
      if (screen === 'form') { screen = ''; return true; }
      if (state()?.rider?.registered && tab !== 'hall') { tab = 'hall'; confirmCancel = ''; return true; }
      return false;
    },
    reset() { toast = null; confirmCancel = ''; if (screen !== 'done') screen = ''; },
    /** 当前要去哪里（给宿主在到达时提示用）。 */
    targets() {
      return (state()?.rider?.active || []).map((order) => ({ order, locationId: riderOrderTarget(order), shop: riderShop(order.shopId) }));
    },
  };
}
