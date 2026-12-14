/**
 * 聊天请求的两种连接方式：
 * - openai：浏览器直接请求 OpenAI 兼容的 /chat/completions。
 * - tavern：交给同源的 SillyTavern 后端转发，由它负责各家接口格式和跨域。
 *   页面必须从 SillyTavern 打开，反代密码只发给 SillyTavern 自己。
 */

export const CHAT_TRANSPORTS = Object.freeze(['openai', 'tavern']);
export const TAVERN_GENERATE_PATH = '/api/backends/chat-completions/generate';
export const TAVERN_SOURCES = Object.freeze([
  { id: 'makersuite', label: 'Google AI Studio' },
  { id: 'openai', label: 'OpenAI 兼容' },
  { id: 'claude', label: 'Claude' },
  { id: 'deepseek', label: 'DeepSeek' },
]);

export const TRUNCATED_REPLY_MESSAGE = 'AI 回复被截断：达到了 API 的输出上限。思考模型的思考也算在上限里，请检查接口或网关的默认上限。';
/** Claude 接口必须带 max_tokens，其他来源不带就用接口自己的默认值。 */
const REQUIRED_MAX_TOKENS = Object.freeze({ claude: 32000 });

const TAVERN_SOURCE_IDS = new Set(TAVERN_SOURCES.map((source) => source.id));
const csrfTokens = new Map();

export function chatCompletionsUrl(baseUrl) {
  const trimmed = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return /\/chat\/completions$/i.test(trimmed) ? trimmed : `${trimmed}/chat/completions`;
}

export function normalizeChatTransport(value) {
  return value === 'tavern' ? 'tavern' : 'openai';
}

export function normalizeTavernSource(value) {
  const id = String(value || '').trim();
  return TAVERN_SOURCE_IDS.has(id) ? id : 'makersuite';
}

/** 只接受 http(s) 地址；空字符串表示用 SillyTavern 里保存的密钥直连官方接口。 */
export function normalizeTavernProxy(value) {
  const text = String(value || '').trim().replace(/\/+$/, '');
  if (!text) return '';
  try {
    const url = new URL(text);
    return ['http:', 'https:'].includes(url.protocol) ? text : '';
  } catch {
    return '';
  }
}

/** 把一份 OpenAI 格式的请求体改写成 SillyTavern 生成接口需要的样子。 */
export function buildTavernRelayBody(settings = {}, body = {}) {
  const proxy = normalizeTavernProxy(settings.tavernProxy);
  const hasTools = Array.isArray(body.tools) && body.tools.length > 0;
  const isMeowssiahTools = hasTools && body.tools.some((t) => ['kotone_reply', 'soliumbra_reply'].includes(String(t?.function?.name || t?.name || '')));
  const payload = {
    chat_completion_source: normalizeTavernSource(settings.tavernSource),
    model: String(body.model || settings.model || '').trim(),
    messages: Array.isArray(body.messages) ? body.messages : [],
    temperature: Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : 0.8,
    stream: false,
    use_sysprompt: true,
    include_reasoning: false,
    ...(isMeowssiahTools ? {} : { reasoning_effort: 'auto' }),
  };
  if (hasTools) {
    payload.tools = body.tools;
    payload.function_calling = true;
  }
  if (body.tool_choice !== undefined) {
    payload.tool_choice = body.tool_choice;
  }
  if (body.toolConfig && typeof body.toolConfig === 'object') {
    payload.toolConfig = body.toolConfig;
  }
  const limit = Number(body.max_tokens) > 0 ? Number(body.max_tokens) : REQUIRED_MAX_TOKENS[payload.chat_completion_source];
  if (limit) payload.max_tokens = limit;
  if (proxy) {
    payload.reverse_proxy = proxy;
    payload.proxy_password = String(settings.tavernPassword || '').trim();
  }
  return payload;
}

function tavernUrl(base, path) {
  return `${String(base || '').replace(/\/+$/, '')}${path}`;
}

function notInTavern() {
  const error = new Error('没有连上 SillyTavern，请从 SillyTavern 打开这个页面');
  error.tavernRelay = true;
  return error;
}

export async function tavernCsrfToken({ fetchImpl = globalThis.fetch, base = '', refresh = false } = {}) {
  const key = String(base || '');
  if (!refresh && csrfTokens.has(key)) return csrfTokens.get(key);
  let response;
  try {
    response = await fetchImpl(tavernUrl(base, '/csrf-token'), { credentials: 'same-origin' });
  } catch {
    throw notInTavern();
  }
  const json = response?.ok ? await response.json().catch(() => null) : null;
  const token = String(json?.token || '');
  if (!token) throw notInTavern();
  csrfTokens.set(key, token);
  return token;
}

function tavernErrorText(text) {
  try {
    const json = JSON.parse(text);
    const error = json?.error;
    const message = typeof error === 'object' ? (error.message || error.status || '') : '';
    return String(message || json?.message || (error === true ? '' : error) || '').trim();
  } catch {
    return String(text || '').trim();
  }
}

/** SillyTavern 出错时也可能回 200 加 { error }，这里统一换成非 2xx，让调用方照常报错。 */
async function unwrapTavernResponse(response) {
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  const failed = !response.ok || !json || json.error;
  if (!failed) {
    return new Response(text, { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  const detail = tavernErrorText(text) || '没有返回内容';
  const status = response.ok ? 502 : response.status;
  return new Response(`SillyTavern 转发失败：${detail}`.slice(0, 600), { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

/** 一个 fetch 形状的函数：吃 OpenAI 格式的请求，经 SillyTavern 转发，吐 OpenAI 格式的回复。 */
export function createTavernRelayFetch(settings = {}, { fetchImpl = globalThis.fetch, base = '' } = {}) {
  return async function tavernRelayFetch(_url, init = {}) {
    let body = {};
    try { body = JSON.parse(String(init.body || '{}')) || {}; } catch { body = {}; }
    const payload = JSON.stringify(buildTavernRelayBody(settings, body));
    const send = (token) => fetchImpl(tavernUrl(base, TAVERN_GENERATE_PATH), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: payload,
      signal: init.signal,
    });
    let response = await send(await tavernCsrfToken({ fetchImpl, base }));
    if (response.status === 403) {
      response = await send(await tavernCsrfToken({ fetchImpl, base, refresh: true }));
    }
    return unwrapTavernResponse(response);
  };
}

/**
 * 按设置选连接方式。调用方只管用 transport.fetch 发 OpenAI 格式的请求。
 * 转发模式不带 Authorization，直连用的密钥不会交给 SillyTavern 或反代。
 */
export function chatTransport(settings = {}, { fetchImpl = globalThis.fetch, base = '' } = {}) {
  const model = String(settings?.model || '').trim();
  if (normalizeChatTransport(settings?.transport) === 'tavern') {
    return {
      kind: 'tavern',
      url: TAVERN_GENERATE_PATH,
      model,
      headers: { 'Content-Type': 'application/json' },
      fetch: createTavernRelayFetch(settings, { fetchImpl, base }),
      ready: Boolean(model),
      missing: model ? '' : '请先在设置里填写模型名。',
    };
  }
  const url = chatCompletionsUrl(settings?.baseUrl);
  return {
    kind: 'openai',
    url,
    model,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${String(settings?.apiKey || '').trim()}` },
    // 浏览器的 fetch 不能当成别的对象的方法调用，否则报 Illegal invocation。
    fetch: (url, init) => fetchImpl(url, init),
    ready: Boolean(url && model),
    missing: url && model ? '' : '请先填写 API 地址和模型。',
  };
}
