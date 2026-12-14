/**
 * 「初星兼职」手机应用：岗位列表、岗位详情和打工记录（界面层）。
 *
 * 三种打工的玩法稍后接入：这里只描述岗位、判断此刻能不能开工，
 * 点「开始打工」时交给宿主的 onStart(jobId)。宿主不处理时显示「玩法制作中」。
 */

const ICONS = Object.freeze({
  burger: '<path d="M4.5 11.2a7.5 5.6 0 0 1 15 0z"/><path d="M3.5 14.2h17"/><path d="M5 17.2h14v.3a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 17.5z"/><path d="M9 8.6h.01M12 7.8h.01M15 8.6h.01"/>',
  scooter: '<circle cx="6.2" cy="17" r="2.6"/><circle cx="17.8" cy="17" r="2.6"/><path d="M8.8 17h6.4"/><path d="M15.6 16.4 13.4 9h-2.6"/><path d="M13.2 9h3.6l2.4 5.4"/><rect x="2.8" y="8" width="5.6" height="5.2" rx="1.2"/>',
  mystery: '<rect x="3.5" y="6" width="17" height="12.5" rx="2.2"/><path d="m4 7 8 6 8-6"/><path d="M10.3 13.8a1.8 1.8 0 1 1 2.5 1.7c-.5.2-.8.6-.8 1.1"/>',
  coin: '<circle cx="12" cy="12" r="8"/><path d="M9.5 9.5h4a1.8 1.8 0 0 1 0 3.6h-3a1.8 1.8 0 0 0 0 3.6h4M12 7.5v1.8M12 16.7v1.8"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.8V12l2.8 1.8"/>',
  bolt: '<path d="M13 3 5.5 13.2H11l-1 7.8 7.5-10.2H12z"/>',
  pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  game: '<rect x="3" y="7.5" width="18" height="10" rx="5"/><path d="M8 10.5v4M6 12.5h4"/><path d="M15.5 11.5h.01M17.5 13.5h.01"/>',
  star: '<path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"/>',
});

export const PART_TIME_JOBS = Object.freeze([
  Object.freeze({
    id: 'fastfood',
    name: '快餐店员工',
    shop: '星汉堡 · 车站前店',
    role: '收银与出餐',
    icon: 'burger',
    tone: '#ff7a2f',
    toneSoft: '#fff1e6',
    tags: ['室内', '新手友好', '有员工餐'],
    pay: { value: '200+', unit: '币/班', note: '底薪 200，小费看手速' },
    minutes: 60,
    timeLabel: '60 分钟',
    energy: 25,
    open: [10 * 60, 21 * 60],
    locationId: 'outing_burger',
    duties: ['在柜台为客人点单、收银', '按单组装汉堡与套餐', '午晚高峰会同时涌进很多单'],
    preview: { title: '柜台出餐 · 60 秒', text: '照着点单按 Q/W/E/R 装盘，连击越高小费越多，偶尔会有偶像来光顾。' },
    boss: { name: '店长', text: '笑容是免费的，薯条可不是。来了先洗手！' },
  }),
  Object.freeze({
    id: 'delivery',
    name: '外卖骑手',
    shop: '初星速达 · 商店街站',
    role: '按单配送',
    icon: 'scooter',
    tone: '#22a6f0',
    toneSoft: '#e8f6ff',
    tags: ['户外', '计件', '雨天加价'],
    pay: { value: '80–150', unit: '币/单', note: '跑得越多赚得越多' },
    minutes: 0,
    timeLabel: '每单 15–40 分钟',
    energy: 12,
    open: [11 * 60, 22 * 60],
    locationId: '',
    miniProgram: true,
    rainBonus: 1.3,
    duties: ['在「初星速达」小程序注册骑手、上线抢单', '去餐厅 / 咖啡馆 / 甜品店 / 快餐店取餐', '在时限内送到顾客手上，超时只拿六成'],
    preview: { title: '初星速达小程序', text: '注册骑手后在抢单大厅挑单，在地图上取餐、送达，偶尔还会接到偶像的订单。' },
    boss: { name: '站长', text: '安全第一，准时第二，别把奶茶洒了。' },
  }),
  Object.freeze({
    id: 'mystery',
    name: '神秘打工',
    shop: '委托人不明',
    role: '内容面议',
    icon: 'mystery',
    tone: '#7c5cff',
    toneSoft: '#f0ebff',
    tags: ['夜间', '高报酬', '保密'],
    pay: { value: '???', unit: '', note: '据说报酬丰厚' },
    minutes: 0,
    timeLabel: '不详',
    energy: 40,
    open: [20 * 60, 23 * 60 + 30],
    locationId: '',
    mystery: true,
    unlockAfter: 3,
    duties: ['委托内容见面后告知', '请勿向他人透露工作内容', '……'],
    preview: { title: '？？？', text: '没人说得清做了些什么，只知道第二天钱包鼓了起来。' },
    boss: { name: '委托人', text: '你来了啊。坐吧，这件事只能交给你。' },
  }),
]);

const icon = (name, cls = '') => `<svg class="pj-icon${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const hhmm = (minutes) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** 此刻能不能开工，以及按钮该显示什么。纯函数，方便测试。 */
export function partTimeJobAvailability(job, status = {}, records = []) {
  const clock = Number(status.clockMinutes) || 0;
  const energy = Number(status.energy) || 0;
  const [from, to] = job.open;
  const open = clock >= from && clock < to;
  const done = records.length;
  // A shift the producer stepped out of tonight: the door is still open, whatever the clock or stamina says.
  if (status.resumeJobId && status.resumeJobId === job.id) {
    return { state: 'ready', open: true, label: '营业中', hint: '那扇门还开着，回去接着上班', action: 'start', resume: true };
  }
  if (job.mystery && done < (job.unlockAfter || 0)) {
    return { state: 'locked', open, label: '尚未解锁', hint: `完成 ${job.unlockAfter} 次兼职后，也许会收到委托（${done}/${job.unlockAfter}）`, action: '' };
  }
  if (!open) {
    const opensLater = clock < from;
    return { state: 'closed', open, label: '休息中', hint: opensLater ? `${hhmm(from)} 开始营业` : `今天已打烊，明天 ${hhmm(from)} 再来`, action: '' };
  }
  if (energy < job.energy) {
    return { state: 'tired', open, label: '营业中', hint: `体力不足（需要 ${job.energy}，现在 ${energy}）`, action: '' };
  }
  if (job.locationId && status.locationId !== job.locationId) {
    return { state: 'away', open, label: '营业中', hint: `需要先去「${status.locationLabel?.(job.locationId) || job.shop}」`, action: 'navigate' };
  }
  return { state: 'ready', open, label: '营业中', hint: job.mystery ? '委托人在等你' : '现在就可以开工', action: 'start' };
}

/**
 * @param {object} options
 * @param {() => {coins:number, energy:number, maxEnergy:number, clockMinutes:number, day:number, weather?:string, locationId?:string, locationLabel?:(id:string)=>string, resumeJobId?:string}} options.getStatus
 * @param {() => Array<{jobId:string, day:number, coins:number, note?:string}>} [options.getRecords]
 * @param {(jobId:string) => boolean|void} [options.onStart]   返回 true 表示宿主接手（关手机、进玩法）。
 * @param {(locationId:string) => void} [options.onNavigate]
 */
export function createPartTimeApp({ getStatus = () => ({}), getRecords = () => [], onStart = null, onNavigate = null, miniPrograms = {} } = {}) {
  let view = 'list';      // list | detail | mini
  let mini = null;        // 打开中的小程序（例如 初星速达）
  let tab = 'jobs';
  let jobId = '';
  let toast = '';
  let body = null;

  const statusNow = () => ({ coins: 0, energy: 0, maxEnergy: 100, clockMinutes: 0, day: 1, ...(getStatus() || {}) });
  const recordsNow = () => (typeof getRecords === 'function' ? getRecords() || [] : []);

  function walletHtml(status) {
    const pct = Math.max(0, Math.min(100, Math.round(status.energy / Math.max(1, status.maxEnergy) * 100)));
    const rainy = /雨/.test(status.weather || '');
    return `<div class="pj-wallet">
      <div class="pj-wallet-cell"><small>${icon('coin')}初星币</small><b>${Number(status.coins || 0).toLocaleString('zh-CN')}</b></div>
      <div class="pj-wallet-cell"><small>${icon('bolt')}体力</small><b>${status.energy}<em>/${status.maxEnergy}</em></b><i class="pj-meter"><span style="width:${pct}%"></span></i></div>
      <div class="pj-wallet-cell"><small>${icon('clock')}第${status.day}日</small><b>${hhmm(status.clockMinutes)}</b>${rainy ? '<em class="pj-rain">雨天加价中</em>' : ''}</div>
    </div>`;
  }

  function cardHtml(job, status, records) {
    const a = partTimeJobAvailability(job, status, records);
    const locked = a.state === 'locked';
    const title = locked ? '？？？' : job.name;
    const sub = locked ? '有人在打听一位可靠的帮手……' : job.shop;
    const rainy = job.rainBonus && /雨/.test(status.weather || '');
    const pay = locked ? '<b>???</b>' : `<b>${esc(job.pay.value)}</b><small>${esc(job.pay.unit)}</small>${rainy ? `<i class="pj-rain-chip">雨天 ×${job.rainBonus}</i>` : ''}`;
    return `<button type="button" class="pj-card${job.mystery ? ' is-mystery' : ''}${locked ? ' is-locked' : ''}" data-pj-job="${job.id}" style="--tone:${job.tone};--tone-soft:${job.toneSoft}">
      <span class="pj-card-art">${icon(locked ? 'lock' : job.icon)}</span>
      <span class="pj-card-main">
        <span class="pj-card-top"><strong>${esc(title)}</strong><em class="pj-state is-${a.state}">${esc(a.label)}</em></span>
        <span class="pj-card-sub">${esc(sub)}</span>
        <span class="pj-card-meta">
          <span>${icon('clock')}${esc(locked ? '不详' : job.timeLabel)}</span>
          <span>${icon('bolt')}-${job.energy}</span>
          <span>${hhmm(job.open[0])}–${hhmm(job.open[1])}</span>
        </span>
      </span>
      <span class="pj-card-pay">${pay}</span>
    </button>`;
  }

  function recordsHtml(records) {
    const total = records.reduce((sum, r) => sum + (Number(r.coins) || 0), 0);
    const count = (job) => records.filter((r) => r.jobId === job.id).length;
    const favorite = records.length ? PART_TIME_JOBS.slice().sort((x, y) => count(y) - count(x))[0] : null;
    const stats = `<div class="pj-stats">
      <div><small>累计收入</small><b>${total.toLocaleString('zh-CN')}</b></div>
      <div><small>打工次数</small><b>${records.length}</b></div>
      <div><small>最常去</small><b>${esc(favorite ? favorite.name.slice(0, 4) : '—')}</b></div>
    </div>`;
    if (!records.length) {
      return `${stats}<div class="pj-empty">${icon('star')}<strong>还没有打工记录</strong><span>挑一份兼职试试吧，赚到的初星币可以拿去约会和送礼。</span></div>`;
    }
    const rows = records.slice().reverse().map((r) => {
      const job = PART_TIME_JOBS.find((j) => j.id === r.jobId) || PART_TIME_JOBS[0];
      return `<li style="--tone:${job.tone};--tone-soft:${job.toneSoft}"><span class="pj-rec-icon">${icon(job.icon)}</span><span class="pj-rec-main"><strong>${esc(job.name)}</strong><small>第${r.day}日${r.note ? ` · ${esc(r.note)}` : ''}</small></span><b>+${Number(r.coins) || 0}</b></li>`;
    }).join('');
    return `${stats}<ul class="pj-records">${rows}</ul>`;
  }

  function listHtml() {
    const status = statusNow();
    const records = recordsNow();
    const content = tab === 'jobs'
      ? `<p class="pj-section-label">今日岗位 · ${PART_TIME_JOBS.length}</p><div class="pj-list">${PART_TIME_JOBS.map((job) => cardHtml(job, status, records)).join('')}</div>
         <p class="pj-foot-note">打工会消耗时间和体力。营业时间外、体力不足时无法开工。</p>`
      : recordsHtml(records);
    return `<div class="pj-app">
      <header class="pj-hero">
        <div class="pj-brand"><span class="pj-logo">兼</span><div><strong>初星兼职</strong><small>HATSUBOSHI BAITO</small></div></div>
        ${walletHtml(status)}
      </header>
      <nav class="pj-tabs" role="tablist">
        <button type="button" role="tab" data-pj-tab="jobs" class="${tab === 'jobs' ? 'is-active' : ''}">岗位</button>
        <button type="button" role="tab" data-pj-tab="records" class="${tab === 'records' ? 'is-active' : ''}">我的记录</button>
      </nav>
      <div class="pj-scroll">${content}</div>
    </div>`;
  }

  function hoursHtml(job, status) {
    const [from, to] = job.open;
    const left = (from / 1440) * 100;
    const width = ((to - from) / 1440) * 100;
    const now = (((Number(status.clockMinutes) || 0) % 1440) / 1440) * 100;
    return `<div class="pj-hours">
      <div class="pj-hours-track"><span class="pj-hours-open" style="left:${left}%;width:${width}%"></span><i class="pj-hours-now" style="left:${now}%"><b>现在</b></i></div>
      <div class="pj-hours-scale"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>
      <p>营业 ${hhmm(from)} – ${hhmm(to)}</p>
    </div>`;
  }

  function detailHtml() {
    const job = PART_TIME_JOBS.find((j) => j.id === jobId);
    if (!job) return listHtml();
    const status = statusNow();
    const records = recordsNow();
    const a = partTimeJobAvailability(job, status, records);
    const locked = a.state === 'locked';
    const rainy = job.rainBonus && /雨/.test(status.weather || '');
    const place = job.locationId ? (status.locationLabel?.(job.locationId) || job.shop) : job.miniProgram ? '学园周边' : '见面后告知';
    const facts = [
      ['coin', '报酬', locked ? '???' : `${job.pay.value}${job.pay.unit ? ` ${job.pay.unit}` : ''}`, rainy ? `雨天 ×${job.rainBonus}` : job.pay.note],
      ['clock', '时长', locked ? '不详' : job.timeLabel, job.minutes ? '固定班次' : '自行决定'],
      ['bolt', '体力', `-${job.energy}`, `现在 ${status.energy}`],
      ['pin', '地点', locked ? '？？？' : place, job.locationId && status.locationId === job.locationId ? '你就在这里' : ''],
    ].map(([ic, k, v, n]) => `<div class="pj-fact">${icon(ic)}<small>${k}</small><b>${esc(v)}</b>${n ? `<em>${esc(n)}</em>` : ''}</div>`).join('');
    const program = !locked && miniPrograms[job.id];
    const button = program
      ? `<button type="button" class="pj-cta-btn is-mini" data-pj-mini="${job.id}">${icon(job.icon)}打开「${esc(program.title())}」小程序</button>`
      : a.action === 'start'
      ? `<button type="button" class="pj-cta-btn" data-pj-start="${job.id}">${a.resume ? '回去接着上班' : job.mystery ? '赴约' : '开始打工'}</button>`
      : a.action === 'navigate'
        ? `<button type="button" class="pj-cta-btn is-go" data-pj-go="${esc(job.locationId)}">${icon('pin')}前往${esc(place)}</button>`
        : `<button type="button" class="pj-cta-btn" disabled>${esc(a.state === 'locked' ? '尚未解锁' : a.state === 'tired' ? '体力不足' : '休息中')}</button>`;
    return `<div class="pj-app pj-detail${job.mystery ? ' is-mystery' : ''}${locked ? ' is-locked' : ''}" style="--tone:${job.tone};--tone-soft:${job.toneSoft}">
      <div class="pj-scroll">
        <header class="pj-detail-hero">
          <span class="pj-detail-art">${icon(locked ? 'lock' : job.icon)}</span>
          <div>
            <em class="pj-state is-${a.state}">${esc(a.label)}</em>
            <h3>${esc(locked ? '？？？' : job.name)}</h3>
            <p>${esc(locked ? '有人在打听一位可靠的帮手……' : `${job.shop} · ${job.role}`)}</p>
            <span class="pj-tags">${(locked ? ['未解锁'] : job.tags).map((t) => `<i>${esc(t)}</i>`).join('')}</span>
          </div>
        </header>
        <div class="pj-facts">${facts}</div>
        <section class="pj-block"><h4>营业时间</h4>${hoursHtml(job, status)}</section>
        <section class="pj-block"><h4>工作内容</h4><ul class="pj-duties">${(locked ? ['？？？', '？？？'] : job.duties).map((d) => `<li>${esc(d)}</li>`).join('')}</ul></section>
        <section class="pj-block pj-preview">${icon('game')}<div><h4>玩法 · ${esc(locked ? '？？？' : job.preview.title)}</h4><p>${esc(locked ? '解锁后揭晓。' : job.preview.text)}</p></div></section>
        ${locked ? '' : `<blockquote class="pj-boss"><b>${esc(job.boss.name)}</b>${esc(job.boss.text)}</blockquote>`}
      </div>
      <footer class="pj-cta">
        <p class="pj-cta-hint is-${a.state}">${esc(a.hint)}</p>
        ${button}
        ${toast ? `<p class="pj-toast" role="status">${esc(toast)}</p>` : ''}
      </footer>
    </div>`;
  }

  function draw() {
    if (!body) return;
    if (view === 'mini' && mini) {
      const scroll = body.querySelector('.rd-scroll')?.scrollTop || 0;
      body.innerHTML = mini.html();
      const next = body.querySelector('.rd-scroll');
      if (next) next.scrollTop = scroll;
      return;
    }
    body.innerHTML = view === 'detail' ? detailHtml() : listHtml();
  }

  function openMini(id) {
    mini = miniPrograms[id] || null;
    if (!mini) return;
    mini.reset?.();
    view = 'mini';
    draw();
  }

  function closeMini() {
    view = 'detail';
    mini = null;
    draw();
  }

  function onInput(event) {
    if (view === 'mini') mini?.input?.(event);
  }

  function onClick(event) {
    if (view === 'mini' && mini) {
      if (mini.click(event)) draw();
      return;
    }
    const miniBtn = event.target.closest('[data-pj-mini]');
    if (miniBtn) { openMini(miniBtn.dataset.pjMini); return; }
    const tabBtn = event.target.closest('[data-pj-tab]');
    if (tabBtn) { tab = tabBtn.dataset.pjTab; draw(); return; }
    const card = event.target.closest('[data-pj-job]');
    if (card) { jobId = card.dataset.pjJob; view = 'detail'; toast = ''; draw(); body.querySelector('.pj-scroll')?.scrollTo?.(0, 0); return; }
    const go = event.target.closest('[data-pj-go]');
    if (go && typeof onNavigate === 'function') { onNavigate(go.dataset.pjGo); return; }
    const start = event.target.closest('[data-pj-start]');
    if (start) {
      const handled = typeof onStart === 'function' ? onStart(start.dataset.pjStart) : false;
      if (handled !== true) {
        // A string is the host's own reason (e.g. missing local assets).
        toast = typeof handled === 'string' && handled ? handled : '这份兼职的玩法还在制作中，敬请期待！';
        draw();
      }
    }
  }

  return {
    id: 'parttime',
    name: '初星兼职',
    label: '兼',
    theme: 'linear-gradient(135deg, #ffb51f, #ff6b2b)',
    title() {
      if (view === 'mini' && mini) return mini.title();
      const job = view === 'detail' ? PART_TIME_JOBS.find((j) => j.id === jobId) : null;
      if (!job) return '初星兼职';
      return partTimeJobAvailability(job, statusNow(), recordsNow()).state === 'locked' ? '？？？' : job.name;
    },
    mount(container) {
      if (body !== container) {
        body?.removeEventListener('click', onClick);
        body?.removeEventListener('input', onInput);
        body = container;
        body.addEventListener('click', onClick);
        body.addEventListener('input', onInput);
      }
      view = 'list';
      mini = null;
      toast = '';
      draw();
    },
    refresh: draw,
    /** 直接打开某个岗位的小程序（例如从地图提示里跳进来）。 */
    openMiniProgram(id) {
      const job = PART_TIME_JOBS.find((j) => j.id === id);
      if (job) jobId = job.id;
      openMini(id);
    },
    closeMiniProgram: closeMini,
    /** 返回 true 表示应用内部处理了「返回」（详情 → 列表）。 */
    back() {
      if (view === 'mini') {
        if (mini?.back?.()) draw();
        else closeMini();
        return true;
      }
      if (view === 'detail') { view = 'list'; toast = ''; draw(); return true; }
      return false;
    },
  };
}
