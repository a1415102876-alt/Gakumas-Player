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
