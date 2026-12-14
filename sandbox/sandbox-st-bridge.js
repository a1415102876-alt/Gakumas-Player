/**
 * SillyTavern 宿主桥接器（用于 Hatsuboshi3D_ST 的 st.html 嵌入沙盒模式）。
 *
 * - 主剧情/对话/演出：走 st.html 现有的「伪同层」通道（generationMode: 'shujuku_same_layer'），
 *   不刷新酒馆楼层、自动命中酒馆原生世界书/EJS/预设，并静默写入聊天上下文。
 * - 手机 LINE 回复：与主剧情相同，走建楼通道（sandboxStoryPrompt），扫描世界书并写入聊天楼层。
 * - 后台 JSON（每日规划 / 跨日规划 / 夜间动态）：走 st.html 的静默纯文本通道
 *   （sandboxQuietPrompt -> generateTextOnly），不产生聊天楼层，也不需要用户二次填 API Key。
 * - 存档同步：读写酒馆当前聊天的 chat_metadata.hatsuboshi_sandbox_v2，切聊天即切存档。
 *
 * 独立打开 sandbox-home.html（无 ?host=st）时不会激活，保持原有独立模式 100% 不变。
 */

const HOST_SOURCE = 'hatsuboshi-produce-host';
const CLIENT_SOURCE = 'hatsuboshi-produce';

export function isSillyTavernHost(
  search = typeof window !== 'undefined' ? window.location.search : '',
  parentWin = typeof window !== 'undefined' ? window.parent : null,
  selfWin = typeof window !== 'undefined' ? window : null,
) {
  try {
    const params = new URLSearchParams(String(search || ''));
    if (params.get('host') !== 'st') return false;
    return Boolean(parentWin && selfWin && parentWin !== selfWin);
  } catch {
    return false;
  }
}

export function createSandboxStBridge({
  targetWindow = typeof window !== 'undefined' ? window.parent : null,
  listenWindow = typeof window !== 'undefined' ? window : null,
  onRemoteState = null,
  onTtsConfig = null,
} = {}) {
  let saveScope = '';
  let scopeReadyResolve = null;
  const scopeReadyPromise = new Promise((resolve) => {
    scopeReadyResolve = resolve;
  });
  let seq = 0;
  let saveTimer = 0;
  let lastSavedPayload = null;
  const pendingPrimary = new Map();
  const pendingQuiet = new Map();

  const nextId = (prefix) => {
    seq += 1;
    return `${prefix}-${Date.now()}-${seq}`;
  };

  function post(payload) {
    if (!targetWindow || typeof targetWindow.postMessage !== 'function') {
      throw new Error('未连接到 SillyTavern 宿主窗口。');
    }
    targetWindow.postMessage({ source: CLIENT_SOURCE, ...payload }, '*');
  }

  function resolveScope(scope) {
    const next = String(scope || '').trim();
    if (!next) return;
    saveScope = next;
    if (scopeReadyResolve) {
      const done = scopeReadyResolve;
      scopeReadyResolve = null;
      done(next);
    }
  }

  function handleMessage(event) {
    const data = event?.data;
    if (!data || data.source !== HOST_SOURCE) return;

    if (data.type === 'sandboxTtsConfig' && data.config && typeof onTtsConfig === 'function') {
      onTtsConfig(data.config);
      return;
    }

    if (data.type === 'characterInfo' || data.type === 'sandboxHostInit') {
      resolveScope(data.saveScope || data.chatId || 'st-default');
      if (data.type === 'sandboxHostInit' && data.state && typeof onRemoteState === 'function') {
        onRemoteState(data.state, saveScope);
      }
      return;
    }

    if (data.type === 'sandboxStoryReply') {
      const reqId = String(data.requestId || '');
      const entry = pendingPrimary.get(reqId);
      if (!entry) return;
      pendingPrimary.delete(reqId);
      clearTimeout(entry.timer);
      if (data.ok === false) {
        entry.reject(new Error(String(data.error || 'SillyTavern 伪同层生成失败')));
      } else {
        const rawText = String(data.rawText || data.text || '').trim();
        entry.resolve({
          text: rawText,
          rawText,
          messageId: data.messageId,
        });
      }
      return;
    }

    if (data.type === 'aiReplyCommitted') {
      const reqId = String(data.requestId || '');
      const entry = pendingPrimary.get(reqId);
      if (!entry) return;
      pendingPrimary.delete(reqId);
      clearTimeout(entry.timer);
      const rawText = String(data.rawText || data.text || '').trim();
      entry.resolve({
        text: rawText,
        rawText,
        messageId: data.messageId,
      });
      return;
    }

    if (data.type === 'primaryAiError') {
      const reqId = String(data.requestId || '');
      const entry = pendingPrimary.get(reqId);
      if (!entry) return;
      pendingPrimary.delete(reqId);
      clearTimeout(entry.timer);
      entry.reject(new Error(String(data.error || 'SillyTavern 生成失败')));
      return;
    }

    if (data.type === 'sandboxQuietReply') {
      const reqId = String(data.requestId || '');
      const entry = pendingQuiet.get(reqId);
      if (!entry) return;
      pendingQuiet.delete(reqId);
      clearTimeout(entry.timer);
      if (data.ok === false) {
        entry.reject(new Error(String(data.error || 'SillyTavern 后台生成失败')));
      } else {
        entry.resolve(String(data.text || '').trim());
      }
    }
  }

  if (listenWindow && typeof listenWindow.addEventListener === 'function') {
    listenWindow.addEventListener('message', handleMessage);
  }

  async function ensureSaveScope() {
    if (saveScope) return saveScope;
    try {
      post({ type: 'sandboxLoadState' });
      post({ type: 'getCharacter' });
    } catch { /* ignore */ }
    const timeout = new Promise((resolve) => setTimeout(() => resolve(saveScope || 'st-default'), 2500));
    const resolved = await Promise.race([scopeReadyPromise, timeout]);
    if (!saveScope) saveScope = resolved || 'st-default';
    return saveScope;
  }

  async function sendPrimaryPrompt(prompt, { userSummary = '', system = '', output = '', timeoutMs = 0 } = {}) {
    const scope = await ensureSaveScope();
    const requestId = nextId('sbx-story');
    return new Promise((resolve, reject) => {
      const timer = Number(timeoutMs) > 0 ? setTimeout(() => {
        pendingPrimary.delete(requestId);
        reject(new Error('SillyTavern 伪同层生成超时'));
      }, Number(timeoutMs)) : null;
      pendingPrimary.set(requestId, { resolve, reject, timer });
      try {
        post({
          type: 'sandboxStoryPrompt',
          requestId,
          saveScope: scope,
          userSummary: String(userSummary || '').trim(),
          system: String(system || '').trim(),
          output: String(output || '').trim(),
          prompt: String(prompt || ''),
        });
      } catch (error) {
        pendingPrimary.delete(requestId);
        if (timer) clearTimeout(timer);
        reject(error);
      }
    });
  }

  async function sendQuietPrompt(prompt, { system = '', allowPresetFallback = true, timeoutMs = 0 } = {}) {
    const scope = await ensureSaveScope();
    const requestId = nextId('sbx-quiet');
    return new Promise((resolve, reject) => {
      const timer = Number(timeoutMs) > 0 ? setTimeout(() => {
        pendingQuiet.delete(requestId);
        reject(new Error('SillyTavern 静默生成超时'));
      }, Number(timeoutMs)) : null;
      pendingQuiet.set(requestId, { resolve, reject, timer });
      try {
        post({
          type: 'sandboxQuietPrompt',
          requestId,
          saveScope: scope,
          system: String(system || ''),
          allowPresetFallback: allowPresetFallback !== false,
          prompt: String(prompt || ''),
        });
      } catch (error) {
        pendingQuiet.delete(requestId);
        if (timer) clearTimeout(timer);
        reject(error);
      }
    });
  }

  function requestHostState() {
    try {
      post({ type: 'sandboxLoadState' });
      post({ type: 'getCharacter' });
    } catch { /* ignore */ }
  }

  function saveHostState(sandboxState) {
    lastSavedPayload = sandboxState;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      if (!lastSavedPayload) return;
      try {
        post({
          type: 'sandboxSaveState',
          saveScope: saveScope || 'st-default',
          state: lastSavedPayload,
        });
      } catch { /* ignore */ }
    }, 180);
  }

  function dispose() {
    if (saveTimer) clearTimeout(saveTimer);
    if (listenWindow && typeof listenWindow.removeEventListener === 'function') {
      listenWindow.removeEventListener('message', handleMessage);
    }
    for (const entry of pendingPrimary.values()) clearTimeout(entry.timer);
    for (const entry of pendingQuiet.values()) clearTimeout(entry.timer);
    pendingPrimary.clear();
    pendingQuiet.clear();
  }

  return {
    get saveScope() { return saveScope; },
    sendPrimaryPrompt,
    sendQuietPrompt,
    requestHostState,
    saveHostState,
    dispose,
  };
}
