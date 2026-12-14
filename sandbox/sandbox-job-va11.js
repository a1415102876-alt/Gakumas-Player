/**
 * 神秘打工 → VA-11 HALL-A crossover shift (host side).
 *
 * The shift itself lives in ./va11-crossover/ (local only, not in the repo) and is
 * opened full screen in a same-origin iframe. Its game art and worldbook are copied
 * into that folder by va11-crossover/tools/import-va11-assets.mjs. When the folder or
 * its art is missing, the job simply reports itself unavailable.
 *
 * Messages (source 'va11-crossover'):
 *   frame → host  va11FrameHello / va11FrameReady / va11AiRequest / va11ShiftProgress / va11ShiftResult / va11ShiftQuit / va11ShiftError
 *   host → frame  va11ShiftInit / va11AiReply
 *
 * The × button only steps out: the frame reports its progress (va11ShiftProgress) and the
 * host keeps the latest snapshot, so the same night can be picked up again (options.resume).
 *
 * AI requests are run here with the sandbox's own connection settings, so keys never
 * reach the frame.
 */
const SOURCE = 'va11-crossover';
const SHIFT_URL = './va11-crossover/shift.html?v=20261210-va11-ai';
const PROBES = ['./va11-crossover/shift.html', './va11-crossover/assets/characters-manifest.json'];

let availability = null;
let active = null;

/** Resolves true when both the shift page and the local VA-11 art are served. */
export function checkVa11Available({ fetchImpl = globalThis.fetch, refresh = false } = {}) {
  if (!availability || refresh) {
    availability = Promise.all(PROBES.map((url) => fetchImpl(url, { method: 'HEAD', cache: 'no-store' })
      .then((response) => response.ok)
      .catch(() => false)))
      .then((results) => results.every(Boolean));
  }
  return availability;
}

export function va11ShiftActive() {
  return Boolean(active);
}

/** Chance that a 初星 idol wanders into the bar on a later visit (never the first night). */
export const VA11_CAMEO_CHANCE = 0.4;

/**
 * Pick tonight's idol cameo, or null. Idols the producer has met are preferred, and a signed
 * lead idol (isProduced) is three times as likely.
 * @param {object} options
 * @param {{id:string, name:string}[]} options.cast
 * @param {Record<string, {met?:boolean, isProduced?:boolean}>} [options.roster]
 * @param {number} options.visits     this visit's number (1 = first)
 * @param {() => number} [options.random]
 */
export function pickVa11Cameo({ cast = [], roster = {}, visits = 1, random = Math.random, chance = VA11_CAMEO_CHANCE } = {}) {
  if (visits < 2 || !cast.length || random() >= chance) return null;
  const met = cast.filter((idol) => roster[idol.id]?.met || roster[idol.id]?.isProduced);
  const pool = (met.length ? met : cast).map((idol) => ({ idol, weight: roster[idol.id]?.isProduced ? 3 : 1 }));
  let roll = random() * pool.reduce((sum, item) => sum + item.weight, 0);
  const hit = pool.find((item) => (roll -= item.weight) < 0) || pool[pool.length - 1];
  const entry = roster[hit.idol.id] || {};
  return { code: hit.idol.id, name: hit.idol.name, isLead: Boolean(entry.isProduced), met: Boolean(entry.met || entry.isProduced) };
}

const LORE_WANTED = [/人格|核心|设定|人设|轮廓/, /说话|口吻|口癖/, /外貌|形象/];
const LORE_SKIPPED = /First Live|NIA|N\.I\.A|NSFW|好感|EJS|写作|阶段/;

/**
 * The idol's own persona entries from the 初星学园 worldbook (comment "名字 · 角色人格" and the
 * like), core persona first, then speech, then looks; at most `max` characters.
 */
export function va11IdolLore(entries, name, { userName = '制作人', max = 2200 } = {}) {
  const own = (Array.isArray(entries) ? entries : []).filter((entry) => {
    const [who, topic = ''] = String(entry?.comment || '').split('·').map((part) => part.trim());
    return who === name && !LORE_SKIPPED.test(topic) && LORE_WANTED.some((pattern) => pattern.test(topic));
  });
  const rank = (entry) => {
    const topic = String(entry.comment).split('·')[1] || '';
    const index = LORE_WANTED.findIndex((pattern) => pattern.test(topic));
    return index < 0 ? LORE_WANTED.length : index;
  };
  let text = '';
  for (const entry of own.sort((a, b) => rank(a) - rank(b))) {
    const content = String(entry.content || '').replace(/\{\{user\}\}/gi, userName).replace(/\{\{char\}\}/gi, name).trim();
    if (!content) continue;
    const next = text ? `${text}\n\n${content}` : content;
    if (next.length > max) {
      if (!text) text = content.slice(0, max);
      break;
    }
    text = next;
  }
  return text;
}

/**
 * Open the shift. Returns false if one is already running.
 * @param {object} options
 * @param {string} [options.producerName]
 * @param {number} [options.day]
 * @param {boolean} [options.firstVisit]
 * @param {number} [options.visits]        this visit's number (1 = first)
 * @param {string} [options.producerBio]
 * @param {string} [options.leadIdol]
 * @param {{ready:boolean, request:(messages:object[], signal:AbortSignal) => Promise<string>}} [options.ai]
 * @param {object|null} [options.resume]           a snapshot from onProgress: continue that night
 * @param {object|null} [options.cameo]            { code, name, relation, lore }: a 初星 idol who wanders in
 * @param {(snapshot:object) => void} [options.onProgress]  latest resumable state of the shift
 * @param {(result:object) => void} [options.onFinish]  wages collected at the results screen
 * @param {(reason:string) => void} [options.onQuit]    'quit' (clocked out, nobody served) or 'forced' (stepped out with ×)
 */
export function startVa11Shift({ producerName = '', producerBio = '', leadIdol = '', day = 1, visits = 1, firstVisit = true, ai = null, resume = null, cameo = null, onProgress = null, onFinish = null, onQuit = null } = {}) {
  if (active) return false;
  const root = document.createElement('div');
  root.className = 'va11x';
  root.innerHTML = `<iframe class="va11x-frame" title="VA-11 HALL-A 神秘打工" allow="autoplay; fullscreen"></iframe>
    <button type="button" class="va11x-close" aria-label="暂时离开（进度保留）" title="暂时离开，今晚还能回来接着上班">×</button>`;
  document.body.append(root);
  document.documentElement.classList.add('va11x-open');
  const frame = root.querySelector('iframe');
  let done = false;
  const aborter = new AbortController();

  const send = (type, payload = {}) => frame.contentWindow?.postMessage({ source: SOURCE, type, ...payload }, window.location.origin);
  const init = () => send('va11ShiftInit', { producerName, producerBio, leadIdol, day, visits, firstVisit, aiReady: Boolean(ai?.ready), resume: resume || null, cameo: cameo || null });

  async function runAi(id, messages) {
    try {
      if (!ai?.ready) throw new Error('沙盒里还没有配置 AI 接口');
      const text = await ai.request(Array.isArray(messages) ? messages : [], aborter.signal);
      if (!done) send('va11AiReply', { id, ok: true, text });
    } catch (error) {
      if (!done) send('va11AiReply', { id, ok: false, error: String(error?.message || error) });
    }
  }

  function close(reason, result = null) {
    if (done) return;
    done = true;
    aborter.abort();
    window.removeEventListener('message', onMessage);
    document.removeEventListener('keydown', blockKeys, true);
    root.classList.add('is-leaving');
    document.documentElement.classList.remove('va11x-open');
    setTimeout(() => root.remove(), 380);
    active = null;
    if (result) onFinish?.(result);
    else onQuit?.(reason);
  }

  function onMessage(event) {
    if (event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
    const data = event.data || {};
    if (data.source !== SOURCE) return;
    if (data.type === 'va11FrameHello') init();
    if (data.type === 'va11FrameReady') frame.focus();
    if (data.type === 'va11AiRequest' && data.id) runAi(String(data.id), data.messages);
    if (data.type === 'va11ShiftProgress' && data.snapshot && typeof data.snapshot === 'object') onProgress?.(data.snapshot);
    if (data.type === 'va11ShiftResult') close('finish', data.result || {});
    if (data.type === 'va11ShiftQuit') close('quit');
    if (data.type === 'va11ShiftError') root.classList.add('has-error');
  }

  // The sandbox page owns global shortcuts (chat box, map, phone); keep them quiet while the bar is open.
  // Typing in the sandbox's settings dialog (opened over the bar) still goes through.
  function blockKeys(event) {
    if (event.target === frame) return;
    if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (event.key === 'Escape') return;
    event.stopPropagation();
  }

  window.addEventListener('message', onMessage);
  document.addEventListener('keydown', blockKeys, true);
  root.querySelector('.va11x-close').addEventListener('click', () => close('forced'));
  frame.addEventListener('load', init);
  frame.src = SHIFT_URL;
  requestAnimationFrame(() => root.classList.add('is-open'));
  active = { root, close };
  return true;
}
