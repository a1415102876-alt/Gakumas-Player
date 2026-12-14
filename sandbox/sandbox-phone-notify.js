import { PHONE_IDOL_PROFILES } from './sandbox-phone.js?v=20261208-phone-notify-v1';
import { stickerPreview } from './sandbox-stickers.js?v=20261210-sticker-limit';

// 小手机收到新消息时在页面顶部弹出的横幅通知。
// 队列逻辑是纯函数，方便在 node 里测试；DOM 部分只在浏览器里挂载。

export const PHONE_NOTIFY_DURATION_MS = 4600;
export const PHONE_NOTIFY_QUEUED_DURATION_MS = 3000;
export const PHONE_NOTIFY_PREVIEW_CHARS = 42;
export const PHONE_NOTIFY_MAX_QUEUE = 4;

/** 截断成横幅里的一行预览。按字符（而不是 UTF-16 单元）截，避免切坏表情。 */
export function phoneNotifyPreview(text, max = PHONE_NOTIFY_PREVIEW_CHARS) {
  const flat = stickerPreview(text);
  const chars = Array.from(flat);
  if (chars.length <= max) return flat;
  return `${chars.slice(0, Math.max(1, max - 1)).join('')}…`;
}

/**
 * 横幅队列：同一个发信人的消息合并成一条（计数 + 最新预览），
 * 不同发信人排队，一次只显示一条；超过上限时把最早排队的几条并成「还有 N 条」。
 */
export function createPhoneNotifyQueue({ maxQueue = PHONE_NOTIFY_MAX_QUEUE } = {}) {
  let current = null;
  let queue = [];
  let seq = 0;

  function makeItem({ idol, text, time = '', app = '' }) {
    seq += 1;
    return { id: seq, idol, app: app || 'LINE', text: String(text || ''), preview: phoneNotifyPreview(text), time: String(time || ''), count: 1, extra: 0 };
  }

  function mergeInto(item, { text, time = '' }) {
    item.count += 1;
    item.text = String(text || '');
    item.preview = phoneNotifyPreview(text);
    if (time) item.time = String(time);
    return item;
  }

  return {
    /** 放进一条新消息。返回 { item, shown }：shown 为 true 表示它就是当前正在显示的那条（新弹出或被合并刷新）。 */
    push(message) {
      const idol = String(message?.idol || '').trim();
      const text = String(message?.text || '').trim();
      if (!idol || !text) return { item: null, shown: false };
      const payload = { idol, text, time: message?.time, app: String(message?.app || '') };
      if (current && current.idol === idol) return { item: mergeInto(current, payload), shown: true };
      const waiting = queue.find((item) => item.idol === idol);
      if (waiting) return { item: mergeInto(waiting, payload), shown: false };
      const item = makeItem(payload);
      if (!current) {
        current = item;
        return { item, shown: true };
      }
      queue.push(item);
      if (queue.length > maxQueue) {
        // 太多人同时来信：最早排队的那条吸收掉多出来的，横幅上写「还有 N 条」。
        const [oldest, ...rest] = queue;
        const overflow = rest.splice(0, queue.length - maxQueue);
        const absorbed = overflow.reduce((sum, entry) => sum + entry.count + entry.extra, 0);
        queue = [{ ...oldest, extra: oldest.extra + absorbed }, ...rest];
      }
      return { item, shown: false };
    },
    /** 收起当前横幅，取出下一条（跳过 skip(item) 为 true 的）。返回新的当前项或 null。 */
    next(skip = null) {
      current = null;
      while (queue.length) {
        const item = queue.shift();
        if (typeof skip === 'function' && skip(item)) continue;
        current = item;
        break;
      }
      return current;
    },
    /** 丢掉某个发信人的排队消息（用户已经打开了那条对话）。 */
    drop(idol) {
      queue = queue.filter((item) => item.idol !== idol);
    },
    clear() {
      current = null;
      queue = [];
    },
    get current() { return current; },
    get pending() { return queue.length; },
    snapshot() { return { current: current ? { ...current } : null, queue: queue.map((item) => ({ ...item })) }; },
  };
}

function escapeNotifyText(value) {
  return String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

export function phoneNotifyAvatarHtml(name) {
  const key = String(name || '').trim();
  const profile = PHONE_IDOL_PROFILES[key];
  const color = profile?.color || '#06c755';
  if (profile?.avatar) {
    return `<span class="sandbox-phone-notify-avatar" style="background:${color}"><img src="${profile.avatar}" alt="" loading="lazy"></span>`;
  }
  const initial = Array.from(key || '?')[0] || '?';
  return `<span class="sandbox-phone-notify-avatar is-monogram" style="background:${color}">${escapeNotifyText(initial)}</span>`;
}

/** 横幅内部 HTML（发信人、时间、预览、计数）。 */
export function renderPhoneNotifyHtml(item) {
  if (!item) return '';
  const more = item.count > 1 ? `<em class="sandbox-phone-notify-count">${Math.min(99, item.count)} 条新消息</em>` : '';
  const extra = item.extra > 0 ? `<small class="sandbox-phone-notify-extra">还有 ${Math.min(99, item.extra)} 条来自其他人的消息</small>` : '';
  return `${phoneNotifyAvatarHtml(item.idol)}
    <span class="sandbox-phone-notify-main">
      <span class="sandbox-phone-notify-top"><span class="sandbox-phone-notify-app">${escapeNotifyText(item.app || 'LINE')}</span><strong>${escapeNotifyText(item.idol)}</strong>${more}${item.time ? `<time>${escapeNotifyText(item.time)}</time>` : ''}</span>
      <span class="sandbox-phone-notify-text">${escapeNotifyText(item.preview)}</span>
      ${extra}
    </span>`;
}

/**
 * 挂载横幅。container 是放横幅的容器（沙盒主框）。
 * isSuppressed(idol) 为 true 时不弹（手机正停在这条对话）；onOpen(idol) 处理点击。
 */
export function mountPhoneNotifier({
  container,
  isSuppressed = () => false,
  onOpen = null,
  durationMs = PHONE_NOTIFY_DURATION_MS,
  queuedDurationMs = PHONE_NOTIFY_QUEUED_DURATION_MS,
  doc = typeof document !== 'undefined' ? document : null,
} = {}) {
  if (!container || !doc) return { notify() { return false; }, dismiss() {}, drop() {}, clear() {}, get element() { return null; } };
  const queue = createPhoneNotifyQueue();
  const el = doc.createElement('div');
  el.className = 'sandbox-phone-notify';
  el.id = 'sandboxPhoneNotify';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  el.innerHTML = `<button type="button" class="sandbox-phone-notify-card" data-phone-notify-open aria-label="打开这条消息"></button>
    <button type="button" class="sandbox-phone-notify-close" data-phone-notify-close aria-label="关闭通知">×</button>`;
  container.appendChild(el);
  const card = el.querySelector('[data-phone-notify-open]');
  let timer = null;
  let leaveTimer = null;
  let remaining = durationMs;
  let startedAt = 0;
  let paused = false;
  let drag = null;
  let suppressClick = false;

  function stopTimer() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function startTimer(ms) {
    stopTimer();
    remaining = ms;
    startedAt = Date.now();
    if (!paused) timer = setTimeout(() => hide('timeout'), ms);
  }

  function render(item, { fresh = false } = {}) {
    card.innerHTML = renderPhoneNotifyHtml(item);
    card.setAttribute('aria-label', item.app && item.app !== 'LINE' ? `${item.idol}：${item.preview}。点击查看` : `${item.idol} 发来 LINE：${item.preview}。点击打开对话`);
    el.dataset.idol = item.idol;
    el.style.transform = '';
    el.style.opacity = '';
    el.hidden = false;
    if (fresh) {
      el.classList.remove('is-entering');
      void el.offsetWidth;
      el.classList.add('is-entering');
    } else {
      el.classList.remove('is-bump');
      void el.offsetWidth;
      el.classList.add('is-bump');
    }
    startTimer(queue.pending ? queuedDurationMs : durationMs);
  }

  let leaving = false;

  /** 显示队列里的当前项；它已被压下（正在看那条对话）就往后找。没有就藏起来。 */
  function showCurrent({ fresh = true } = {}) {
    let item = queue.current;
    if (item && isSuppressed(item.idol)) item = queue.next((entry) => isSuppressed(entry.idol));
    if (item) render(item, { fresh });
    else {
      el.hidden = true;
      delete el.dataset.idol;
    }
  }

  function hide(reason = 'dismiss', direction = 'up') {
    stopTimer();
    if (el.hidden || leaving) return;
    el.dataset.lastClose = reason;
    // 立刻换到下一条：收起动画期间来的新消息会排在它后面，不会丢。
    queue.next((entry) => isSuppressed(entry.idol));
    leaving = true;
    el.classList.remove('is-entering', 'is-bump');
    el.classList.add('is-leaving');
    el.dataset.leave = direction;
    leaveTimer = setTimeout(() => {
      leaveTimer = null;
      leaving = false;
      el.classList.remove('is-leaving');
      el.style.transform = '';
      el.style.opacity = '';
      showCurrent();
    }, 220);
  }

  function notify({ idol, text, time = '', app = '' } = {}) {
    const name = String(idol || '').trim();
    if (!name || !String(text || '').trim()) return false;
    if (isSuppressed(name)) return false;
    const { item, shown } = queue.push({ idol: name, text, time, app });
    if (!item) return false;
    if (shown && !leaving) render(item, { fresh: el.hidden });
    return true;
  }

  card.addEventListener('click', () => {
    if (suppressClick) { suppressClick = false; return; }
    const item = queue.current;
    if (!item || leaving) return;
    stopTimer();
    el.hidden = true;
    paused = false;
    if (typeof onOpen === 'function') onOpen(item.idol, item);
    queue.drop(item.idol);
    queue.next((entry) => isSuppressed(entry.idol));
    showCurrent();
  });

  el.querySelector('[data-phone-notify-close]').addEventListener('click', (event) => {
    event.stopPropagation();
    hide('close');
  });

  function pause() {
    if (paused || !timer) { paused = true; return; }
    paused = true;
    stopTimer();
    remaining = Math.max(800, remaining - (Date.now() - startedAt));
  }

  function resume() {
    if (!paused) return;
    paused = false;
    if (queue.current && !el.hidden && !leaving) startTimer(remaining);
  }

  el.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') pause(); });
  el.addEventListener('pointerleave', (event) => { if (event.pointerType === 'mouse') resume(); });
  el.addEventListener('focusin', pause);
  el.addEventListener('focusout', resume);

  // 划走：向上或左右拖动超过阈值就收起。
  card.addEventListener('pointerdown', (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    drag = { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
    pause();
  });
  card.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = Math.min(0, event.clientY - drag.y);
    if (!drag.moved && Math.hypot(dx, dy) > 6) {
      drag.moved = true;
      try { card.setPointerCapture(event.pointerId); } catch { /* 合成事件没有捕获 */ }
    }
    if (!drag.moved) return;
    el.style.transform = `translate(calc(-50% + ${dx}px), ${dy}px)`;
    el.style.opacity = String(Math.max(0.2, 1 - (Math.abs(dx) + Math.abs(dy)) / 220));
  });
  function endDrag(event) {
    if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.id)) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const moved = drag.moved;
    drag = null;
    if (moved) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
      if (dy < -28 || Math.abs(dx) > 70) {
        paused = false;
        hide('swipe', dy < -28 && Math.abs(dy) >= Math.abs(dx) ? 'up' : (dx < 0 ? 'left' : 'right'));
        return;
      }
      el.style.transform = '';
      el.style.opacity = '';
    }
    resume();
  }
  card.addEventListener('pointerup', endDrag);
  card.addEventListener('pointercancel', endDrag);

  return {
    notify,
    dismiss: () => hide('dismiss'),
    /** 用户已经在看某条对话：丢掉它的排队消息，正在显示的话就收起。 */
    drop(idol) {
      queue.drop(idol);
      if (queue.current?.idol === idol && !el.hidden && !leaving) hide('opened');
    },
    clear() {
      stopTimer();
      if (leaveTimer) clearTimeout(leaveTimer);
      leaveTimer = null;
      leaving = false;
      queue.clear();
      el.classList.remove('is-leaving', 'is-entering', 'is-bump');
      el.hidden = true;
    },
    get element() { return el; },
    get state() { return queue.snapshot(); },
  };
}
