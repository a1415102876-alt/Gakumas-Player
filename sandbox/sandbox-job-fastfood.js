/**
 * 初星兼职 · 快餐店员工：星汉堡柜台 60 秒出餐小游戏。
 *
 * 柜台后视角：顾客（黑色剪影）在柜台对面排队，偶尔有偶像（Q 版立绘）来光顾。
 * 按 Q / W / E / R（或点料理台）照着点单装盘，装齐自动出餐。
 *
 * startFastfoodShift({ onFinish(result), onQuit() }) 打开全屏小游戏；
 * 结算时 onFinish 收到 { jobId, wage, tips, earned, orders, maxCombo, mistakes, accuracy, rank, vipEncounters }。
 */

const ASSET = './ui/jobs/fastfood/';
const SD = './ui/loading-sd/';

export const FASTFOOD_DURATION = 60;
export const FASTFOOD_RUSH_AT = 15;
export const FASTFOOD_WAGE = 200;
export const FASTFOOD_MISTAKE_PENALTY = 3;

export const FASTFOOD_ITEMS = Object.freeze({
  Q: { key: 'Q', name: '星光汉堡', tone: '#f59e0b', soft: '#fef3c7', ink: '#92400e', edge: '#b45309' },
  W: { key: 'W', name: '金黄薯条', tone: '#ef4444', soft: '#fee2e2', ink: '#991b1b', edge: '#b91c1c' },
  E: { key: 'E', name: '炸鸡块', tone: '#ea8a1a', soft: '#ffedd5', ink: '#9a3412', edge: '#c2410c' },
  R: { key: 'R', name: '冰可乐', tone: '#0ea5e9', soft: '#e0f2fe', ink: '#075985', edge: '#0369a1' },
});
const ITEM_KEYS = ['Q', 'W', 'E', 'R'];

const DISH_SVGS = {
  Q: `<svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="55" rx="22" ry="4" fill="rgba(0,0,0,.12)"/><path d="M11 31c0-11 9.5-18 21-18s21 7 21 18z" fill="#f2a43a" stroke="#9a5a12" stroke-width="2.2"/><path d="M20 21l2 1M30 18l2 1M40 21l2 1M25 26l2 1M36 25l2 1" stroke="#fff4d6" stroke-width="2.2" stroke-linecap="round"/><path d="M9 34c6 3 9-2 13 1s8-2 11 1 8-2 11 0 7-1 11-1v3H9z" fill="#5fbf4a" stroke="#2f7d25" stroke-width="1.6"/><path d="M10 37h44l-4 5H14z" fill="#f7c948" stroke="#b7791f" stroke-width="1.6"/><rect x="10" y="40" width="44" height="7" rx="3.5" fill="#7a3e1d" stroke="#4a230d" stroke-width="2"/><path d="M11 47h42c0 4-3 7-8 7H19c-5 0-8-3-8-7z" fill="#e89a35" stroke="#9a5a12" stroke-width="2.2"/></svg>`,
  W: `<svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="57" rx="17" ry="3.5" fill="rgba(0,0,0,.12)"/><g stroke="#b7791f" stroke-width="1.5"><rect x="19" y="10" width="5" height="26" rx="2" fill="#fcd34d" transform="rotate(-10 21 23)"/><rect x="26" y="7" width="5" height="28" rx="2" fill="#fde68a"/><rect x="33" y="8" width="5" height="27" rx="2" fill="#fcd34d" transform="rotate(6 35 21)"/><rect x="40" y="11" width="5" height="25" rx="2" fill="#fde68a" transform="rotate(14 42 23)"/><rect x="23" y="13" width="5" height="22" rx="2" fill="#fbbf24" transform="rotate(3 25 24)"/></g><path d="M16 27h32l-4 28H20z" fill="#ef4444" stroke="#991b1b" stroke-width="2.2" stroke-linejoin="round"/><path d="M18 33h28" stroke="#fecaca" stroke-width="2"/><path d="M27 40l5 6 5-6" fill="none" stroke="#fde68a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  E: `<svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="53" rx="24" ry="5" fill="rgba(0,0,0,.12)"/><path d="M8 40c0-3 2-5 5-5h38c3 0 5 2 5 5v4c0 4-3 7-7 7H15c-4 0-7-3-7-7z" fill="#fff7ed" stroke="#c2410c" stroke-width="2.2"/><path d="M14 33c-1-6 4-10 9-8 4-4 10-1 10 4 3 4-1 9-6 8-3 3-9 2-10-1-3 0-3-2-3-3z" fill="#f59e0b" stroke="#9a3412" stroke-width="2"/><path d="M31 32c0-6 6-9 10-6 5-2 9 3 7 7 2 4-2 8-6 7-3 3-9 1-9-2-2-1-2-4-2-6z" fill="#ea8a1a" stroke="#9a3412" stroke-width="2"/><path d="M22 23c1-5 7-7 10-4 5-1 7 4 5 7 1 4-4 6-7 4-4 2-8-1-8-4z" fill="#fbbf24" stroke="#9a3412" stroke-width="2"/><circle cx="20" cy="30" r="1.4" fill="#fde68a"/><circle cx="39" cy="31" r="1.4" fill="#fde68a"/><circle cx="29" cy="22" r="1.3" fill="#fef3c7"/><path d="M47 42c3-3 7-2 7 1 0 2-3 4-7 3z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.4"/></svg>`,
  R: `<svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="58" rx="13" ry="3" fill="rgba(0,0,0,.12)"/><path d="M38 3l-3 13" stroke="#ef4444" stroke-width="3.2" stroke-linecap="round"/><path d="M19 14h26l-1 6H20z" fill="#e0f2fe" stroke="#0369a1" stroke-width="2"/><path d="M20 20h24l-3.5 36c-.2 1.5-1.4 2.5-3 2.5H26.5c-1.6 0-2.8-1-3-2.5z" fill="#0ea5e9" stroke="#075985" stroke-width="2.2" stroke-linejoin="round"/><path d="M22 28h20l-.6 6H22.6z" fill="#fff" opacity=".92"/><path d="M27 31h10" stroke="#ef4444" stroke-width="2.2" stroke-linecap="round"/><path d="M25 38v14M29 40v10" stroke="#bae6fd" stroke-width="1.8" stroke-linecap="round" opacity=".8"/><circle cx="36" cy="44" r="1.4" fill="#e0f2fe"/><circle cx="34" cy="49" r="1" fill="#e0f2fe"/></svg>`,
};

/** 黑色剪影的普通顾客（customer-0…7.webp 的顺序）。 */
export const FASTFOOD_CUSTOMERS = Object.freeze([
  { name: '上班族', quotes: ['午休只有半小时，麻烦快一点！', '老样子，打包带走。'] },
  { name: '大学生', quotes: ['刚下课，饿扁了～', '闻着好香，来一份！'] },
  { name: '初中生', quotes: ['我要这个、这个，还有这个！', '今天考完试，奖励自己一下！'] },
  { name: '棒球帽青年', quotes: ['听说这家店出餐超快！', '给我来这几样，谢谢！'] },
  { name: '游戏少年', quotes: ['手机上看到的套餐就是这个！', '边打游戏边吃刚刚好。'] },
  { name: '逛街的女生', quotes: ['逛累了，补充一下能量。', '可以快点吗？电影要开场了。'] },
  { name: '社团学生', quotes: ['社团活动结束，犒劳一下自己！', '同学推荐我来的！'] },
  { name: '下班的姐姐', quotes: ['下班路上顺便买点。', '辛苦啦，帮我准备这些。'] },
]);

/** 偶像 VIP：Q 版立绘 ui/loading-sd/img_sd_<code>_cmmn-00/01.png（睁眼 / 闭眼）。 */
export const FASTFOOD_VIPS = Object.freeze([
  { code: 'hski', name: '花海咲季', color: '#e84b5c', order: ['Q', 'Q', 'E', 'R'], quote: '训练结束！两个汉堡、炸鸡块和可乐，要最快的速度！', reaction: '花海咲季：「手速还算合格。下次我会吃得更快！」' },
  { code: 'hume', name: '花海佑芽', color: '#f26a4b', order: ['Q', 'Q', 'Q', 'W'], quote: '我饿扁啦！汉堡三个，再加一份薯条！', reaction: '花海佑芽：「哇——好幸福！这里的汉堡最好吃了！」' },
  { code: 'ttmr', name: '月村手毬', color: '#4c74c9', order: ['W', 'W', 'R'], quote: '……薯条两份，可乐。别跟别人说我来过。', reaction: '月村手毬别过脸：「……还行吧。谢了。」' },
  { code: 'fktn', name: '藤田琴音', color: '#f6b83b', order: ['Q', 'W', 'E'], quote: '欸，你在这里打工？那、那员工价能便宜一点吗？', reaction: '藤田琴音：「好快！下次也告诉我哪里有这种高薪兼职！」' },
  { code: 'amao', name: '有村麻央', color: '#9b6cd9', order: ['Q', 'R'], quote: '一个汉堡和一杯可乐。……套餐送的小挂件，可以给我吗？', reaction: '有村麻央：「谢谢。挂件……我会好好珍惜的。」' },
  { code: 'kcna', name: '仓本千奈', color: '#f29a38', order: ['Q', 'W', 'E', 'R'], quote: '这就是快餐店！请、请把菜单上的每样都给我来一份！', reaction: '仓本千奈：「原来这么快就能做好，我学到了！」' },
  { code: 'kllj', name: '葛城莉莉娅', color: '#78bfb4', order: ['W', 'R'], quote: '那个……薯条和可乐。日本的快餐店，我一直想来一次！', reaction: '葛城莉莉娅：「好开心……我要把今天写进日记里！」' },
  { code: 'ssmk', name: '紫云清夏', color: '#64c454', order: ['E', 'E', 'R'], quote: '炸鸡块两份加可乐～练完舞就想吃这个！', reaction: '紫云清夏：「谢啦～下次带朋友一起来！」' },
  { code: 'shro', name: '筱泽广', color: '#52b2c8', order: ['R'], quote: '……一杯可乐。吃东西也很耗体力呢。', reaction: '筱泽广：「……完成了一项艰巨的任务。谢谢。」' },
  { code: 'hrnm', name: '姬崎莉波', color: '#e57ea9', order: ['Q', 'E', 'W'], quote: '辛苦啦～汉堡、炸鸡块和薯条，慢慢来也没关系哦。', reaction: '姬崎莉波：「做得真好。打完工要好好休息哦。」' },
  { code: 'jsna', name: '十王星南', color: '#d4a64a', order: ['Q', 'Q', 'R', 'R'], quote: '学生会的大家还在等。两个汉堡、两杯可乐，拜托了。', reaction: '十王星南：「效率很高。初星的学生就该这样。」' },
  { code: 'hmsz', name: '秦谷美铃', color: '#7b93db', order: ['W', 'R'], quote: '嗯……薯条和可乐……吃完想睡个午觉……', reaction: '秦谷美铃：「呼啊……谢谢……好温暖……」' },
  { code: 'atbm', name: '雨夜燕', color: '#5c6ea8', order: ['Q', 'W', 'R'], quote: '汉堡、薯条、可乐。别磨蹭，我还要去练习。', reaction: '雨夜燕：「……还不错。别以为这样就能赢过我。」' },
]);

/** 这一单的小费：连击 5 / 10 / 15 起逐级提高，高峰 ×2，偶像 ×3。 */
export function fastfoodTip({ combo = 0, rush = false, vip = false } = {}) {
  let base = 6;
  if (combo >= 15) base = 12;
  else if (combo >= 10) base = 10;
  else if (combo >= 5) base = 8;
  return base * (rush ? 2 : 1) * (vip ? 3 : 1);
}

export function fastfoodRank(tips) {
  if (tips >= 450) return 'S';
  if (tips >= 300) return 'A';
  if (tips >= 160) return 'B';
  return 'C';
}

/**
 * 下一位顾客。每隔 4–6 位普通顾客来一位偶像（尽量不重复）。
 * `run` 是可变的局内状态：{ sinceVip, rush, met: string[] }。
 */
export function nextFastfoodCustomer(run, { forceNormal = false, rng = Math.random } = {}) {
  const wantVip = !forceNormal && (run.sinceVip >= 6 || (run.sinceVip >= 4 && rng() < 0.28));
  if (wantVip) {
    run.sinceVip = 0;
    const fresh = FASTFOOD_VIPS.filter((vip) => !run.met.includes(vip.name));
    const pool = fresh.length ? fresh : FASTFOOD_VIPS;
    const vip = pool[Math.floor(rng() * pool.length)];
    return { vip: true, ...vip, order: [...vip.order] };
  }
  run.sinceVip += 1;
  const index = Math.floor(rng() * FASTFOOD_CUSTOMERS.length);
  const tpl = FASTFOOD_CUSTOMERS[index];
  let len;
  if (run.rush) len = rng() < 0.45 ? 3 : 4;
  else {
    const r = rng();
    len = r < 0.18 ? 1 : r < 0.52 ? 2 : r < 0.84 ? 3 : 4;
  }
  const order = Array.from({ length: len }, () => ITEM_KEYS[Math.floor(rng() * ITEM_KEYS.length)]);
  return { vip: false, silhouette: index, name: tpl.name, quote: tpl.quotes[Math.floor(rng() * tpl.quotes.length)], order };
}

// ---------------------------------------------------------------- sound
class JobSound {
  constructor() {
    this.ctx = null;
    try { this.muted = localStorage.getItem('hatsuJobSfxMuted') === '1'; } catch { this.muted = false; }
  }
  init() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume();
  }
  toggle() {
    this.muted = !this.muted;
    try { localStorage.setItem('hatsuJobSfxMuted', this.muted ? '1' : '0'); } catch { /* ignore */ }
    return this.muted;
  }
  tone(freq, dur, type = 'sine', vol = 0.13, delay = 0) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
  plate(step) { const f = [660, 740, 880, 990][step % 4]; this.tone(f, 0.07, 'triangle', 0.14); this.tone(f * 2.1, 0.04, 'sine', 0.05, 0.01); }
  serve(combo, vip) {
    const m = Math.pow(2, (Math.min(combo, 15) * 0.5) / 12);
    this.tone(587.33 * m, 0.11, 'sine', 0.14); this.tone(880 * m, 0.22, 'triangle', 0.15, 0.06);
    if (vip) this.tone(1174.66 * m, 0.28, 'sine', 0.15, 0.12);
  }
  error() { this.tone(150, 0.16, 'sawtooth', 0.12); this.tone(110, 0.2, 'sawtooth', 0.11, 0.07); }
  rush() { this.tone(880, 0.1, 'square', 0.08); this.tone(1174.66, 0.18, 'square', 0.09, 0.11); }
  vip() { this.tone(987.77, 0.09, 'sine', 0.1); this.tone(1318.5, 0.16, 'sine', 0.11, 0.08); }
  finish() { [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => this.tone(n, 0.22, 'triangle', 0.14, i * 0.09)); }
}

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// Counter art: 2000×1000, worktop edge at y≈810, drawn bottom-anchored with cover.
const COUNTER_W = 2000;
const COUNTER_H = 1000;
const COUNTER_TOP = 810;

function markup() {
  const stations = ITEM_KEYS.map((key) => {
    const it = FASTFOOD_ITEMS[key];
    return `<button type="button" class="ffj-station" data-ffj-key="${key}" style="--tone:${it.tone};--soft:${it.soft};--ink:${it.ink};--edge:${it.edge}">
      <kbd>${key}</kbd><span class="ffj-station-dish">${DISH_SVGS[key]}</span><span class="ffj-station-name">${it.name}</span>
    </button>`;
  }).join('');
  const rules = [
    ['⌨', `按 <b>Q / W / E / R</b>（或点下方料理台）照着点单依次装盘，装齐自动出餐。`],
    ['🔥', `连击 5 / 10 / 15 单小费逐级提高；最后 ${FASTFOOD_RUSH_AT} 秒是<b>高峰时段，小费翻倍</b>。`],
    ['★', '偶尔会有<b>偶像</b>来光顾，准确出餐拿 <b>3 倍小费</b>。'],
    ['!', `装错扣 ${FASTFOOD_MISTAKE_PENALTY} 币小费，托盘清空、连击归零。`],
  ].map(([icon, text]) => `<li><i>${icon}</i><span>${text}</span></li>`).join('');
  return `
  <header class="ffj-hud">
    <div class="ffj-brand"><span class="ffj-logo">S</span><div><strong>星汉堡</strong><small>STELLA BURGER · 柜台出餐</small></div></div>
    <div class="ffj-timer">
      <div class="ffj-timer-top"><em class="ffj-rush-badge" data-ffj="rushBadge" hidden>高峰 ×2</em><b data-ffj="time">${FASTFOOD_DURATION.toFixed(1)}</b><small>秒</small></div>
      <i class="ffj-timer-bar"><span data-ffj="timeBar"></span></i>
    </div>
    <div class="ffj-stats">
      <div><small>小费</small><b data-ffj="tips">0</b></div>
      <div><small>连击</small><b data-ffj="combo">0</b></div>
    </div>
    <div class="ffj-tools">
      <button type="button" data-ffj-act="mute" title="开关音效">音效</button>
      <button type="button" data-ffj-act="quit" title="不干了">收工</button>
    </div>
  </header>
  <div class="ffj-scene" data-ffj="scene">
    <div class="ffj-bg"></div>
    <div class="ffj-rush-tint" data-ffj="rushTint"></div>
    <div class="ffj-queue" data-ffj="queue"></div>
    <div class="ffj-counter"></div>
    <div class="ffj-bubble" data-ffj="bubble" hidden></div>
    <div class="ffj-chip">已出餐 <b data-ffj="orders">0</b><i></i>本单小费 <b data-ffj="rate">6</b></div>
    <div class="ffj-toast" data-ffj="toast"></div>
  </div>
  <footer class="ffj-panel">
    <div class="ffj-row">
      <div class="ffj-ticket">
        <span class="ffj-ticket-avatar" data-ffj="avatar"></span>
        <div class="ffj-ticket-text">
          <div class="ffj-ticket-name"><strong data-ffj="name">准备开店…</strong><em data-ffj="vipTag" hidden>偶像 · 小费×3</em></div>
          <p data-ffj="quote">按 Q / W / E / R 把餐品放上托盘。</p>
        </div>
      </div>
      <div class="ffj-tray" data-ffj="tray">
        <span class="ffj-tray-label">出餐托盘</span>
        <span class="ffj-tray-miss" data-ffj="miss" hidden>装错了 -${FASTFOOD_MISTAKE_PENALTY}</span>
        <div class="ffj-tray-dishes" data-ffj="dishes"></div>
      </div>
    </div>
    <div class="ffj-stations">${stations}</div>
  </footer>
  <div class="ffj-float" data-ffj="float"></div>
  <div class="ffj-flash" data-ffj="flash"></div>

  <div class="ffj-modal" data-ffj="intro">
    <div class="ffj-card">
      <span class="ffj-card-logo">S</span>
      <h2>星汉堡 · 出餐打工</h2>
      <p class="ffj-card-sub">柜台后视角 · 限时 ${FASTFOOD_DURATION} 秒 · 底薪 ${FASTFOOD_WAGE} 币 + 小费</p>
      <ul class="ffj-rules">${rules}</ul>
      <button type="button" class="ffj-cta" data-ffj-act="start">系上围裙 · 开始打工</button>
      <button type="button" class="ffj-ghost" data-ffj-act="leave">还是算了</button>
      <p class="ffj-hint">按空格或回车直接开始</p>
    </div>
  </div>

  <div class="ffj-modal" data-ffj="confirm" hidden>
    <div class="ffj-card is-small">
      <h2>现在收工？</h2>
      <p class="ffj-card-sub">中途离开拿不到底薪和小费，也不会消耗时间和体力。</p>
      <div class="ffj-card-actions">
        <button type="button" class="ffj-ghost" data-ffj-act="resume">继续打工</button>
        <button type="button" class="ffj-cta is-danger" data-ffj-act="leave">确认收工</button>
      </div>
    </div>
  </div>

  <div class="ffj-modal" data-ffj="result" hidden>
    <div class="ffj-card is-result">
      <div class="ffj-result-head">
        <div><small>SHIFT COMPLETE</small><h2>打工结算单</h2></div>
        <span class="ffj-rank" data-ffj="rank">S</span>
      </div>
      <div class="ffj-pay">
        <div><small>底薪</small><b>${FASTFOOD_WAGE}</b></div>
        <span>+</span>
        <div><small>小费</small><b data-ffj="sumTips">0</b></div>
        <span>=</span>
        <div class="is-total"><small>本班收入</small><b data-ffj="sumTotal">0</b></div>
      </div>
      <div class="ffj-sum-grid">
        <div><small>完成订单</small><b data-ffj="sumOrders">0</b></div>
        <div><small>最高连击</small><b data-ffj="sumCombo">0</b></div>
        <div><small>准确率</small><b data-ffj="sumAcc">100%</b></div>
      </div>
      <div class="ffj-vips">
        <h3>今天来光顾的偶像</h3>
        <div data-ffj="sumVips"></div>
      </div>
      <p class="ffj-card-sub">领取后：时间 +60 分钟 · 体力 -25</p>
      <button type="button" class="ffj-cta" data-ffj-act="collect">领取报酬，收工</button>
    </div>
  </div>`;
}

let activeShift = null;

/**
 * 打开快餐店小游戏。同一时间只开一局；再次调用返回已开的那局。
 * @param {{ onFinish?: (result:object) => void, onQuit?: () => void, sound?: boolean }} options
 */
export function startFastfoodShift({ onFinish = null, onQuit = null } = {}) {
  if (activeShift) return activeShift;

  const root = document.createElement('section');
  root.className = 'ffj';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '星汉堡 · 出餐打工');
  root.innerHTML = markup();
  // Set here, not through a CSS variable: url() in a variable resolves against the stylesheet's folder.
  root.querySelector('.ffj-bg').style.backgroundImage = `url("${ASSET}diner.webp")`;
  root.querySelector('.ffj-counter').style.backgroundImage = `url("${ASSET}counter.webp")`;
  document.body.appendChild(root);
  document.activeElement?.blur?.();

  const $ = (name) => root.querySelector(`[data-ffj="${name}"]`);
  const el = Object.fromEntries([
    'scene', 'queue', 'bubble', 'rushBadge', 'time', 'timeBar', 'tips', 'combo', 'rushTint', 'orders', 'rate', 'toast',
    'avatar', 'name', 'vipTag', 'quote', 'tray', 'miss', 'dishes', 'float', 'flash', 'intro', 'confirm', 'result',
    'rank', 'sumTips', 'sumTotal', 'sumOrders', 'sumCombo', 'sumAcc', 'sumVips',
  ].map((name) => [name, $(name)]));
  const muteBtn = root.querySelector('[data-ffj-act="mute"]');

  const sfx = new JobSound();
  const syncMute = () => { muteBtn.textContent = sfx.muted ? '静音' : '音效'; muteBtn.classList.toggle('is-off', sfx.muted); };
  syncMute();

  // Warm the image cache so customers don't pop in blank.
  const preload = [
    ...FASTFOOD_CUSTOMERS.map((_, i) => `${ASSET}customer-${i}.webp`),
    ...FASTFOOD_VIPS.flatMap((vip) => [`${SD}img_sd_${vip.code}_cmmn-00.png`, `${SD}img_sd_${vip.code}_cmmn-01.png`]),
  ].map((src) => { const img = new Image(); img.src = src; return img; });

  let uid = 1;
  const run = {
    running: false, paused: false, finished: false,
    timeLeft: FASTFOOD_DURATION, lastTick: 0, raf: 0,
    tips: 0, orders: 0, combo: 0, maxCombo: 0, correct: 0, mistakes: 0,
    rush: false, stunned: false, stunTimer: 0,
    sinceVip: 2, met: [], queue: [], progress: 0,
  };

  // ------------------------------------------------------------ layout
  function geometry() {
    const w = el.scene.clientWidth || 800;
    const h = el.scene.clientHeight || 400;
    const scale = Math.max(w / COUNTER_W, h / COUNTER_H);
    const counterTop = h - (COUNTER_H - COUNTER_TOP) * scale;
    const narrow = w < 640;
    const base = Math.min(h * (narrow ? 0.58 : 0.6), w * (narrow ? 0.6 : 0.3));
    const xs = narrow ? [0.62, 0.84, 0.95, 1.04] : [0.6, 0.75, 0.86, 0.94];
    const scales = [1, 0.8, 0.66, 0.55];
    const slots = xs.map((fx, i) => {
      const s = scales[i];
      const height = base * s;
      // Feet go below the worktop; back slots stand further into the room (higher up).
      const baseline = counterTop + height * (narrow ? 0.24 : 0.34) - i * base * 0.06;
      return { x: fx * w, baseline, scale: s, height, z: 30 - i * 5, opacity: [1, 0.96, 0.9, 0.82][i], dim: [1, 0.9, 0.82, 0.75][i] };
    });
    return { w, h, base, counterTop, slots };
  }

  function actorMarkup(cust) {
    if (cust.vip) {
      return `<div class="ffj-actor-body is-vip" style="--vip:${cust.color}">
        <span class="ffj-vip-tag">★ ${esc(cust.name)}</span>
        <img class="ffj-sd" src="${SD}img_sd_${cust.code}_cmmn-00.png" alt="${esc(cust.name)}" draggable="false">
        <img class="ffj-sd is-blink" src="${SD}img_sd_${cust.code}_cmmn-01.png" alt="" draggable="false" style="animation-delay:${(uid % 5) * 0.7}s">
      </div>`;
    }
    return `<div class="ffj-actor-body"><img class="ffj-sil" src="${ASSET}customer-${cust.silhouette}.webp" alt="${esc(cust.name)}" draggable="false"></div>`;
  }

  function place(node, slot, geo) {
    const width = node.dataset.vip === '1' ? geo.base : geo.base * 0.56;
    node.style.width = `${width}px`;
    node.style.height = `${geo.base}px`;
    node.style.zIndex = slot.z;
    node.style.opacity = slot.opacity;
    node.style.setProperty('--dim', slot.dim);
    node.style.transform = `translate3d(${slot.x - width / 2}px, ${slot.baseline - geo.base}px, 0) scale(${slot.scale})`;
  }

  function syncQueue(served = null) {
    const geo = geometry();
    if (served) {
      const old = el.queue.querySelector(`[data-uid="${served.uid}"]`);
      if (old) {
        old.classList.add('is-leaving', 'is-happy');
        const slot = geo.slots[0];
        old.style.transform = `translate3d(${slot.x - geo.w * 0.42}px, ${slot.baseline - geo.base - 14}px, 0) scale(0.92)`;
        old.style.opacity = '0';
        setTimeout(() => old.remove(), 520);
      }
    }
    run.queue.forEach((cust, i) => {
      let node = el.queue.querySelector(`[data-uid="${cust.uid}"]`);
      const slot = geo.slots[i] || geo.slots[geo.slots.length - 1];
      if (!node) {
        node = document.createElement('div');
        node.className = 'ffj-actor';
        node.dataset.uid = cust.uid;
        node.dataset.vip = cust.vip ? '1' : '0';
        node.innerHTML = actorMarkup(cust);
        node.style.setProperty('--bob-delay', `${(cust.uid % 4) * 0.35}s`);
        // Walk in from beyond the right edge.
        place(node, { ...slot, x: geo.w + geo.base * 0.6 }, geo);
        node.style.opacity = '0';
        el.queue.appendChild(node);
        requestAnimationFrame(() => requestAnimationFrame(() => place(node, slot, geo)));
      } else {
        place(node, slot, geo);
      }
      node.classList.toggle('is-front', i === 0);
    });
    renderBubble(geo);
    renderTicket();
  }

  function renderBubble(geo = geometry()) {
    const front = run.queue[0];
    if (!front || !run.running) { el.bubble.hidden = true; return; }
    el.bubble.hidden = false;
    el.bubble.classList.toggle('is-vip', front.vip);
    el.bubble.innerHTML = `<div class="ffj-bubble-items">${front.order.map((key, i) => {
      const it = FASTFOOD_ITEMS[key];
      const state = i < run.progress ? 'is-done' : i === run.progress ? 'is-current' : '';
      return `<span class="ffj-bubble-item ${state}" style="--tone:${it.tone}"><kbd>${i < run.progress ? '✓' : key}</kbd>${DISH_SVGS[key]}</span>`;
    }).join('')}</div>`;
    const slot = geo.slots[0];
    const bw = el.bubble.offsetWidth || 180;
    const bh = el.bubble.offsetHeight || 64;
    const headTop = slot.baseline - geo.base * (front.vip ? 0.97 : 1);
    const left = Math.max(8, Math.min(geo.w - bw - 8, slot.x - bw / 2));
    const top = Math.max(8, headTop - bh - 10);
    el.bubble.style.transform = `translate(${left}px, ${top}px)`;
    el.bubble.style.setProperty('--tail', `${Math.max(16, Math.min(bw - 16, slot.x - left))}px`);
  }

  function renderTicket() {
    const front = run.queue[0];
    if (!front) return;
    el.name.textContent = front.name;
    el.quote.textContent = front.quote;
    el.vipTag.hidden = !front.vip;
    el.avatar.classList.toggle('is-vip', front.vip);
    el.avatar.style.setProperty('--vip', front.vip ? front.color : '');
    el.avatar.innerHTML = front.vip
      ? `<img src="${SD}img_sd_${front.code}_cmmn-00.png" alt="">`
      : `<img src="${ASSET}customer-${front.silhouette}.webp" alt="">`;
  }

  function renderTray(pop = false) {
    const front = run.queue[0];
    if (!front || run.progress === 0) {
      el.dishes.innerHTML = '<span class="ffj-tray-empty">照着点单装盘…</span>';
      return;
    }
    el.dishes.innerHTML = front.order.slice(0, run.progress).map((key, i) =>
      `<span class="ffj-dish${pop && i === run.progress - 1 ? ' is-pop' : ''}">${DISH_SVGS[key]}</span>`).join('');
  }

  function renderHud() {
    el.tips.textContent = run.tips;
    el.combo.textContent = run.combo;
    el.orders.textContent = run.orders;
    el.rate.textContent = fastfoodTip({ combo: run.combo + 1, rush: run.rush });
  }

  function floatText(text, tone = 'good', big = false) {
    const rect = el.tray.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const node = document.createElement('span');
    node.className = `ffj-float-text is-${tone}${big ? ' is-big' : ''}`;
    node.textContent = text;
    node.style.left = `${rect.left - rootRect.left + rect.width * (0.35 + Math.random() * 0.3)}px`;
    node.style.top = `${rect.top - rootRect.top - 6}px`;
    el.float.appendChild(node);
    setTimeout(() => node.remove(), 820);
  }

  function sparkle(count = 6, glyphs = ['✦', '✧', '·']) {
    const rect = el.tray.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const cx = rect.left - rootRect.left + rect.width / 2;
    const cy = rect.top - rootRect.top + rect.height / 2;
    for (let i = 0; i < count; i += 1) {
      const p = document.createElement('span');
      p.className = 'ffj-spark';
      p.textContent = glyphs[i % glyphs.length];
      p.style.left = `${cx}px`;
      p.style.top = `${cy}px`;
      el.float.appendChild(p);
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const dist = 40 + Math.random() * 60;
      requestAnimationFrame(() => {
        p.style.transform = `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist - 24}px) scale(.5)`;
        p.style.opacity = '0';
      });
      setTimeout(() => p.remove(), 600);
    }
  }

  function toast(text) {
    el.toast.innerHTML = '';
    const node = document.createElement('div');
    node.className = 'ffj-toast-card';
    node.textContent = text;
    el.toast.appendChild(node);
    setTimeout(() => node.remove(), 2700);
  }

  // ------------------------------------------------------------ play
  function press(key) {
    const btn = root.querySelector(`[data-ffj-key="${key}"]`);
    if (btn) { btn.classList.add('is-pressed'); setTimeout(() => btn.classList.remove('is-pressed'), 90); }
    if (!run.running || run.paused || run.stunned) return;
    const front = run.queue[0];
    if (!front) return;
    if (key === front.order[run.progress]) {
      run.correct += 1;
      sfx.plate(run.progress);
      run.progress += 1;
      renderTray(true);
      if (run.progress >= front.order.length) serve(front);
      else renderBubble();
    } else {
      mistake();
    }
  }

  function serve(cust) {
    run.orders += 1;
    run.combo += 1;
    run.maxCombo = Math.max(run.maxCombo, run.combo);
    const tip = fastfoodTip({ combo: run.combo, rush: run.rush, vip: cust.vip });
    run.tips += tip;
    if (cust.vip) {
      if (!run.met.includes(cust.name)) run.met.push(cust.name);
      toast(cust.reaction);
      sparkle(10, ['★', '✦', '♪', '✧']);
      floatText(`偶像小费 +${tip}`, 'gold', true);
    } else {
      sparkle(6);
      floatText(`+${tip}`, run.rush ? 'rush' : 'good', run.rush);
    }
    sfx.serve(run.combo, cust.vip);
    const served = run.queue.shift();
    const next = nextFastfoodCustomer(run);
    next.uid = uid++;
    run.queue.push(next);
    run.progress = 0;
    if (run.queue[0]?.vip) sfx.vip();
    renderHud();
    syncQueue(served);
    setTimeout(() => { if (run.progress === 0) renderTray(false); }, 140);
  }

  function mistake() {
    run.mistakes += 1;
    run.combo = 0;
    run.progress = 0;
    run.tips = Math.max(0, run.tips - FASTFOOD_MISTAKE_PENALTY);
    run.stunned = true;
    sfx.error();
    floatText(`-${FASTFOOD_MISTAKE_PENALTY}`, 'bad');
    renderHud();
    renderBubble();
    renderTray(false);
    el.miss.hidden = false;
    el.flash.classList.add('is-on');
    el.tray.classList.remove('is-shake');
    void el.tray.offsetWidth;
    el.tray.classList.add('is-shake');
    clearTimeout(run.stunTimer);
    run.stunTimer = setTimeout(() => {
      run.stunned = false;
      el.miss.hidden = true;
      el.flash.classList.remove('is-on');
    }, 260);
  }

  function tick(ts) {
    if (!run.running) return;
    const dt = Math.min(0.25, Math.max(0, (ts - run.lastTick) / 1000));
    run.lastTick = ts;
    if (!run.paused) run.timeLeft = Math.max(0, run.timeLeft - dt);
    el.time.textContent = run.timeLeft.toFixed(1);
    el.timeBar.style.width = `${(run.timeLeft / FASTFOOD_DURATION) * 100}%`;
    if (!run.rush && run.timeLeft <= FASTFOOD_RUSH_AT && run.timeLeft > 0) {
      run.rush = true;
      root.classList.add('is-rush');
      el.rushBadge.hidden = false;
      sfx.rush();
      floatText('高峰时段 小费×2！', 'rush', true);
      renderHud();
    }
    if (run.timeLeft <= 0) { finish(); return; }
    run.raf = requestAnimationFrame(tick);
  }

  function start() {
    if (run.running || run.finished) return;
    sfx.init();
    Object.assign(run, {
      running: true, paused: false, timeLeft: FASTFOOD_DURATION, tips: 0, orders: 0, combo: 0, maxCombo: 0,
      correct: 0, mistakes: 0, rush: false, stunned: false, sinceVip: 2, met: [], progress: 0,
    });
    el.queue.innerHTML = '';
    run.queue = [
      nextFastfoodCustomer(run, { forceNormal: true }),
      nextFastfoodCustomer(run, { forceNormal: true }),
      nextFastfoodCustomer(run),
      nextFastfoodCustomer(run),
    ].map((cust) => ({ ...cust, uid: uid++ }));
    el.intro.hidden = true;
    root.classList.add('is-running');
    renderHud();
    renderTray(false);
    syncQueue();
    run.lastTick = performance.now();
    cancelAnimationFrame(run.raf);
    run.raf = requestAnimationFrame(tick);
  }

  function result() {
    const presses = run.correct + run.mistakes;
    const accuracy = presses ? Math.round((run.correct / presses) * 100) : 100;
    return {
      jobId: 'fastfood',
      wage: FASTFOOD_WAGE,
      tips: run.tips,
      earned: FASTFOOD_WAGE + run.tips,
      orders: run.orders,
      maxCombo: run.maxCombo,
      mistakes: run.mistakes,
      accuracy,
      rank: fastfoodRank(run.tips),
      vipEncounters: [...run.met],
    };
  }

  function finish() {
    run.running = false;
    run.finished = true;
    cancelAnimationFrame(run.raf);
    root.classList.remove('is-rush', 'is-running');
    el.bubble.hidden = true;
    sfx.finish();
    const res = result();
    el.rank.textContent = res.rank;
    el.rank.dataset.rank = res.rank;
    el.sumTips.textContent = res.tips;
    el.sumTotal.textContent = res.earned;
    el.sumOrders.textContent = `${res.orders} 单`;
    el.sumCombo.textContent = `${res.maxCombo} 连`;
    el.sumAcc.textContent = `${res.accuracy}%`;
    el.sumVips.innerHTML = res.vipEncounters.length
      ? res.vipEncounters.map((name) => {
        const vip = FASTFOOD_VIPS.find((item) => item.name === name);
        return `<span class="ffj-vip-chip" style="--vip:${vip?.color || '#f59e0b'}"><img src="${SD}img_sd_${vip?.code}_cmmn-01.png" alt="">${esc(name)}</span>`;
      }).join('')
      : '<span class="ffj-vips-empty">这一班没有偶像来光顾，下次再碰碰运气吧。</span>';
    el.confirm.hidden = true;
    el.result.hidden = false;
    run.finalResult = res;
  }

  function close() {
    cancelAnimationFrame(run.raf);
    clearTimeout(run.stunTimer);
    run.running = false;
    window.removeEventListener('keydown', onKey, true);
    resizeObserver?.disconnect();
    root.remove();
    preload.length = 0;
    activeShift = null;
  }

  function askQuit() {
    if (run.finished) return;
    if (!run.running) { close(); onQuit?.(); return; }
    run.paused = true;
    el.confirm.hidden = false;
  }

  function onKey(event) {
    const key = event.key?.toUpperCase?.() || '';
    const handled = ITEM_KEYS.includes(key) || key === ' ' || key === 'ENTER' || key === 'ESCAPE';
    if (!handled) return;
    // Keep the sandbox (chat box, camera keys) from seeing these while the shift is open.
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (key === 'ESCAPE') {
      if (!el.confirm.hidden) { el.confirm.hidden = true; run.paused = false; }
      else askQuit();
      return;
    }
    if (key === ' ' || key === 'ENTER') {
      if (!el.intro.hidden) start();
      else if (!el.result.hidden) root.querySelector('[data-ffj-act="collect"]')?.click();
      return;
    }
    if (el.confirm.hidden) press(key);
  }

  root.addEventListener('pointerdown', (event) => {
    const station = event.target.closest('[data-ffj-key]');
    if (station) { event.preventDefault(); press(station.dataset.ffjKey); }
  });
  root.addEventListener('click', (event) => {
    const act = event.target.closest('[data-ffj-act]')?.dataset.ffjAct;
    if (!act) return;
    if (act === 'start') start();
    else if (act === 'mute') { sfx.toggle(); syncMute(); }
    else if (act === 'quit') askQuit();
    else if (act === 'resume') { el.confirm.hidden = true; run.paused = false; }
    else if (act === 'leave') { close(); onQuit?.(); }
    else if (act === 'collect') {
      const res = run.finalResult || result();
      close();
      onFinish?.(res);
    }
  });
  window.addEventListener('keydown', onKey, true);
  const resizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => { if (run.queue.length) syncQueue(); })
    : null;
  resizeObserver?.observe(el.scene);
  renderTray(false);

  activeShift = { close, root, get state() { return run; } };
  return activeShift;
}
