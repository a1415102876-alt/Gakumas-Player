import { listBeatJobs, loadBeatJob } from '../beat-local-jobs.js?v=20261214-browser-jobs-v1';
import { BeatPlayerApp } from '../beat-player.js?v=20261214-editor-player-v1';
import { writeBeatAudioVolumes } from '../beat-audio.js';
import { setLivePictureOptions } from '../live-portrait.js?v=20261214-editor-player-v1';
import { createLocalChatBridge, normalizeChatReply, playerChatScene } from '../beat-chat.js?v=20261215-thought-sig-v1';
import { createChatMemoryPanel } from './chat-memory-panel.js?v=20261107-chat-memory-v1';
import { mountResourceMonitor } from '../resource-monitor.js?v=20261108-resource-monitor-v1';
import { loadTavernWorldbook } from '../worldbook-scan.js?v=20261024-worldbook-v1';
import { applyFishTtsSettings, fishTtsStatus, resolveFishTtsSettings } from '../free-chat-tts.js?v=irodori-tts-v1';
import { createIrodoriSpeech, IRODORI_CHARACTERS, readIrodoriConnection, readIrodoriVoices, saveIrodoriConnection, saveIrodoriVoices } from '../irodori-tts.js?v=irodori-connection-v1';
import { SANDBOX_CHAT_SETTINGS_KEY, buildSandboxChatSettings, mergeStoredChatSettings, readStoredFreeChatSettings } from '../sandbox/sandbox-chat.js?v=20261216-gemini-toggle-v1';
import { aaLevel } from '../gakumas-aa.js?v=20261105-aa-level-v1';
import { SANDBOX_PICTURE_KEY, normalizeSandboxPicture } from '../sandbox/sandbox-picture.js?v=20261214-editor-player-v1';
import { buildWeirdContinuationPrompt, buildWeirdScriptPrompt, compactGeneratedBeatStaging, extractClosedBeatScript, normalizeWeirdLanguage, prepareDirectBeatScript, prepareGeneratedJapaneseScript, stripProducerTts, WEIRD_SCRIPT_MODE } from '../sandbox/sandbox-weird-script.js?v=20261214-editor-player-v2';
import { clearCustomBackground, loadCustomBackgroundImage, prepareCustomBackgroundFile, readCustomBackground, saveCustomBackground, setCustomBackgroundEnabled } from '../custom-background.js?v=20261112-custom-background-v3';
import { appendBeatScript, GP_MODE, gpModeCopy, gpModeUsesAi, normalizeGpMode, readFullScriptFile, readGpDraft, summarizeBeatScript, writeGpDraft } from './gakumas-player-model.js?v=full-script-import-v1';

const field = id => document.getElementById(id);
const volumeInputs = document.querySelectorAll('[data-beat-volume]');
const EDITOR_RESULT_KEY = 'hatsuBeatEditorResult';
const EDITOR_RESULT_NAME_KEY = 'hatsuBeatEditorResultName';
const PRODUCER_VOICE_KEY = 'hatsuProducerVoiceEnabledV1';
const OUTPUT_LANGUAGE_KEY = 'hatsuWeirdOutputLanguageV1';
const EXPERIMENTAL_3D_KEY = 'hatsuWeirdExperimental3dV1';
const CANCELLED_MESSAGE = '已取消闲聊生成';

function readExperimental3dStaging() {
  try { return localStorage.getItem(EXPERIMENTAL_3D_KEY) === 'true'; } catch { return false; }
}

function writeExperimental3dStaging(enabled) {
  try { localStorage.setItem(EXPERIMENTAL_3D_KEY, enabled ? 'true' : 'false'); } catch {}
}

function readProducerVoiceEnabled() {
  try {
    const raw = localStorage.getItem(PRODUCER_VOICE_KEY);
    return raw === null ? true : raw !== 'false';
  } catch {
    return true;
  }
}

function writeProducerVoiceEnabled(enabled) {
  try { localStorage.setItem(PRODUCER_VOICE_KEY, enabled ? 'true' : 'false'); } catch {}
}

function readOutputLanguage() {
  try { return normalizeWeirdLanguage(localStorage.getItem(OUTPUT_LANGUAGE_KEY)); } catch { return 'zh'; }
}

function writeOutputLanguage(lang) {
  try { localStorage.setItem(OUTPUT_LANGUAGE_KEY, normalizeWeirdLanguage(lang)); } catch {}
}

const localPlayer = location.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(location.hostname);

const worldbookCache = new Map();
const worldbookPromises = new Map();
let worldbook = [];
let irodoriDraft = {};
let irodoriCheck = null;

function selectedChatIdolName() {
  const select = field('chatIdolSelect');
  return select?.selectedOptions?.[0]?.textContent?.trim() || '藤田琴音';
}

const bridge = createLocalChatBridge({
  getSettings: () => ({ ...buildSandboxChatSettings(readStoredFreeChatSettings(), {
    idolName: selectedChatIdolName(),
    worldbookEntries: worldbook,
  }), producerProfile: chatMemory.profile() }),
  loadHistory: (idol, query) => chatMemory.context(idol, query),
  onExchange: (idol, exchange) => chatMemory.remember(idol, exchange),
  onHistoryError: (error, action) => chatMemory.reportError(error, action),
});

const chatMemory = createChatMemoryPanel({
  selectedIdol: selectedChatIdolName,
  isBusy: () => Boolean(app.chatState?.pending),
  onClear: idol => bridge.clear(idol),
  onError: message => showToast(message),
});

function readPicture() {
  try {
    return normalizeSandboxPicture(JSON.parse(localStorage.getItem(SANDBOX_PICTURE_KEY) || '{}'));
  } catch {
    return normalizeSandboxPicture(null);
  }
}

const picture = readPicture();
setLivePictureOptions(picture);
applyDialogueFontSize(picture.dialogueFontSize);
applyFishTtsSettings(resolveFishTtsSettings(), {
  irodori: localPlayer ? createIrodoriSpeech(readIrodoriVoices(), undefined, readIrodoriConnection()) : null,
  onError: message => showToast(String(message || '角色语音播放失败')),
});

const app = new BeatPlayerApp(document, { loadSample: false, chatBridge: bridge, producerVoiceEnabled: readProducerVoiceEnabled() });
app.chatBackground = () => playerChatScene().background;
if (field('gpGenerateProducerVoice')) {
  field('gpGenerateProducerVoice').checked = readProducerVoiceEnabled();
  field('gpGenerateProducerVoice').addEventListener('change', (e) => {
    const on = Boolean(e.target.checked);
    writeProducerVoiceEnabled(on);
    app.setProducerVoiceEnabled(on);
    if (field('gpProducerVoiceEnabled')) field('gpProducerVoiceEnabled').checked = on;
  });
}
if (field('gpOutputLanguage')) {
  field('gpOutputLanguage').value = readOutputLanguage();
  field('gpOutputLanguage').addEventListener('change', (e) => { writeOutputLanguage(e.target.value); });
}
if (field('gpExperimental3dStaging')) {
  field('gpExperimental3dStaging').checked = readExperimental3dStaging();
  field('gpExperimental3dStaging').addEventListener('change', (e) => {
    writeExperimental3dStaging(Boolean(e.target.checked));
  });
}
app.chatContext = () => playerChatScene().context;
const resourceMonitor = mountResourceMonitor({
  app,
  button: field('gpPlayerResourceBtn'),
  panel: field('gpResourceMonitor'),
  closeButton: field('gpResourceCloseBtn'),
  summary: field('gpResourceSummary'),
  rows: field('gpResourceRows'),
  status: field('gpResourceStatus'),
});
app.resourceMonitor = resourceMonitor;
if (new URLSearchParams(location.search).get('gpu-debug') === '1') resourceMonitor.open();
const updateBeatPlayButton = app.updatePlayButton.bind(app);
app.updatePlayButton = () => {
  updateBeatPlayButton();
  syncAutoButton();
};

const view = {
  mode: GP_MODE.FULL,
  phase: 'compose',
  busy: false,
  controller: null,
  continuable: false,
  scriptName: '',
  saveTimer: null,
  toastTimer: null,
};
let savedJobsController = null;

function showToast(message) {
  const toast = field('gpToast');
  if (!toast) return;
  toast.textContent = String(message || '');
  toast.hidden = false;
  toast.classList.remove('is-visible');
  void toast.offsetWidth;
  toast.classList.add('is-visible');
  clearTimeout(view.toastTimer);
  view.toastTimer = setTimeout(() => {
    toast.classList.remove('is-visible');
    view.toastTimer = setTimeout(() => { toast.hidden = true; }, 260);
  }, 2400);
}

function setStatus(id, message = '', tone = '') {
  const node = field(id);
  if (!node) return;
  node.textContent = String(message || '');
  node.dataset.tone = tone;
}

function persistDraft() {
  clearTimeout(view.saveTimer);
  view.saveTimer = setTimeout(flushDraft, 240);
}

function flushDraft() {
  clearTimeout(view.saveTimer);
  writeGpDraft({
    mode: view.mode,
    input: field('gpInput').value,
    japaneseText: field('gpJapaneseText').value,
    script: field('gpScript').value,
    scriptName: view.scriptName,
  });
}

function syncSteps() {
  const hasScript = summarizeBeatScript(field('gpScript')?.value).count > 0;
  const current = view.phase === 'play' ? 'play' : (hasScript ? 'script' : 'input');
  const order = ['input', 'script', 'play'];
  document.querySelectorAll('.gp-steps [data-step]').forEach((item) => {
    const index = order.indexOf(item.dataset.step);
    const active = order.indexOf(current);
    item.classList.toggle('is-current', index === active);
    item.classList.toggle('is-done', index < active);
    if (index === active) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
}

function syncScriptSummary() {
  const script = field('gpScript');
  const summary = summarizeBeatScript(script?.value);
  field('gpScriptTitle').textContent = view.scriptName || 'Beat 脚本';
  field('gpSavedJobsBtn').disabled = view.busy;
  const count = field('gpScriptCount');
  if (count) {
    count.textContent = `${summary.count} Beat`;
    count.classList.toggle('is-ready', summary.ready);
  }
  const play = field('gpPlayBtn');
  if (play) play.disabled = view.busy || !summary.count;
  const copy = field('gpCopyBtn');
  if (copy) copy.disabled = !String(script?.value || '').trim();
  const clear = field('gpClearBtn');
  if (clear) clear.disabled = view.busy || !String(script?.value || '').trim();
  const continueButton = field('gpContinueBtn');
  if (continueButton) {
    continueButton.hidden = !(view.continuable && gpModeUsesAi(view.mode) && summary.count);
    continueButton.disabled = view.busy;
  }
  if (!view.busy) setStatus('gpScriptStatus', summary.message, summary.hasOpenBeat ? 'warn' : (summary.ready ? 'ok' : ''));
  syncSteps();
  return summary;
}

function syncInputCount() {
  const input = field('gpInput');
  const count = field('gpInputCount');
  if (count) count.textContent = `${String(input?.value || '').length.toLocaleString('zh-CN')} 字`;
}

function bindScriptImport(buttonId, fileId, targetId, language) {
  const picker = field(fileId);
  const target = field(targetId);
  let revision = 0;
  target.addEventListener('input', () => {
    revision++;
    if (view.mode === GP_MODE.FULL && view.continuable) {
      view.continuable = false;
      syncScriptSummary();
    }
    syncInputCount();
    persistDraft();
  });
  field(buttonId).addEventListener('click', () => picker.click());
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    const request = ++revision;
    const isCurrent = () => request === revision && view.mode === GP_MODE.FULL && !view.busy;
    try {
      const text = await readFullScriptFile(file);
      if (!isCurrent()) return;
      target.value = text;
      target.dispatchEvent(new Event('input'));
      setStatus('gpComposeStatus', `已导入${language}文案「${file.name}」。`, 'ok');
    } catch (error) {
      if (isCurrent()) setStatus('gpComposeStatus', error.message || '文案导入失败。', 'error');
    }
  });
}

function syncMode() {
  const copy = gpModeCopy(view.mode);
  const ai = gpModeUsesAi(view.mode);
  const editor = view.mode === GP_MODE.EDITOR;
  const chat = view.mode === GP_MODE.CHAT;
  document.querySelectorAll('[data-gp-mode]').forEach((button) => {
    const selected = button.dataset.gpMode === view.mode;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-checked', selected ? 'true' : 'false');
    button.tabIndex = selected ? 0 : -1;
    button.disabled = view.busy && !selected;
  });
  document.body.dataset.mode = view.mode;
  const inputCard = field('gpInputCard');
  const editorCard = field('gpEditorCard');
  const chatCard = field('gpChatCard');
  const scriptPanel = field('gpScriptPanel');
  if (inputCard) inputCard.hidden = !ai;
  if (editorCard) editorCard.hidden = !editor;
  if (chatCard) chatCard.hidden = !chat;
  if (scriptPanel) scriptPanel.hidden = chat;
  const full = view.mode === GP_MODE.FULL;
  field('gpChineseImport').hidden = !full;
  field('gpJapaneseSource').hidden = !full;
  for (const id of ['gpImportChinese', 'gpImportJapanese', 'gpJapaneseText']) field(id).disabled = view.busy;
  if (ai) {
    field('gpInputTitle').textContent = view.mode === GP_MODE.EXPAND ? '故事大纲' : '完整文案';
    field('gpInputEnglish').textContent = copy.english;
    field('gpInputSummary').textContent = copy.summary;
    const input = field('gpInput');
    input.placeholder = copy.placeholder;
    input.setAttribute('aria-labelledby', full ? 'gpChineseLabel' : 'gpInputTitle');
    input.disabled = view.busy;
  }
  const generate = field('gpGenerateBtn');
  if (generate) {
    generate.classList.toggle('is-busy', view.busy);
    generate.querySelector('span').textContent = view.busy ? '取消生成' : copy.action;
  }
  const enterChatButton = field('gpEnterChatBtn');
  if (enterChatButton) {
    enterChatButton.disabled = view.busy;
    enterChatButton.querySelector('span').textContent = view.busy && chat ? '正在读取' : '进入教室';
  }
  const script = field('gpScript');
  if (script) script.readOnly = view.busy;
  ['gpScriptEditorBtn', 'gpOpenEditorBtn'].forEach((id) => {
    const button = field(id);
    if (button) button.disabled = view.busy;
  });
  syncScriptSummary();
}

function setMode(mode) {
  if (view.busy) return;
  const next = normalizeGpMode(mode);
  if (next !== view.mode) view.continuable = false;
  view.mode = next;
  setStatus('gpComposeStatus', '');
  syncMode();
  persistDraft();
}

function chatSettingsReady() {
  const stored = readStoredFreeChatSettings();
  return Boolean(String(stored.baseUrl || '').trim() && String(stored.model || '').trim());
}

async function ensureWorldbook({ experimental3d = false } = {}) {
  const bookName = experimental3d ? '初星学园' : '初星学园-classic';
  if (worldbookCache.has(bookName)) {
    worldbook = worldbookCache.get(bookName);
    return worldbook;
  }
  if (!worldbookPromises.has(bookName)) {
    worldbookPromises.set(bookName, loadTavernWorldbook(bookName)
      .catch(() => (bookName !== '初星学园' ? loadTavernWorldbook('初星学园') : []))
      .catch(() => []));
  }
  const loaded = await worldbookPromises.get(bookName);
  const filtered = (Array.isArray(loaded) ? loaded : []).filter(entry => String(entry?.comment || '') !== '编年史');
  worldbookCache.set(bookName, filtered);
  worldbook = filtered;
  return filtered;
}

async function generate({ continuation = false } = {}) {
  if (view.busy) {
    view.controller?.abort();
    return;
  }
  if (!gpModeUsesAi(view.mode)) return;
  const input = field('gpInput');
  const script = field('gpScript');
  const text = String(input?.value || '').trim();
  const existing = String(script?.value || '').trim();
  if (!continuation && !text) {
    setStatus('gpComposeStatus', view.mode === GP_MODE.EXPAND ? '先写下故事大纲。' : '请先粘贴或导入中文文案。', 'warn');
    input?.focus();
    return;
  }
  if (!chatSettingsReady()) {
    setStatus('gpComposeStatus', '还没有填写 AI 接口，请先在设置里填写 API 地址和模型。', 'warn');
    openSettings();
    return;
  }
  const copy = gpModeCopy(view.mode);
  view.busy = true;
  view.controller = new AbortController();
  syncMode();
  setStatus('gpComposeStatus', continuation ? '正在续写后面的 Beat……' : copy.busy, 'busy');
  setStatus('gpScriptStatus', continuation ? '续写完成后会接在现有脚本后面。' : '生成完成后，完整的 Beat 脚本会出现在这里。', 'busy');
  document.body.classList.add('is-generating');
  const normalizeOptions = { preserveBackground: true, preserveStaging: true };
  const closedExisting = extractClosedBeatScript(existing);
  const expanding = view.mode === GP_MODE.EXPAND;
  const japaneseText = expanding ? '' : field('gpJapaneseText').value.trim();
  const generateProducerVoice = field('gpGenerateProducerVoice') ? field('gpGenerateProducerVoice').checked : readProducerVoiceEnabled();
  const outputLanguage = normalizeWeirdLanguage(field('gpOutputLanguage')?.value || readOutputLanguage());
  const experimental3d = field('gpExperimental3dStaging') ? field('gpExperimental3dStaging').checked : readExperimental3dStaging();
  const irodoriCharacters = app.tts?.getIrodoriCharacters?.();
  const prompt = continuation
    ? buildWeirdContinuationPrompt({
      completedScript: closedExisting.script,
      completedCount: closedExisting.count,
      lastBackground: closedExisting.lastBackground,
      style: expanding,
      text,
      japaneseText,
      irodoriCharacters,
      producerVoice: generateProducerVoice,
      language: outputLanguage,
      experimental3d,
    })
    : buildWeirdScriptPrompt({
      mode: expanding ? WEIRD_SCRIPT_MODE.EXPAND : WEIRD_SCRIPT_MODE.FULL,
      text,
      japaneseText,
      irodoriCharacters,
      producerVoice: generateProducerVoice,
      language: outputLanguage,
      experimental3d,
    });
  const bridgeOptions = {
    timeoutMs: 300000,
    maxTokensLimit: 48000,
    useWorldbook: false,
    useHistory: false,
    systemPrompt: '',
    characterName: '',
    requestProtocol: 'standard',
    normalizeOptions,
    signal: view.controller.signal,
  };
  try {
    if (view.mode === GP_MODE.EXPAND) {
      bridgeOptions.useWorldbook = true;
      bridgeOptions.worldbookEntries = await ensureWorldbook({ experimental3d });
    }
    const payload = await bridge.send(prompt, bridgeOptions);
    const raw = String(payload?.rawText || payload?.text || '');
    const normalized = normalizeChatReply(raw, normalizeOptions);
    if (!normalized.ok) {
      const error = new Error(normalized.error || '生成结果不是可播放的 Beat。');
      error.rawText = raw;
      throw error;
    }
    const closed = extractClosedBeatScript(normalized.script);
    if (!closed.count) throw Object.assign(new Error('没有收到完整的 Beat，请重试。'), { rawText: raw });
    const prepared = prepareGeneratedJapaneseScript(closed.script, japaneseText);
    const compacted = compactGeneratedBeatStaging(prepared, continuation ? closedExisting : undefined);
    const generated = generateProducerVoice ? compacted : stripProducerTts(compacted);
    script.value = continuation ? appendBeatScript(closedExisting.script, generated) : generated;
    if (!continuation) view.scriptName = '';
    view.continuable = closed.hasOpenBeat;
    setStatus('gpComposeStatus', continuation ? `已续写 ${closed.count} 个 Beat。` : `已生成 ${closed.count} 个 Beat，确认脚本后点击“开始播放”。`, 'ok');
    revealScriptPanel();
  } catch (error) {
    const aborted = error?.message === CANCELLED_MESSAGE || view.controller?.signal.aborted;
    const raw = String(error?.rawText || '');
    const closed = raw ? extractClosedBeatScript(raw) : { script: '', count: 0 };
    if (closed.count > 0) {
      let prepared;
      try {
        prepared = prepareGeneratedJapaneseScript(closed.script, japaneseText);
      } catch (validationError) {
        setStatus('gpComposeStatus', validationError.message, 'error');
        return;
      }
      const compacted = compactGeneratedBeatStaging(prepared, continuation ? closedExisting : undefined);
      const generated = generateProducerVoice ? compacted : stripProducerTts(compacted);
      script.value = continuation ? appendBeatScript(closedExisting.script, generated) : generated;
      if (!continuation) view.scriptName = '';
      view.continuable = true;
      setStatus('gpComposeStatus', `已收到 ${closed.count} 个完整 Beat，输出被截断，可以继续生成。`, 'warn');
      revealScriptPanel();
    } else if (aborted) {
      setStatus('gpComposeStatus', '已取消生成。', '');
    } else {
      setStatus('gpComposeStatus', String(error?.message || error || '生成失败，请重试。'), 'error');
    }
  } finally {
    view.controller = null;
    view.busy = false;
    document.body.classList.remove('is-generating');
    syncMode();
    persistDraft();
  }
}

function revealScriptPanel() {
  const panel = field('gpScriptPanel');
  if (!panel || window.matchMedia?.('(min-width: 1080px)').matches) return;
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function openEditor() {
  if (view.busy) return;
  flushDraft();
  sessionStorage.setItem('hatsuBeatEditorSource', String(field('gpScript')?.value || '').trim());
  sessionStorage.setItem('hatsuBeatEditorName', view.scriptName);
  sessionStorage.setItem('hatsuBeatEditorReturn', `${location.pathname}${location.search}`);
  location.href = './beat-editor.html?from=gakumas-player';
}

function consumeEditorResult() {
  const result = sessionStorage.getItem(EDITOR_RESULT_KEY);
  if (result == null) return false;
  sessionStorage.removeItem(EDITOR_RESULT_KEY);
  view.scriptName = sessionStorage.getItem(EDITOR_RESULT_NAME_KEY) || '';
  sessionStorage.removeItem(EDITOR_RESULT_NAME_KEY);
  const script = field('gpScript');
  if (script) script.value = result;
  view.continuable = false;
  showToast('已从可视化编辑器载入脚本。');
  return true;
}

async function openSavedBeatJobs() {
  if (!localPlayer || view.busy) return;
  const dialog = field('gpSavedJobs');
  if (dialog.open) return;
  const select = field('gpSavedJob');
  const load = field('gpLoadJobBtn');
  savedJobsController?.abort();
  const controller = new AbortController();
  savedJobsController = controller;
  select.replaceChildren();
  select.disabled = true;
  load.disabled = true;
  setStatus('gpSavedJobsStatus', '正在读取脚本列表…', 'busy');
  dialog.showModal();
  try {
    const jobs = await listBeatJobs({ signal: controller.signal });
    if (controller.signal.aborted || !dialog.open) return;
    select.replaceChildren(...jobs.map(({ name }) => new Option(name, name)));
    if (jobs.some(job => job.name === view.scriptName)) select.value = view.scriptName;
    select.disabled = jobs.length === 0;
    load.disabled = select.disabled;
    setStatus('gpSavedJobsStatus', jobs.length ? '' : '还没有保存的脚本。');
  } catch (error) {
    if (!controller.signal.aborted) setStatus('gpSavedJobsStatus', error.message, 'error');
  }
}

function applySavedBeatJob(name, source) {
  field('gpScript').value = source;
  view.scriptName = name;
  view.continuable = false;
  if (view.mode === GP_MODE.CHAT) setMode(GP_MODE.EDITOR);
  syncScriptSummary();
  flushDraft();
  revealScriptPanel();
}

async function loadSelectedBeatJob(event) {
  event.preventDefault();
  const dialog = field('gpSavedJobs');
  const select = field('gpSavedJob');
  const load = field('gpLoadJobBtn');
  const controller = savedJobsController;
  if (!dialog.open || load.disabled || !select.value || !controller) return;
  const name = select.value;
  select.disabled = true;
  load.disabled = true;
  setStatus('gpSavedJobsStatus', '正在载入脚本…', 'busy');
  try {
    const source = await loadBeatJob(name, { signal: controller.signal });
    if (controller.signal.aborted || !dialog.open) return;
    dialog.close();
    applySavedBeatJob(name, source);
  } catch (error) {
    if (!controller.signal.aborted) {
      select.disabled = false;
      load.disabled = false;
      setStatus('gpSavedJobsStatus', error.message, 'error');
    }
  }
}

async function copyScript() {
  const script = field('gpScript');
  const text = String(script?.value || '');
  if (!text.trim()) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    script.select();
    document.execCommand?.('copy');
    script.setSelectionRange(0, 0);
  }
  showToast('Beat 脚本已复制。');
}

function clearScript() {
  if (view.busy) return;
  const script = field('gpScript');
  if (!script?.value.trim()) return;
  script.value = '';
  view.scriptName = '';
  view.continuable = false;
  syncScriptSummary();
  persistDraft();
  showToast('脚本已清空。');
}

function resizeStage() {
  const entries = app.director?.allEntries?.();
  entries?.forEach(entry => entry?.player?.resize?.());
}

const CHROME_HIDE_MS = 1000;
const CHROME_REVEAL_PX = 96;
let chromeTimer = null;

function showPlayerChrome() {
  clearTimeout(chromeTimer);
  chromeTimer = null;
  field('gpPlayerChrome')?.classList.remove('is-hidden');
}

function schedulePlayerChromeHide() {
  if (chromeTimer != null) return;
  chromeTimer = setTimeout(() => {
    chromeTimer = null;
    if (!stageOpen()) return;
    const chrome = field('gpPlayerChrome');
    if (!chrome || chrome.contains(document.activeElement)) return;
    chrome.classList.add('is-hidden');
  }, CHROME_HIDE_MS);
}

function stageOpen() {
  return view.phase === 'play' || view.phase === 'chat';
}

function playerPointerInChrome(event) {
  const player = field('gpPlayer');
  const chrome = field('gpPlayerChrome');
  if (!player || !chrome || !stageOpen()) return;
  const fromTop = event.clientY - player.getBoundingClientRect().top;
  const inZone = fromTop <= CHROME_REVEAL_PX || chrome.contains(event.target);
  if (!inZone) {
    schedulePlayerChromeHide();
    return;
  }
  showPlayerChrome();
  if (event.pointerType === 'touch') schedulePlayerChromeHide();
}

function setPhase(phase) {
  view.phase = phase;
  document.body.dataset.phase = phase;
  const player = field('gpPlayer');
  if (player) {
    player.hidden = !stageOpen();
    player.classList.toggle('is-chat', phase === 'chat');
  }
  const chatBar = field('gpChatBar');
  if (chatBar) chatBar.hidden = phase !== 'chat';
  if (stageOpen()) {
    showPlayerChrome();
    schedulePlayerChromeHide();
  } else {
    clearTimeout(chromeTimer);
    chromeTimer = null;
    field('gpPlayerChrome')?.classList.remove('is-hidden');
  }
  syncSteps();
  requestAnimationFrame(resizeStage);
}

function syncAutoButton() {
  const button = field('gpAutoBtn');
  if (!button) return;
  const playing = Boolean(app.state.playing) && stageOpen();
  button.setAttribute('aria-pressed', playing ? 'true' : 'false');
  button.querySelector('span').textContent = playing ? '暂停' : '自动';
}

function toggleAutoplay() {
  if (!stageOpen()) return;
  if (app.state.playing) {
    app.clearTimer();
    app.state.playing = false;
    app.updatePlayButton();
    return;
  }
  const auto = field('beatAutoPlay');
  if (auto) auto.checked = true;
  app.state.playing = true;
  app.updatePlayButton();
  void app.goTo(app.state.current < 0 ? 0 : app.state.current, { autoplay: true });
}

async function play() {
  if (view.busy || view.phase === 'play') return;
  const prepared = prepareDirectBeatScript(field('gpScript')?.value);
  if (!prepared.ok) {
    setStatus('gpScriptStatus', prepared.error, 'error');
    field('gpScript')?.focus();
    return;
  }
  flushDraft();
  if (!app.ensureRenderer()) {
    setStatus('gpScriptStatus', app.renderUnavailable, 'error');
    return;
  }
  setPhase('play');
  app.stop();
  app.setDialogueRevealEnabled?.(false);
  field('beatSpeaker').textContent = '';
  field('beatText').textContent = '';
  app.elements.script.value = prepared.script;
  app.compile({ scriptName: view.scriptName });
  if (!app.compiled.beats.length) {
    leavePlayer();
    setStatus('gpScriptStatus', '脚本没有可播放的 Beat，请检查格式。', 'error');
    return;
  }
  const ready = await app.preloadPromise.catch(() => false);
  if (view.phase !== 'play') return;
  if (!ready) {
    leavePlayer();
    setStatus('gpScriptStatus', 'Beat 资源没有准备好，请重试。', 'error');
    return;
  }
  app.setDialogueRevealEnabled?.(true);
  await app.goTo(0, { autoplay: false });
  field('beatDialogueCard')?.focus({ preventScroll: true });
}

function leavePlayer() {
  if (!stageOpen()) return;
  const chatting = view.phase === 'chat';
  app.setDialogueRevealEnabled?.(false);
  if (chatting && app.chatState?.active) app.exitChatMode();
  else app.stop();
  setPhase('compose');
  syncScriptSummary();
  (chatting ? field('gpEnterChatBtn') : field('gpPlayBtn'))?.focus({ preventScroll: true });
}

async function enterChat() {
  if (view.busy || view.phase === 'chat') return;
  if (view.mode !== GP_MODE.CHAT) setMode(GP_MODE.CHAT);
  view.busy = true;
  syncMode();
  setStatus('gpComposeStatus', '正在读取世界书……', 'busy');
  try {
    await ensureWorldbook();
  } finally {
    view.busy = false;
    syncMode();
  }
  if (view.mode !== GP_MODE.CHAT) return;
  if (!app.ensureRenderer()) {
    setStatus('gpComposeStatus', app.renderUnavailable, 'error');
    return;
  }
  setStatus('gpComposeStatus', '');
  setPhase('chat');
  app.enterChatMode(field('chatIdolSelect')?.value || 'kotone');
  app.fixedCameraOptions = { layout: 'home-home', zoom: 1 };
  field('chatInput')?.focus({ preventScroll: true });
}

function selectedAa() {
  return document.querySelector('input[name="gpAa"]:checked')?.value || readPicture().aa;
}

function writeAaNote(id) {
  const note = field('gpAaNote');
  const level = aaLevel(id);
  if (note) note.textContent = level.note;
}

function syncAaControls(id) {
  const level = aaLevel(typeof id === 'string' && aaLevel(id).id === id ? id : readPicture().aa);
  document.querySelectorAll('input[name="gpAa"]').forEach((input) => {
    input.checked = input.value === level.id;
  });
  writeAaNote(level.id);
}

function savePicture(aa = selectedAa()) {
  const stored = readPicture();
  const blur = field('gpMotionBlur');
  const fontSize = field('gpDialogueFontSize');
  const picture = normalizeSandboxPicture({
    ...stored,
    aa,
    motionBlur: blur ? blur.checked : stored.motionBlur,
    dialogueFontSize: fontSize ? Number(fontSize.value) : stored.dialogueFontSize,
  });
  localStorage.setItem(SANDBOX_PICTURE_KEY, JSON.stringify(picture));
  setLivePictureOptions(picture);
  writeAaNote(picture.aa);
  applyDialogueFontSize(picture.dialogueFontSize);
  return picture;
}

// The dialogue card and the settings preview both read this variable.
function applyDialogueFontSize(size) {
  document.body.style.setProperty('--gp-dialogue-font-size', `${size}px`);
  const input = field('gpDialogueFontSize');
  if (input && Number(input.value) !== size) input.value = String(size);
  const value = field('gpDialogueFontSizeValue');
  if (value) value.textContent = `${size} px`;
}

function showVolumeValue(input) {
  const value = `${input.value}%`;
  field(`${input.id}Value`).value = value;
  input.setAttribute('aria-valuetext', value);
}

function openSettings() {
  for (const input of volumeInputs) {
    input.value = String(Math.round(app.beatAudio.volumes[input.dataset.beatVolume] * 100));
    showVolumeValue(input);
  }
  const stored = readStoredFreeChatSettings();
  field('gpApiBase').value = stored.baseUrl || '';
  field('gpApiModel').value = stored.model || '';
  field('gpApiKey').value = stored.apiKey || '';
  if (field('gpGeminiJailbreak')) field('gpGeminiJailbreak').checked = stored.requestProtocol === 'meowssiah';
  const voice = resolveFishTtsSettings();
  field('gpTtsEnabled').checked = Boolean(voice.enabled);
  if (field('gpProducerVoiceEnabled')) field('gpProducerVoiceEnabled').checked = readProducerVoiceEnabled();
  field('gpTtsProxy').value = voice.proxyUrl || '';
  field('gpTtsModel').value = voice.model || '';
  field('gpTtsKey').value = voice.apiKey || '';
  if (localPlayer) {
    resetIrodoriCheck();
    irodoriDraft = readIrodoriVoices();
    const connection = readIrodoriConnection();
    field('gpIrodoriPort').value = connection.port ?? '';
    field('gpIrodoriProtocol').value = connection.protocol || '';
    const character = field('gpIrodoriCharacter');
    const selected = character.value || IRODORI_CHARACTERS.find(({ name }) => name === app.selectedChatIdol().name)?.id;
    character.replaceChildren(...IRODORI_CHARACTERS.map(({ id, name }) => new Option(name, id)));
    if (selected) character.value = selected;
    syncIrodoriVoiceField();
  }
  const picture = readPicture();
  syncAaControls(picture.aa);
  const blur = field('gpMotionBlur');
  if (blur) blur.checked = picture.motionBlur;
  applyDialogueFontSize(picture.dialogueFontSize);
  renderCustomBgControls();
  setStatus('gpSettingsStatus', '');
  const dialog = field('gpSettings');
  if (dialog && !dialog.open) dialog.showModal();
}

function syncIrodoriVoiceField() {
  field('gpIrodoriVoice').value = irodoriDraft[field('gpIrodoriCharacter').value] || '';
}

function resetIrodoriCheck() {
  irodoriCheck?.abort();
  irodoriCheck = null;
  field('gpIrodoriCheckBtn').disabled = false;
  setStatus('gpIrodoriCheckStatus');
}

async function checkIrodoriConnection() {
  const port = field('gpIrodoriPort');
  if (irodoriCheck || !port.reportValidity()) return;
  const protocol = field('gpIrodoriProtocol').value;
  const connection = {
    ...(port.value ? { port: port.valueAsNumber } : {}),
    ...(protocol ? { protocol } : {}),
  };
  const controller = new AbortController();
  irodoriCheck = controller;
  const button = field('gpIrodoriCheckBtn');
  const status = 'gpIrodoriCheckStatus';
  button.disabled = true;
  setStatus(status, '正在检测 Irodori-TTS 连接……', 'busy');
  try {
    const response = await fetch('/api/irodori-tts/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(connection),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      redirect: 'error',
    });
    const result = await response.json().catch(() => null);
    if (controller.signal.aborted) return;
    if (!response.ok || !result?.protocol) {
      setStatus(status, result?.error || '播放器的 Irodori-TTS 检测接口不可用，请确认播放器服务已更新。', 'error');
      return;
    }
    const label = result.protocol === 'gradio' ? 'Gradio' : 'OpenAI 兼容 API';
    setStatus(status, `接口连接正常（端口 ${result.port}，${label}）。`, 'ok');
  } catch (error) {
    if (!controller.signal.aborted) {
      const message = error.name === 'TimeoutError' ? '检测连接超时，请重试。' : '无法连接播放器服务，请确认服务正在运行。';
      setStatus(status, message, 'error');
    }
  } finally {
    if (irodoriCheck === controller) {
      irodoriCheck = null;
      button.disabled = false;
    }
  }
}

function saveSettings() {
  const port = field('gpIrodoriPort');
  if (localPlayer && !port.reportValidity()) return;
  writeBeatAudioVolumes(app.beatAudio.volumes);
  const next = mergeStoredChatSettings(readStoredFreeChatSettings(), {
    baseUrl: field('gpApiBase').value,
    model: field('gpApiModel').value,
    apiKey: field('gpApiKey').value,
  }, { allowEmpty: true });
  next.requestProtocol = field('gpGeminiJailbreak')?.checked ? 'meowssiah' : 'standard';
  localStorage.setItem(SANDBOX_CHAT_SETTINGS_KEY, JSON.stringify(next));
  const previousVoice = resolveFishTtsSettings();
  const previousIrodori = localPlayer ? readIrodoriVoices() : {};
  const previousConnection = localPlayer ? readIrodoriConnection() : {};
  const localVoices = localPlayer ? saveIrodoriVoices(irodoriDraft) : {};
  const connection = localPlayer ? saveIrodoriConnection({ port: port.value, protocol: field('gpIrodoriProtocol').value }) : {};
  const voice = applyFishTtsSettings({
    enabled: field('gpTtsEnabled').checked,
    proxyUrl: field('gpTtsProxy').value || '',
    model: field('gpTtsModel').value || '',
    apiKey: field('gpTtsKey').value || '',
  }, {
    persist: true,
    irodori: localPlayer ? createIrodoriSpeech(localVoices, undefined, connection) : null,
    onError: message => showToast(String(message || '角色语音播放失败')),
  });
  const previousProducerVoice = readProducerVoiceEnabled();
  const nextProducerVoice = field('gpProducerVoiceEnabled') ? field('gpProducerVoiceEnabled').checked : previousProducerVoice;
  writeProducerVoiceEnabled(nextProducerVoice);
  app.setProducerVoiceEnabled(nextProducerVoice);
  if (field('gpGenerateProducerVoice')) field('gpGenerateProducerVoice').checked = nextProducerVoice;
  const changed = Object.keys(previousVoice).some(key => previousVoice[key] !== voice[key])
    || previousProducerVoice !== nextProducerVoice
    || JSON.stringify(previousIrodori) !== JSON.stringify(localVoices)
    || JSON.stringify(previousConnection) !== JSON.stringify(connection);
  if (changed) app.refreshBeatVoices();
  field('gpTtsProxy').value = voice.proxyUrl || '';
  const picture = savePicture();
  const chatText = next.baseUrl && next.model ? 'AI 接口已记下。' : 'AI 接口未填写，扩写时再补也可以。';
  const aaText = `抗锯齿：${aaLevel(picture.aa).label}。`;
  const blurText = picture.motionBlur ? '运动模糊：开。' : '运动模糊：关。';
  const fontText = `台词字号：${picture.dialogueFontSize} px。`;
  const producerVoiceText = nextProducerVoice ? '制作人语音：开。' : '制作人语音：关（播台词音效）。';
  setStatus('gpSettingsStatus', `设置已保存在本机。${chatText}${aaText}${blurText}${fontText}${producerVoiceText}${fishTtsStatus(voice)}`, 'ok');
}

// --- Custom background -----------------------------------------------------

const customBg = { record: null, previewUrl: '', busy: false, token: 0 };

function renderCustomBgControls() {
  const record = customBg.record;
  const preview = field('gpCustomBgPreview');
  if (customBg.previewUrl) URL.revokeObjectURL(customBg.previewUrl);
  customBg.previewUrl = record ? URL.createObjectURL(record.blob) : '';
  if (preview) {
    preview.style.backgroundImage = customBg.previewUrl ? `url("${customBg.previewUrl}")` : '';
    preview.dataset.empty = record ? 'false' : 'true';
    preview.title = record?.name || '';
  }
  const enabled = field('gpCustomBgEnabled');
  if (enabled) {
    enabled.checked = Boolean(record?.enabled);
    enabled.disabled = !record || customBg.busy;
  }
  const upload = field('gpCustomBgUploadBtn');
  if (upload) {
    upload.disabled = customBg.busy;
    upload.querySelector('span').textContent = record ? '更换图片' : '上传图片';
  }
  const clear = field('gpCustomBgClearBtn');
  if (clear) clear.disabled = !record || customBg.busy;
}

// Push the stored record into the player: decode it when enabled, or drop it.
async function applyCustomBackground() {
  const token = ++customBg.token;
  const record = customBg.record;
  if (!record?.enabled) {
    app.setCustomBackground(null);
    return;
  }
  const loaded = await loadCustomBackgroundImage(record);
  if (token !== customBg.token) { loaded?.release(); return; }
  app.setCustomBackground(loaded);
}

async function refreshCustomBackground() {
  try {
    customBg.record = await readCustomBackground();
  } catch (error) {
    customBg.record = null;
    console.warn('[GakumasPlayer] custom background unavailable', error);
  }
  renderCustomBgControls();
  await applyCustomBackground().catch(error => showToast(`自定义背景无法加载：${error.message || error}`));
}

async function runCustomBgTask(task, successMessage) {
  if (customBg.busy) return;
  customBg.busy = true;
  renderCustomBgControls();
  try {
    customBg.record = await task();
    await applyCustomBackground();
    setStatus('gpSettingsStatus', successMessage(customBg.record), 'ok');
  } catch (error) {
    setStatus('gpSettingsStatus', `自定义背景：${error.message || error}`, 'error');
  } finally {
    customBg.busy = false;
    renderCustomBgControls();
  }
}

function uploadCustomBackground(file) {
  return runCustomBgTask(async () => {
    const prepared = await prepareCustomBackgroundFile(file);
    return saveCustomBackground({ ...prepared, name: file.name, enabled: true });
  }, record => `自定义背景已保存并启用（${record.width}×${record.height}）。`);
}

function moveModeFocus(current, step) {
  const buttons = [...document.querySelectorAll('[data-gp-mode]')];
  const index = buttons.indexOf(current);
  const target = buttons[(index + step + buttons.length) % buttons.length];
  setMode(target.dataset.gpMode);
  target.focus();
}

document.querySelectorAll('[data-gp-mode]').forEach((button) => {
  button.addEventListener('click', () => setMode(button.dataset.gpMode));
  button.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); moveModeFocus(button, 1); }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); moveModeFocus(button, -1); }
  });
});
field('gpGenerateBtn')?.addEventListener('click', () => { void generate(); });
field('gpContinueBtn')?.addEventListener('click', () => { void generate({ continuation: true }); });
field('gpOpenEditorBtn')?.addEventListener('click', openEditor);
field('gpScriptEditorBtn')?.addEventListener('click', openEditor);
field('gpSavedJobsBtn').hidden = !localPlayer;
field('gpSavedJobsBtn').addEventListener('click', () => { void openSavedBeatJobs(); });
field('gpSavedJobsForm').addEventListener('submit', event => { void loadSelectedBeatJob(event); });
field('gpSavedJobsClose').addEventListener('click', () => field('gpSavedJobs').close());
field('gpSavedJobs').addEventListener('close', event => {
  if (!event.currentTarget.open) savedJobsController?.abort();
});
field('gpCopyBtn')?.addEventListener('click', () => { void copyScript(); });
field('gpClearBtn')?.addEventListener('click', clearScript);
field('gpPlayBtn')?.addEventListener('click', () => { void play(); });
field('gpEnterChatBtn')?.addEventListener('click', () => { void enterChat(); });
field('gpHeaderChatBtn')?.addEventListener('click', () => { void enterChat(); });
field('gpChatBar')?.addEventListener('submit', (event) => { event.preventDefault(); });
field('gpPlayer')?.addEventListener('pointermove', playerPointerInChrome);
field('gpPlayer')?.addEventListener('pointerdown', playerPointerInChrome);
field('gpPlayerChrome')?.addEventListener('focusin', showPlayerChrome);
field('gpPlayerChrome')?.addEventListener('focusout', schedulePlayerChromeHide);
field('gpPlayerBackBtn')?.addEventListener('click', leavePlayer);
field('gpAutoBtn')?.addEventListener('click', (event) => {
  event.preventDefault();
  toggleAutoplay();
});
field('gpSettingsBtn')?.addEventListener('click', openSettings);
field('gpPlayerSettingsBtn')?.addEventListener('click', openSettings);
field('gpSettingsSaveBtn')?.addEventListener('click', saveSettings);
for (const input of volumeInputs) {
  input.addEventListener('input', () => {
    app.beatAudio.setVolumes({ [input.dataset.beatVolume]: input.valueAsNumber / 100 });
    showVolumeValue(input);
  });
  input.addEventListener('change', () => writeBeatAudioVolumes(app.beatAudio.volumes));
}
field('gpIrodoriSettings').hidden = !localPlayer;
field('gpIrodoriCheckBtn').addEventListener('click', checkIrodoriConnection);
field('gpIrodoriPort').addEventListener('input', resetIrodoriCheck);
field('gpIrodoriProtocol').addEventListener('change', resetIrodoriCheck);
field('gpSettings').addEventListener('close', event => {
  if (!event.currentTarget.open) resetIrodoriCheck();
});
field('gpIrodoriCharacter').addEventListener('change', syncIrodoriVoiceField);
field('gpIrodoriVoice').addEventListener('input', event => {
  irodoriDraft[field('gpIrodoriCharacter').value] = event.currentTarget.value;
});
document.querySelectorAll('input[name="gpAa"]').forEach((input) => {
  input.addEventListener('change', () => {
    if (input.checked) savePicture(input.value);
  });
});
field('gpMotionBlur')?.addEventListener('change', () => { savePicture(); });
field('gpDialogueFontSize')?.addEventListener('input', () => { savePicture(); });
field('gpCustomBgUploadBtn')?.addEventListener('click', () => field('gpCustomBgFile')?.click());
field('gpCustomBgFile')?.addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) void uploadCustomBackground(file);
});
field('gpCustomBgEnabled')?.addEventListener('change', (event) => {
  const enabled = event.target.checked;
  void runCustomBgTask(() => setCustomBackgroundEnabled(enabled), () => (enabled ? '已启用自定义背景。' : '已改回脚本里的场景。'));
});
field('gpCustomBgClearBtn')?.addEventListener('click', () => {
  void runCustomBgTask(async () => { await clearCustomBackground(); return null; }, () => '自定义背景已移除，改回脚本里的场景。');
});
bindScriptImport('gpImportChinese', 'gpChineseFile', 'gpInput', '中文');
bindScriptImport('gpImportJapanese', 'gpJapaneseFile', 'gpJapaneseText', '日文');
field('gpScript')?.addEventListener('input', () => {
  view.continuable = view.continuable && summarizeBeatScript(field('gpScript').value).count > 0;
  syncScriptSummary();
  persistDraft();
});
field('gpInput')?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
    event.preventDefault();
    void generate();
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !stageOpen() || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  leavePlayer();
});
window.addEventListener('resize', resizeStage, { passive: true });
window.addEventListener('pagehide', () => {
  flushDraft();
  view.controller?.abort();
  resourceMonitor.dispose();
});

const draft = readGpDraft();
view.mode = draft.mode;
field('gpInput').value = draft.input;
view.scriptName = draft.scriptName || '';
field('gpJapaneseText').value = draft.japaneseText;
field('gpScript').value = draft.script;
const loadedFromEditor = consumeEditorResult();
syncInputCount();
syncMode();
if (loadedFromEditor) {
  setStatus('gpComposeStatus', '');
  flushDraft();
  revealScriptPanel();
}

field('gpProducerProfileBtn')?.addEventListener('click', () => chatMemory.open('profile'));
field('gpChatHistoryBtn')?.addEventListener('click', () => chatMemory.open('history'));
field('gpPlayerChatMemoryBtn')?.addEventListener('click', () => chatMemory.open('history'));

void refreshCustomBackground();

// After `view` exists: showToast reads its timer.
if (app.renderUnavailable) showToast('浏览器当前无法使用 WebGL，3D 播放不可用。脚本编辑和设置仍可使用。');

window.gakumasPlayer = Object.freeze({
  app,
  bridge,
  generate,
  play,
  leavePlayer,
  setMode,
  openEditor,
  state: view,
});
