// Public R2 copy of each live's playback folder (stage, camera, audio, lights, crowd).
// Idol models stay on the same host under the library packs. The S3 API is only for upload.
export const LIVE_REMOTE_BASE = 'https://pub-2e2f5c45d3714278ab051f56652e15a6.r2.dev/gakumas-live/';

/** A live id, or any other folder/URL, as the player's `?data=` root. */
export function resolveLiveData(value, fallback = 'fktn-001') {
    const raw = String(value || '').trim();
    if (!raw) return `${LIVE_REMOTE_BASE}${fallback}/`;
    if (/^[a-z0-9]+-\d{3}\/?$/i.test(raw)) return `${LIVE_REMOTE_BASE}${raw.replace(/\/$/, '')}/`;
    return raw.endsWith('/') ? raw : `${raw}/`;
}

/** Rejects (and calls `onStall`) when `promise` takes longer than `ms`. */
function withStallLimit(promise, ms, onStall) {
    let timer;
    const stalled = new Promise((_, reject) => {
        timer = setTimeout(() => { reject(new Error('download stalled')); onStall?.(); }, ms);
    });
    return Promise.race([promise, stalled]).finally(() => clearTimeout(timer));
}

/** Read a body to the end; rejects when it breaks off or nothing arrives for `stallMs`. */
async function readWholeBody(response, { stallMs, onStall, onChunk }) {
    if (!response.body?.getReader) return response.blob();
    const reader = response.body.getReader();
    const total = Number(response.headers.get('content-length')) || 0;
    const chunks = [];
    let loaded = 0;
    for (;;) {
        const { done, value } = await withStallLimit(reader.read(), stallMs, onStall);
        if (done) return new Blob(chunks, { type: response.headers.get('content-type') || '' });
        chunks.push(value);
        loaded += value.byteLength;
        onChunk?.(loaded, total);
    }
}

/**
 * Wrap `fetch` for URLs under `prefix`: the body is downloaded completely before the response is
 * handed on, and a broken or stalled download is tried again. Other requests pass straight through.
 * `onProgress({ url, loaded, total })` follows the download.
 */
export function retryingFetch(fetchImpl, { prefix, attempts = 4, stallMs = 30000, delayMs = 800, onProgress } = {}) {
    return async (input, init) => {
        const url = new URL(String(input?.url || input || ''), globalThis.location?.href || prefix).href;
        const method = String(init?.method || input?.method || 'GET').toUpperCase();
        if (!prefix || method !== 'GET' || !url.startsWith(prefix)) return fetchImpl(input, init);
        const outer = init?.signal || input?.signal || null;
        for (let attempt = 1; ; attempt += 1) {
            outer?.throwIfAborted?.();
            const controller = new AbortController();
            const abort = () => controller.abort(outer?.reason);
            outer?.addEventListener('abort', abort, { once: true });
            const onStall = () => controller.abort();
            try {
                const response = await withStallLimit(fetchImpl(input, { ...init, signal: controller.signal }), stallMs, onStall);
                if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
                if (!response.ok) return response;
                const body = await readWholeBody(response, {
                    stallMs, onStall, onChunk: (loaded, total) => onProgress?.({ url, loaded, total }),
                });
                return new Response(body, { status: 200, headers: response.headers });
            } catch (error) {
                if (outer?.aborted || attempt >= attempts) throw error;
                console.warn(`[GakumasLive] download failed, retrying (${attempt}/${attempts - 1})`, url, error);
                await new Promise(resolve => setTimeout(resolve, delayMs * attempt));
            } finally {
                outer?.removeEventListener('abort', abort);
            }
        }
    };
}

/**
 * Download a live's files into the browser's HTTP cache, in the order the player asks for them, so
 * the player itself starts sooner. Best effort: a file that fails is left for the player.
 */
export async function preloadLive(dataUrl, { signal, fetchImpl = globalThis.fetch } = {}) {
    const root = new URL(dataUrl, globalThis.location?.href).href;
    const get = retryingFetch((...args) => fetchImpl(...args), { prefix: root, attempts: 2 });
    const load = async (path, json = false) => {
        if (!path || signal?.aborted) return null;
        try {
            const response = await get(new URL(path, root).href, { signal });
            return json && response.ok ? await response.json() : null;
        } catch { return null; }
    };
    const beside = (path, file) => (file ? path.replace(/[^/]*$/, '') + file : '');
    const isFile = value => typeof value === 'string' && /^[\w./-]+\.(?:json|bin|glb|png|webp|jpg|exr|m4a|mp4)$/i.test(value);

    const live = await load('live.json', true);
    if (!live) return;
    await load(live.camera);
    for (const actor of live.actors || []) for (const file of Object.values(actor).filter(isFile)) await load(file);
    if (live.stage?.scene) {
        const scene = await load(live.stage.scene, true);
        for (const map of scene?.lightmapSettings?.lightmaps || []) {
            await load(beside(live.stage.scene, map.colorFile));
            await load(beside(live.stage.scene, map.shadowMaskFile));
        }
        for (const probe of scene?.reflectionProbes || []) await load(beside(live.stage.scene, probe.atlas?.file));
        await load(beside(live.stage.scene, scene?.glb));
    }
    await load(live.equipment);
    await load(live.prefab?.glb);
    if (live.props) await load(beside(live.props, (await load(live.props, true))?.file));
    for (const key of ['volumes', 'deco', 'monitor', 'lights', 'crowd', 'effects']) if (isFile(live[key])) await load(live[key]);
    await load(live.audio);
}
