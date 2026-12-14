import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  PHONE_NOTIFY_DURATION_MS,
  PHONE_NOTIFY_QUEUED_DURATION_MS,
  createPhoneNotifyQueue,
  mountPhoneNotifier,
  phoneNotifyPreview,
  renderPhoneNotifyHtml,
} from '../sandbox/sandbox-phone-notify.js';

// ---------- 极简 DOM 替身：只实现横幅用到的那几样 ----------
class FakeClassList {
  constructor() { this.set = new Set(); }
  add(...names) { names.forEach((n) => this.set.add(n)); }
  remove(...names) { names.forEach((n) => this.set.delete(n)); }
  contains(name) { return this.set.has(name); }
  toggle(name, force) { const on = force ?? !this.set.has(name); if (on) this.set.add(name); else this.set.delete(name); return on; }
}

class FakeElement {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.classList = new FakeClassList();
    this.listeners = {};
    this.hidden = false;
    this._html = '';
    this.offsetWidth = 100;
  }
  set className(v) { this.classList = new FakeClassList(); String(v).split(/\s+/).filter(Boolean).forEach((n) => this.classList.add(n)); }
  get className() { return [...this.classList.set].join(' '); }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k] ?? null; }
  appendChild(child) { this.children.push(child); child.parentNode = this; return child; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatch(type, init = {}) {
    const event = { type, target: this, stopPropagation() {}, preventDefault() {}, ...init };
    (this.listeners[type] || []).forEach((fn) => fn(event));
  }
  setPointerCapture() {}
  set innerHTML(html) {
    this._html = String(html);
    // 横幅外壳：两个按钮，按 data 属性找得到即可。
    if (/data-phone-notify-open/.test(html) && /data-phone-notify-close/.test(html)) {
      const open = new FakeElement('button');
      open.attributes['data-phone-notify-open'] = '';
      const close = new FakeElement('button');
      close.attributes['data-phone-notify-close'] = '';
      this.children = [open, close];
    }
  }
  get innerHTML() { return this._html; }
  querySelector(selector) {
    const attr = selector.match(/^\[([\w-]+)\]$/)?.[1];
    return this.children.find((child) => attr && attr in child.attributes) || null;
  }
}

function fakeDoc() {
  return { createElement: (tag) => new FakeElement(tag) };
}

function mountForTest(options = {}) {
  const container = new FakeElement('main');
  const opened = [];
  const notifier = mountPhoneNotifier({
    container,
    doc: fakeDoc(),
    onOpen: (idol) => opened.push(idol),
    ...options,
  });
  const el = notifier.element;
  return {
    notifier,
    el,
    card: el.querySelector('[data-phone-notify-open]'),
    close: el.querySelector('[data-phone-notify-close]'),
    opened,
    container,
  };
}

// ---------- 纯逻辑 ----------

test('横幅预览会压成一行并按字符截断，不切坏表情', () => {
  assert.equal(phoneNotifyPreview('  今天\n辛苦了  '), '今天 辛苦了');
  const long = '制作人'.repeat(30);
  const preview = phoneNotifyPreview(long, 10);
  assert.equal(Array.from(preview).length, 10);
  assert.ok(preview.endsWith('…'));
  const emoji = phoneNotifyPreview('😀😀😀😀😀😀', 4);
  assert.equal(emoji, '😀😀😀…');
});

test('同一个人的连续消息合并计数，不同的人排队，一次只显示一条', () => {
  const queue = createPhoneNotifyQueue();
  const first = queue.push({ idol: '藤田琴音', text: '早上好', time: '08:00' });
  assert.equal(first.shown, true);
  const merged = queue.push({ idol: '藤田琴音', text: '今天也加油哦', time: '08:01' });
  assert.equal(merged.shown, true);
  assert.equal(queue.current.count, 2);
  assert.equal(queue.current.preview, '今天也加油哦');
  assert.equal(queue.current.time, '08:01');

  const other = queue.push({ idol: '花海咲季', text: '训练别迟到' });
  assert.equal(other.shown, false);
  queue.push({ idol: '花海咲季', text: '我已经到了' });
  assert.equal(queue.pending, 1);
  assert.equal(queue.snapshot().queue[0].count, 2);

  assert.equal(queue.next().idol, '花海咲季');
  assert.equal(queue.next(), null);
});

test('排队太多时把最早的那条并成「还有 N 条」，队列长度有上限', () => {
  const queue = createPhoneNotifyQueue({ maxQueue: 2 });
  queue.push({ idol: '藤田琴音', text: 'a' });
  queue.push({ idol: '花海咲季', text: 'b' });
  queue.push({ idol: '月村手毬', text: 'c' });
  queue.push({ idol: '有村麻央', text: 'd' });
  queue.push({ idol: '花海佑芽', text: 'e' });
  const { queue: waiting } = queue.snapshot();
  assert.equal(waiting.length, 2);
  assert.equal(waiting[0].idol, '花海咲季');
  assert.equal(waiting[0].extra, 2);
  assert.match(renderPhoneNotifyHtml(waiting[0]), /还有 2 条来自其他人的消息/);
});

test('next 会跳过被压下的发信人，drop 丢掉某人的排队消息，空内容不入队', () => {
  const queue = createPhoneNotifyQueue();
  assert.equal(queue.push({ idol: '藤田琴音', text: '   ' }).item, null);
  assert.equal(queue.push({ idol: '', text: 'x' }).item, null);
  queue.push({ idol: '藤田琴音', text: 'a' });
  queue.push({ idol: '花海咲季', text: 'b' });
  queue.push({ idol: '月村手毬', text: 'c' });
  queue.drop('月村手毬');
  assert.equal(queue.pending, 1);
  assert.equal(queue.next((item) => item.idol === '花海咲季'), null);
});

test('横幅 HTML 转义发信人和内容，显示头像、时间和条数', () => {
  const html = renderPhoneNotifyHtml({ idol: '藤田琴音', preview: '<b>嗨</b>', time: '21:30', count: 3, extra: 0 });
  assert.match(html, /kotone\.webp/);
  assert.match(html, /&lt;b&gt;嗨&lt;\/b&gt;/);
  assert.match(html, /21:30/);
  assert.match(html, /3 条新消息/);
  const mono = renderPhoneNotifyHtml({ idol: '<x>', preview: 'hi', time: '', count: 1, extra: 0 });
  assert.match(mono, /is-monogram/);
  assert.doesNotMatch(mono, /<x>/);
  assert.doesNotMatch(mono, /<time>/);
});

// ---------- 挂载后的行为（用假计时器） ----------

test('新消息弹出横幅，几秒后自动收起', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { notifier, el, container } = mountForTest();
  assert.equal(container.children[0], el);
  assert.equal(el.hidden, true);
  assert.equal(notifier.notify({ idol: '藤田琴音', text: '晚安，制作人', time: '21:30' }), true);
  assert.equal(el.hidden, false);
  assert.ok(el.classList.contains('is-entering'));
  assert.equal(el.dataset.idol, '藤田琴音');
  t.mock.timers.tick(PHONE_NOTIFY_DURATION_MS - 10);
  assert.equal(el.hidden, false);
  t.mock.timers.tick(10);
  assert.ok(el.classList.contains('is-leaving'));
  assert.equal(el.dataset.lastClose, 'timeout');
  t.mock.timers.tick(220);
  assert.equal(el.hidden, true);
  assert.equal(notifier.state.current, null);
});

test('短时间多条：同人合并刷新，不同人依次显示，排队时显示得更短', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { notifier, el, card } = mountForTest();
  notifier.notify({ idol: '藤田琴音', text: '第一条' });
  notifier.notify({ idol: '藤田琴音', text: '第二条' });
  assert.match(card.innerHTML, /2 条新消息/);
  assert.match(card.innerHTML, /第二条/);
  notifier.notify({ idol: '花海咲季', text: '咲季来信' });
  // 还是琴音那条在显示
  assert.equal(el.dataset.idol, '藤田琴音');
  t.mock.timers.tick(PHONE_NOTIFY_DURATION_MS);
  t.mock.timers.tick(220);
  assert.equal(el.dataset.idol, '花海咲季');
  assert.equal(el.hidden, false);
  t.mock.timers.tick(PHONE_NOTIFY_DURATION_MS);
  t.mock.timers.tick(220);
  assert.equal(el.hidden, true);

  // 有排队时当前这条只停留较短时间
  notifier.notify({ idol: '月村手毬', text: 'a' });
  notifier.notify({ idol: '有村麻央', text: 'b' });
  notifier.notify({ idol: '月村手毬', text: 'c' }); // 刷新当前项，重新计时
  t.mock.timers.tick(PHONE_NOTIFY_QUEUED_DURATION_MS);
  t.mock.timers.tick(220);
  assert.equal(el.dataset.idol, '有村麻央');
});

test('收起动画期间到达的新消息不会丢', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { notifier, el, close } = mountForTest();
  notifier.notify({ idol: '藤田琴音', text: '一' });
  close.dispatch('click');
  assert.ok(el.classList.contains('is-leaving'));
  assert.equal(el.dataset.lastClose, 'close');
  notifier.notify({ idol: '藤田琴音', text: '二' });
  t.mock.timers.tick(220);
  assert.equal(el.hidden, false);
  assert.match(el.querySelector('[data-phone-notify-open]').innerHTML, /二/);
});

test('点击横幅打开那条对话；手机正停在该对话时不弹，也会跳过排队里的', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let viewing = '';
  const { notifier, el, card, opened } = mountForTest({ isSuppressed: (idol) => idol === viewing });
  notifier.notify({ idol: '藤田琴音', text: '在吗' });
  notifier.notify({ idol: '花海咲季', text: '咲季' });
  card.dispatch('click');
  assert.deepEqual(opened, ['藤田琴音']);
  // 打开后轮到咲季的横幅
  assert.equal(el.hidden, false);
  assert.equal(el.dataset.idol, '花海咲季');

  viewing = '花海咲季';
  notifier.drop('花海咲季');
  t.mock.timers.tick(220);
  assert.equal(el.hidden, true);
  assert.equal(notifier.notify({ idol: '花海咲季', text: '正在看这条对话' }), false);
  assert.equal(el.hidden, true);
  assert.equal(notifier.notify({ idol: '月村手毬', text: '别的对话照常弹' }), true);
  assert.equal(el.hidden, false);
});

test('上划或横向划走会收起横幅，轻微拖动不会误关也不会误开', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { notifier, el, card, opened } = mountForTest();
  notifier.notify({ idol: '藤田琴音', text: '划我' });
  card.dispatch('pointerdown', { clientX: 100, clientY: 50, pointerId: 1, button: 0, pointerType: 'touch' });
  card.dispatch('pointermove', { clientX: 104, clientY: 40, pointerId: 1 });
  card.dispatch('pointerup', { clientX: 104, clientY: 40, pointerId: 1 });
  card.dispatch('click');
  assert.equal(el.classList.contains('is-leaving'), false, '轻微拖动不应收起');
  assert.deepEqual(opened, [], '拖动后的 click 不应打开');
  card.dispatch('pointerdown', { clientX: 100, clientY: 50, pointerId: 2, button: 0, pointerType: 'touch' });
  card.dispatch('pointermove', { clientX: 100, clientY: 10, pointerId: 2 });
  card.dispatch('pointerup', { clientX: 100, clientY: 10, pointerId: 2 });
  assert.ok(el.classList.contains('is-leaving'));
  assert.equal(el.dataset.lastClose, 'swipe');
  assert.equal(el.dataset.leave, 'up');
  t.mock.timers.tick(220);
  assert.equal(el.hidden, true);

  notifier.notify({ idol: '花海咲季', text: '往右划' });
  card.dispatch('pointerdown', { clientX: 100, clientY: 50, pointerId: 3, button: 0, pointerType: 'touch' });
  card.dispatch('pointermove', { clientX: 200, clientY: 52, pointerId: 3 });
  card.dispatch('pointerup', { clientX: 200, clientY: 52, pointerId: 3 });
  assert.equal(el.dataset.leave, 'right');
});

test('鼠标悬停时暂停自动收起，移开后继续计时', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { notifier, el } = mountForTest();
  notifier.notify({ idol: '藤田琴音', text: '慢慢看' });
  t.mock.timers.tick(2000);
  el.dispatch('pointerenter', { pointerType: 'mouse' });
  t.mock.timers.tick(PHONE_NOTIFY_DURATION_MS * 2);
  assert.equal(el.classList.contains('is-leaving'), false);
  el.dispatch('pointerleave', { pointerType: 'mouse' });
  t.mock.timers.tick(PHONE_NOTIFY_DURATION_MS - 2000);
  assert.ok(el.classList.contains('is-leaving'));
});

test('没有容器或 document 时返回空操作，不抛错', () => {
  const notifier = mountPhoneNotifier({ container: null, doc: null });
  assert.equal(notifier.notify({ idol: '藤田琴音', text: 'x' }), false);
  assert.doesNotThrow(() => { notifier.dismiss(); notifier.drop('x'); notifier.clear(); });
});

test('沙盒主页把三个来信入口都接到横幅上，点击跳到对话', async () => {
  const home = await readFile(new URL('../sandbox/sandbox-home.js', import.meta.url), 'utf8');
  const phone = await readFile(new URL('../sandbox/sandbox-phone.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../sandbox-home.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../sandbox-home.css', import.meta.url), 'utf8');
  assert.match(home, /import \{ mountPhoneNotifier \} from '\.\/sandbox-phone-notify\.js\?v=/);
  // pushLineMessage 与夜间 deliverDuePhone 都会弹横幅
  const pushFn = home.slice(home.indexOf('function pushLineMessage'), home.indexOf('function writeBookendScene'));
  assert.match(pushFn, /notifyPhoneLine\(/);
  const deliverFn = home.slice(home.indexOf('function deliverDuePhone'), home.indexOf('let nightlyActivityRequest'));
  assert.match(deliverFn, /notifyPhoneLine\(/);
  // 手机里异步回来的回复/邀请结果
  assert.match(home, /onIncomingMessage: \(\{ idol, text \}\) =>/);
  assert.match(phone, /announceIncoming\(targetIdol/);
  assert.match(home, /isSuppressed: \(idol\) => Boolean\(sandboxPhone\?\.isViewingThread\?\.\(idol\)\)/);
  assert.match(home, /sandboxPhone\.openThread\(idol\)/);
  assert.match(phone, /return \{ open, close, refresh, openThread, isViewingThread \};/);
  // 主页和横幅模块引用同一个版本的手机模块，避免同一模块被加载两遍
  const homePhoneVersion = home.match(/from '\.\/sandbox-phone\.js\?v=([^']+)'/)?.[1];
  const notify = await readFile(new URL('../sandbox/sandbox-phone-notify.js', import.meta.url), 'utf8');
  assert.equal(notify.match(/from '\.\/sandbox-phone\.js\?v=([^']+)'/)?.[1], homePhoneVersion);
  assert.match(html, /sandbox-home\.js\?v=20261208-phone-notify-v1/);
  assert.match(css, /\.sandbox-phone-notify \{[\s\S]*?z-index: 120/);
});
