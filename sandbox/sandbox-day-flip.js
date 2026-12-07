/**
 * 换日转场：桌上的撕页日历。旧的一页往上翻过去，露出新日期的那一页，页上写着当天的日程。
 *
 * dayFlipPage() 是纯函数（日期、星期、当天活动、倒计时），测试直接用；
 * createDayFlip() 管 DOM 和动画。动画用 Web Animations，可以随时打断：
 * 点一下跳过；连续换日时直接从当前显示的那页接着翻，不会叠出好几层。
 * 系统设置了「减少动态效果」时，不翻页，旧页淡出、新页淡入。
 */
import {
  CALENDAR_MONTH, PRODUCE_STAGE, STAGE_MILESTONES, isRestDay, milestoneOnDay,
} from './sandbox-calendar.js?v=20261202-live-remote';
import { NIGHT_SLOT, SANDBOX_SLOTS } from './sandbox-slots.js?v=20261125-calendar-v1';

const WEEKDAY_ZH = Object.freeze(['日', '一', '二', '三', '四', '五', '六']);
const WEEKDAY_EN = Object.freeze(['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']);
const MONTH_EN = Object.freeze(['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER']);

/** 找一个和日历月份星期对得上的年份（4 月 1 日是星期二 → 2025 年），只用来让跨月的日期和星期算对。 */
const BASE_YEAR = (() => {
  for (let year = 2025; year < 2053; year += 1) {
    if (new Date(year, CALENDAR_MONTH.month - 1, 1).getDay() === CALENDAR_MONTH.firstWeekday) return year;
  }
  return 2025;
})();

function int(value, fallback = 1) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

function text(value, max = 60) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** 第 day 日对应的日历日期。超出 4 月也接着往下数。 */
export function dayFlipDate(day) {
  const value = Math.max(1, int(day));
  const date = new Date(BASE_YEAR, CALENDAR_MONTH.month - 1, CALENDAR_MONTH.startDate + value - 1);
  const weekday = date.getDay();
  return {
    day: value,
    month: date.getMonth() + 1,
    monthName: MONTH_EN[date.getMonth()],
    date: date.getDate(),
    weekday,
    weekdayLabel: `星期${WEEKDAY_ZH[weekday]}`,
    weekdayShort: WEEKDAY_ZH[weekday],
    weekdayEn: WEEKDAY_EN[weekday],
    /** 和日历面板一样的写法：4月10日（四） */
    label: `${date.getMonth() + 1}月${date.getDate()}日（${WEEKDAY_ZH[weekday]}）`,
  };
}

function slotLabel(index) {
  return (SANDBOX_SLOTS[index] || (index === SANDBOX_SLOTS.length ? NIGHT_SLOT : null))?.label || '';
}

function shortIdol(idolId) {
  const name = text(idolId, 20);
  return name === '藤田琴音' ? '琴音' : name || '担当';
}

/** 下一个还没到的固定日程（不含今天）。 */
function nextMilestoneAfter(day) {
  return STAGE_MILESTONES.filter((item) => item.day > day).sort((a, b) => a.day - b.day)[0] || null;
}

/**
 * 翻到第 day 日那一页要写的东西。
 * condition：今日状况（sandbox-incidents 的 conditionView / conditionOnDay），有就附在活动下面。
 */
export function dayFlipPage(state = {}, day = state.day, { condition = null } = {}) {
  const when = dayFlipDate(day);
  const value = when.day;
  const idol = shortIdol(state.idolId);
  const milestone = milestoneOnDay(value);
  const stageLength = PRODUCE_STAGE.length;
  let activity;
  if (milestone) {
    activity = {
      kind: milestone.id,
      tag: '今日日程',
      title: milestone.label,
      detail: [slotLabel(milestone.slotIndex), milestone.hint].filter(Boolean).join(' · '),
    };
  } else if (isRestDay(value)) {
    activity = {
      kind: 'rest',
      tag: '休息日',
      title: '休养日',
      detail: `没有课程和训练，和${idol}一起休养、约会`,
    };
  } else if (value > stageLength) {
    activity = {
      kind: 'free',
      tag: '今日',
      title: '自由安排',
      detail: `${PRODUCE_STAGE.label}已经结束，今天想做什么都可以`,
    };
  } else {
    activity = {
      kind: 'normal',
      tag: '今日',
      title: '日常育成',
      detail: '自由安排课程、训练、委托和外出',
    };
  }
  const next = value <= stageLength ? nextMilestoneAfter(value) : null;
  let countdown = '';
  if (next) countdown = `距${next.short}还有 ${next.day - value} 天`;
  else if (milestone?.id === 'debut') countdown = '就是今天！';
  const stage = value <= stageLength ? `${PRODUCE_STAGE.label} · 第 ${value} 日 / ${stageLength} 日` : `第 ${value} 日`;
  const cond = condition && condition.title
    ? { icon: text(condition.icon, 4), title: text(condition.title, 40) }
    : null;
  return {
    ...when,
    activity,
    countdown,
    stage,
    condition: cond,
    ariaLabel: `第 ${value} 日，${when.month}月${when.date}日，${when.weekdayLabel}。${activity.tag}：${activity.title}。${activity.detail}${cond ? `。今日状况：${cond.title}` : ''}`,
  };
}

// ---------- DOM ----------

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function pageMarkup(page, role) {
  const tone = page.weekday === 0 ? ' is-sun' : page.weekday === 6 ? ' is-sat' : '';
  const condition = page.condition
    ? `<p class="gk-dayflip-cond"><span aria-hidden="true">${escapeHtml(page.condition.icon)}</span>${escapeHtml(page.condition.title)}</p>`
    : '';
  return `<article class="gk-dayflip-page is-${role}${tone} is-${escapeHtml(page.activity.kind)}" data-day="${page.day}">
    <header class="gk-dayflip-head"><span>${escapeHtml(page.monthName)}</span><b>${page.month}月</b><em>DAY ${page.day}</em></header>
    <div class="gk-dayflip-date"><strong>${page.date}</strong><span>${escapeHtml(page.weekdayLabel)}<small>${escapeHtml(page.weekdayEn)}</small></span></div>
    <section class="gk-dayflip-plan">
      <small>${escapeHtml(page.activity.tag)}</small>
      <h4>${escapeHtml(page.activity.title)}</h4>
      <p>${escapeHtml(page.activity.detail)}</p>
      ${condition}
    </section>
    <footer class="gk-dayflip-foot"><span>${escapeHtml(page.stage)}</span>${page.countdown ? `<b>${escapeHtml(page.countdown)}</b>` : ''}</footer>
  </article>`;
}

const TIMING = Object.freeze({ hold: 380, flip: 820, show: 1500, out: 320 });
const EASE_FLIP = 'cubic-bezier(.45, .05, .35, 1)';

function prefersReducedMotion() {
  try { return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches); } catch { return false; }
}

/**
 * 在 host 里放一个翻页日历层。
 * play(fromPage, toPage) 返回一个 Promise，转场结束（或被跳过/打断）时 resolve。
 */
export function createDayFlip(host) {
  const doc = host?.ownerDocument || globalThis.document;
  if (!host || !doc) return { play: async () => {}, skip() {}, get active() { return false; } };
  const root = doc.createElement('div');
  root.className = 'gk-dayflip';
  root.hidden = true;
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  root.innerHTML = `<div class="gk-dayflip-pad">
      <div class="gk-dayflip-stack" aria-hidden="true"></div>
      <div class="gk-dayflip-sheets"></div>
      <div class="gk-dayflip-binding" aria-hidden="true">${'<span></span>'.repeat(6)}</div>
    </div>
    <small class="gk-dayflip-skip">轻点跳过</small>`;
  host.appendChild(root);
  const sheets = root.querySelector('.gk-dayflip-sheets');

  let token = 0;
  let animations = [];
  let finish = null;
  let currentPage = null;

  function stopAnimations() {
    for (const animation of animations) {
      try { animation.cancel(); } catch { /* 已经结束 */ }
    }
    animations = [];
  }

  function close(id) {
    if (id !== token) return;
    stopAnimations();
    root.hidden = true;
    root.classList.remove('is-reduced');
    sheets.innerHTML = '';
    currentPage = null;
    const done = finish;
    finish = null;
    done?.();
  }

  function run(element, keyframes, options) {
    if (typeof element?.animate !== 'function') return Promise.resolve();
    const animation = element.animate(keyframes, { fill: 'both', ...options });
    animations.push(animation);
    return animation.finished.catch(() => {});
  }

  const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

  async function play(fromPage, toPage) {
    if (!toPage) return;
    // 上一次还没放完：从屏幕上那一页接着翻，把上一次的 Promise 一起收尾。
    const previousFinish = finish;
    const startPage = root.hidden ? fromPage : (currentPage || fromPage);
    token += 1;
    const id = token;
    stopAnimations();
    finish = null;
    previousFinish?.();
    const reduced = prefersReducedMotion();
    currentPage = toPage;
    root.classList.toggle('is-reduced', reduced);
    root.setAttribute('aria-label', toPage.ariaLabel);
    sheets.innerHTML = pageMarkup(toPage, 'new') + (startPage ? pageMarkup(startPage, 'old') : '');
    const oldSheet = sheets.querySelector('.is-old');
    const newSheet = sheets.querySelector('.is-new');
    const shade = doc.createElement('i');
    shade.className = 'gk-dayflip-shade';
    newSheet.appendChild(shade);
    root.hidden = false;
    const promise = new Promise((resolve) => { finish = resolve; });
    const alive = () => id === token;

    await run(root, [{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 200 : 240, easing: 'ease-out' });
    if (!alive()) return promise;
    if (oldSheet) {
      await wait(reduced ? 260 : TIMING.hold);
      if (!alive()) return promise;
      if (reduced) {
        run(newSheet, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
        await run(oldSheet, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-in-out' });
      } else {
        run(shade, [{ opacity: 0.55 }, { opacity: 0.35, offset: 0.5 }, { opacity: 0 }], { duration: TIMING.flip, easing: 'ease-out' });
        await run(oldSheet, [
          { transform: 'perspective(1100px) rotateX(0deg)', filter: 'brightness(1)', opacity: 1 },
          { transform: 'perspective(1100px) rotateX(80deg)', filter: 'brightness(.86)', opacity: 1, offset: 0.5 },
          { transform: 'perspective(1100px) rotateX(172deg) translateY(-6px)', filter: 'brightness(.7)', opacity: 0 },
        ], { duration: TIMING.flip, easing: EASE_FLIP });
      }
      if (!alive()) return promise;
      oldSheet.remove();
    }
    run(newSheet.querySelector('.gk-dayflip-plan'), reduced
      ? [{ opacity: 0.4 }, { opacity: 1 }]
      : [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'ease-out' });
    await wait(TIMING.show);
    if (!alive()) return promise;
    await run(root, [{ opacity: 1 }, { opacity: 0 }], { duration: TIMING.out, easing: 'ease-in' });
    close(id);
    return promise;
  }

  function skip() {
    if (!root.hidden) close(token);
  }

  root.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    skip();
  });
  doc.addEventListener('keydown', (event) => {
    if (!root.hidden && (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ')) skip();
  });

  return {
    play,
    skip,
    get active() { return !root.hidden; },
    element: root,
  };
}
